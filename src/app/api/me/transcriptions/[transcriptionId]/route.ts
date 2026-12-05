import { z } from "zod";
import { route, type OwnerIdentity } from "@/lib/route";
import { NotFoundError } from "@/lib/errors";
import { getErrorMessage } from "@/lib/errors";
import { audioPlaybackPath, isBucketReference } from "@/services/storage";
import { logger } from "@/lib/logger";
import {
	transcriptionsService,
	storageService,
	transcriptionChunksService,
} from "@/services";

function mapRenameResponse(transcription: Awaited<ReturnType<typeof transcriptionsService.updateDisplayName>>) {
	return {
		id: transcription.id,
		filename: transcription.filename,
		displayName: transcription.displayName,
		status: transcription.status,
		progress: transcription.progress,
		preview: transcription.preview,
		summaryStatus: transcription.summaryStatus,
		summaryUpdatedAt: transcription.summaryUpdatedAt,
		createdAt: transcription.createdAt,
		completedAt: transcription.completedAt,
		audioKey: audioPlaybackPath(transcription.audioKey, transcription.id),
		enableDiarization: transcription.enableDiarization,
	};
}

export const DELETE = route({
	auth: "optional",
	params: z.object({ transcriptionId: z.string() }),
	handler: async ({ userId, actorId, params }) => {
		const transcription = await transcriptionsService.findByIdForOwner(
			params.transcriptionId,
			{ userId, actorId } as OwnerIdentity,
		);

		if (!transcription) throw new NotFoundError("Transcription not found");

		if (isBucketReference(transcription.audioKey)) {
			try {
				const chunks = await transcriptionChunksService.findByTranscriptionId(
					params.transcriptionId,
				);
				const references = new Set([
					transcription.audioKey,
					...chunks.map(({ blobUrl }) => blobUrl).filter(isBucketReference),
				]);
				await Promise.all(
					[...references].map((reference) =>
						storageService.deleteObject(reference),
					),
				);
			} catch (error) {
				logger.warn("Failed to delete stored audio", {
					transcriptionId: params.transcriptionId,
					audioKey: transcription.audioKey,
					error: getErrorMessage(error),
				});
			}
		}

		await transcriptionsService.delete(params.transcriptionId);

		return new Response(null, { status: 204 });
	},
});

export const PATCH = route({
	auth: "optional",
	params: z.object({ transcriptionId: z.string() }),
	body: z.object({ displayName: z.string() }),
	handler: async ({ userId, actorId, params, body }) => {
		const displayName = body.displayName.trim();

		if (displayName.length === 0) {
			return Response.json(
				{ error: "Display name cannot be empty" },
				{ status: 400 },
			);
		}

		const owner = { userId, actorId } as OwnerIdentity;
		const transcription = await transcriptionsService.findByIdForOwner(
			params.transcriptionId,
			owner,
		);

		if (!transcription) throw new NotFoundError("Transcription not found");

		const updated = await transcriptionsService.updateDisplayName(
			params.transcriptionId,
			displayName,
		);

		return mapRenameResponse(updated);
	},
});
