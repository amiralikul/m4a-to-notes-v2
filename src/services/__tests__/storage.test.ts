import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StorageService, audioPlaybackPath } from "@/services/storage";

describe("audio storage references", () => {
	beforeEach(() => {
		vi.stubEnv("S3_ENDPOINT", "https://objects.example.com");
		vi.stubEnv("S3_BUCKET", "audio-test");
		vi.stubEnv("S3_REGION", "auto");
		vi.stubEnv("S3_ACCESS_KEY_ID", "test-key");
		vi.stubEnv("S3_SECRET_ACCESS_KEY", "test-secret");
		vi.stubEnv(
			"CHUNK_MANIFEST_SECRET",
			"test-chunk-manifest-secret-only-for-vitest",
		);
	});

	afterEach(() => vi.unstubAllEnvs());

	it("issues scoped browser uploads and only persists the stable reference", async () => {
		const service = new StorageService();
		const upload = await service.createUpload(
			"actor:actor-1",
			"recording.wav",
			"audio/wav",
			123,
		);
		expect(upload.blobUrl).toMatch(
			/^s3:\/\/audio-test\/uploads\/[a-f0-9]{64}\/[a-f0-9-]{36}\.wav$/,
		);
		expect(new URL(upload.url).hostname).toBe("audio-test.objects.example.com");
		const policy = JSON.parse(
			Buffer.from(upload.fields.Policy, "base64").toString(),
		);
		expect(policy.conditions).toContainEqual([
			"content-length-range",
			123,
			123,
		]);
		expect(policy.conditions).toContainEqual([
			"eq",
			"$Content-Type",
			"audio/wav",
		]);
		await expect(
			service.canUseUpload(upload.blobUrl, "actor:actor-2"),
		).resolves.toBe(false);
	});

	it("signs private reads and rejects retired storage references", async () => {
		const service = new StorageService();
		const key = "s3://audio-test/transcription-chunks/job/audio.flac";
		const url = new URL(await service.readUrl(key));
		expect(url.hostname).toBe("audio-test.objects.example.com");
		expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
		expect(audioPlaybackPath(key, "tx-1")).toBe(
			"/api/transcriptions/tx-1/audio",
		);
		const legacy = "https://retired-audio.example.com/file.wav";
		await expect(service.readUrl(legacy)).rejects.toThrow("Invalid Railway object reference");
		expect(audioPlaybackPath(legacy, "tx-1")).toBeNull();
	});

	it("accepts the chunker's signed manifest and rejects tampering", () => {
		const service = new StorageService();
		const blobUrl = "s3://audio-test/transcription-chunks/job/audio.flac";
		const chunks = [{ chunkIndex: 0, blobUrl, startMs: 0, endMs: 60000 }];
		const proof = createHmac(
			"sha256",
			"test-chunk-manifest-secret-only-for-vitest",
		)
			.update(JSON.stringify([[0, blobUrl, 0, 60000]]))
			.digest("hex");
		expect(service.canUseChunks(chunks, proof)).toBe(true);
		expect(service.canUseChunks([{ ...chunks[0], endMs: 60100 }], proof)).toBe(
			false,
		);
		expect(service.canUseChunks(chunks, undefined)).toBe(false);
	});
});
