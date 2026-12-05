import { beforeEach, describe, expect, it, vi } from "vitest";
import { getServerSession } from "@/lib/auth-server";
import { resolveActorIdentity } from "@/lib/trial-identity";
import {
	actorsService,
	storageService,
	transcriptionChunksService,
	transcriptionsService,
} from "@/services";
import { DELETE as deleteTranscription } from "@/app/api/me/transcriptions/[transcriptionId]/route";

vi.mock("@/lib/auth-server", () => ({
	getServerSession: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/trial-identity", () => ({
	resolveActorIdentity: vi.fn().mockResolvedValue({ actorId: "actor_1" }),
}));

vi.mock("@/services", () => ({
	actorsService: {
		ensureActor: vi.fn().mockResolvedValue(undefined),
	},
	storageService: {
		deleteObject: vi.fn().mockResolvedValue(undefined),
	},
	transcriptionChunksService: {
		findByTranscriptionId: vi.fn(),
	},
	transcriptionsService: {
		findByIdForOwner: vi.fn(),
		delete: vi.fn().mockResolvedValue(undefined),
	},
}));

vi.mock("@/lib/logger", () => ({
	logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

describe("DELETE /api/me/transcriptions/[transcriptionId]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(getServerSession).mockResolvedValue(null);
		vi.mocked(resolveActorIdentity).mockResolvedValue({ actorId: "actor_1" });
		vi.mocked(actorsService.ensureActor).mockResolvedValue(undefined);
		vi.mocked(storageService.deleteObject).mockResolvedValue(undefined);
		vi.mocked(transcriptionsService.delete).mockResolvedValue(undefined);
	});

	it("deletes the signed-in owner’s recording and its private audio chunks", async () => {
		vi.mocked(getServerSession).mockResolvedValue({
			user: { id: "user_1", email: "user@test.com", name: "User" },
			session: { id: "sess_1", userId: "user_1" },
		} as never);
		vi.mocked(transcriptionsService.findByIdForOwner).mockResolvedValue({
			id: "tr_1",
			userId: "user_1",
			ownerId: "actor_1",
			audioKey: "s3://audio-test/transcription-chunks/audio-1.flac",
		} as never);
		vi.mocked(transcriptionChunksService.findByTranscriptionId).mockResolvedValue([
			{ blobUrl: "s3://audio-test/transcription-chunks/audio-1.flac" },
			{ blobUrl: "s3://audio-test/transcription-chunks/audio-2.flac" },
		] as never);

		const response = await deleteTranscription(new Request("http://x"), {
			params: Promise.resolve({ transcriptionId: "tr_1" }),
		});

		expect(response.status).toBe(204);
		expect(resolveActorIdentity).not.toHaveBeenCalled();
		expect(actorsService.ensureActor).not.toHaveBeenCalled();
		expect(vi.mocked(storageService.deleteObject).mock.calls).toEqual([
			["s3://audio-test/transcription-chunks/audio-1.flac"],
			["s3://audio-test/transcription-chunks/audio-2.flac"],
		]);
		expect(transcriptionsService.delete).toHaveBeenCalledWith("tr_1");
	});

	it("lets an anonymous owner delete a recording from retired storage", async () => {
		vi.mocked(getServerSession).mockResolvedValue(null);
		vi.mocked(resolveActorIdentity).mockResolvedValue({ actorId: "actor_1" });
		vi.mocked(transcriptionsService.findByIdForOwner).mockResolvedValue({
			id: "tr_1",
			userId: null,
			ownerId: "actor_1",
			audioKey: "https://retired-audio.example.com/meeting.m4a",
		} as never);

		const response = await deleteTranscription(new Request("http://x"), {
			params: Promise.resolve({ transcriptionId: "tr_1" }),
		});

		expect(response.status).toBe(204);
		expect(resolveActorIdentity).toHaveBeenCalledOnce();
		expect(actorsService.ensureActor).toHaveBeenCalledWith("actor_1");
		expect(storageService.deleteObject).not.toHaveBeenCalled();
		expect(transcriptionsService.delete).toHaveBeenCalledWith("tr_1");
	});

	it("returns 404 for anonymous non-owner", async () => {
		vi.mocked(getServerSession).mockResolvedValue(null);
		vi.mocked(resolveActorIdentity).mockResolvedValue({ actorId: "actor_1" });
		vi.mocked(transcriptionsService.findByIdForOwner).mockResolvedValue(null);

		const response = await deleteTranscription(new Request("http://x"), {
			params: Promise.resolve({ transcriptionId: "tr_2" }),
		});
		const body = await response.json();

		expect(response.status).toBe(404);
		expect(body.error).toBe("Transcription not found");
		expect(transcriptionsService.delete).not.toHaveBeenCalled();
	});
});
