import { z } from "zod";
import { route } from "@/lib/route";
import { TRIAL_ERROR_CODES } from "@/lib/trial-errors";
import { AUDIO_LIMITS } from "@/lib/validation";
import { getUtcDayKey, TRIAL_DAILY_LIMIT } from "@/lib/trial-identity";
import { getErrorMessage } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
	actorsService,
	storageService,
	trialUsageService,
	usersService,
} from "@/services";
import { uploadOwner } from "@/services/storage";

export const POST = route({
	auth: "optional",
	body: z.object({
		filename: z.string().min(1).max(AUDIO_LIMITS.MAX_FILENAME_LENGTH),
		contentType: z
			.string()
			.refine((value) => AUDIO_LIMITS.VALID_MIME_TYPES.includes(value)),
		size: z.number().int().positive().max(AUDIO_LIMITS.MAX_FILE_SIZE),
	}),
	handler: async ({ userId, actorId, body }) => {
		const owner = uploadOwner(userId, actorId);
		if (!owner)
			return Response.json(
				{ error: "Upload identity required" },
				{ status: 401 },
			);
		try {
			const limited =
				!userId || !(await usersService.hasUnlimitedTranscriptions(userId));
			const quotaActorId =
				limited && userId
					? (await actorsService.findByUserId(userId))?.id
					: actorId;
			if (limited && quotaActorId) {
				const remaining = await trialUsageService.getRemaining(
					quotaActorId,
					getUtcDayKey(),
				);
				if (remaining <= 0) {
					return Response.json(
						{
							error: `Daily free limit reached (${TRIAL_DAILY_LIMIT} files/day).`,
							code: TRIAL_ERROR_CODES.DAILY_LIMIT_REACHED,
						},
						{ status: 429 },
					);
				}
			}

			return await storageService.createUpload(
				owner,
				body.filename,
				body.contentType,
				body.size,
			);
		} catch (error) {
			logger.error("Failed to generate upload token", {
				userId,
				actorId,
				error: getErrorMessage(error),
			});

			return Response.json(
				{
					error: "Upload failed",
					code: TRIAL_ERROR_CODES.UPLOAD_FAILED,
				},
				{ status: 500 },
			);
		}
	},
});
