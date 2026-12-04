import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createSignedActorCookie } from "../helpers/auth";
import { createApiClient } from "../helpers/api-client";
import { uploadTestFixture, deleteTestAudio } from "../helpers/upload";
import { pollUntilComplete } from "../helpers/polling";

describe("Transcription Flow (E2E)", () => {
	const { cookieHeader } = createSignedActorCookie();
	const api = createApiClient(cookieHeader);
	let blobUrl: string;

	beforeAll(async () => {
		blobUrl = await uploadTestFixture(api);
	}, 30_000);

	afterAll(async () => {
		if (blobUrl) {
			try {
				await deleteTestAudio(blobUrl);
			} catch (error) {
				console.error(
					"[e2e cleanup] Failed to delete the audio fixture:",
					error,
				);
			}
		}
	});

	it("transcribes audio, generates a summary and serves the recording", async () => {
		const startRes = await api.post("/api/start-transcription", {
			blobUrl,
			filename: "test-audio.m4a",
		});

		const startBody = await startRes.json();
		expect(
			startRes.status,
			`Start transcription failed: ${JSON.stringify(startBody)}`,
		).toBe(201);
		const { transcriptionId } = startBody;
		expect(transcriptionId).toBeDefined();

		const result = await pollUntilComplete(api.get.bind(api), transcriptionId);

		expect(result.status).toBe("completed");
		expect(result.preview).toContain("blue lantern");
		expect(result.summaryStatus).toBe("completed");

		const detail = await api.get(
			`/api/transcriptions/${transcriptionId}/detail`,
		);
		expect(detail.ok).toBe(true);
		const { audioKey } = await detail.json();
		expect(audioKey).toBe(`/api/transcriptions/${transcriptionId}/audio`);

		const audio = await api.get(audioKey);
		expect(audio.ok).toBe(true);
		expect(audio.headers.get("content-type")).toBe("audio/mp4");
		expect((await audio.arrayBuffer()).byteLength).toBeGreaterThan(0);

		const summary = await api.get(
			`/api/transcriptions/${transcriptionId}/summary`,
		);
		expect(summary.ok).toBe(true);
		expect(await summary.json()).toMatchObject({
			summaryProvider: "nebius",
			summaryModel: "openai/gpt-oss-120b",
			summaryData: {
				summary: "The speaker describes the location of a blue lantern.",
			},
		});
	});
});
