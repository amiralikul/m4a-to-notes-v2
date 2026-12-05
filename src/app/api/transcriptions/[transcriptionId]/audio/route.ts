import { z } from "zod";
import { route, type OwnerIdentity } from "@/lib/route";
import { NotFoundError } from "@/lib/errors";
import { storageService, transcriptionsService } from "@/services";
import { isBucketReference } from "@/services/storage";

export const GET = route({
	auth: "optional",
	params: z.object({ transcriptionId: z.string() }),
	handler: async ({ userId, actorId, params }) => {
		const transcription = await transcriptionsService.findByIdForOwner(
			params.transcriptionId,
			{ userId, actorId } as OwnerIdentity,
		);
		if (!transcription || !isBucketReference(transcription.audioKey)) {
			throw new NotFoundError("Audio not found");
		}

		return new Response(null, {
			status: 302,
			headers: {
				Location: await storageService.readUrl(transcription.audioKey),
				"Cache-Control": "private, no-store",
			},
		});
	},
});
