import { db } from "@/db";
import { logger } from "@/lib/logger";
import { TranscriptionsService } from "./transcriptions";
import { UsersService } from "./users";
import { StorageService } from "./storage";
import { WorkflowService } from "./workflow";
import { TrialUsageService } from "./trial-usage";
import { ActorsService } from "./actors";
import {
	AssemblyAiService,
	parseTextAiProvider,
	parseTranscriptionProvider,
	TextAiService,
	TranscriptionAiService,
} from "./ai";
import { TranslationsService } from "./translations";
import { BillingSubscriptionsService } from "./billing-subscriptions";
import { TranscriptionChunksService } from "./transcription-chunks";
import { env } from "@/env";

export const transcriptionsService = new TranscriptionsService(db, logger);
export const transcriptionChunksService = new TranscriptionChunksService(db, logger);
export const usersService = new UsersService(db, logger);

const transcriptionProvider = parseTranscriptionProvider(
	env.TRANSCRIPTION_PROVIDER,
);
const summaryProvider = parseTextAiProvider(env.SUMMARY_PROVIDER);

export const transcriptionAiService = new TranscriptionAiService(
	{
		provider: transcriptionProvider,
		groqKey: env.GROQ_API_KEY || "",
		openaiKey: env.OPENAI_API_KEY || "",
	},
	logger,
);
export const textAiService = new TextAiService(
	{
		provider: "openai",
		model: env.SUMMARY_MODEL,
		apiKey: env.OPENAI_API_KEY || "",
	},
	logger,
);
export const summaryAiService =
	summaryProvider === "nebius"
		? new TextAiService(
				{ provider: summaryProvider, apiKey: env.NEBIUS_API_KEY || "" },
				logger,
			)
		: textAiService;

export const storageService = new StorageService();
export const workflowService = new WorkflowService(logger);
export const trialUsageService = new TrialUsageService(db, logger);
export const actorsService = new ActorsService(db, logger);
export const translationsService = new TranslationsService(db, logger);
export const assemblyAiService = new AssemblyAiService(
	{ apiKey: env.ASSEMBLYAI_API_KEY || "" },
	logger,
);
export const billingSubscriptionsService = new BillingSubscriptionsService(
	db,
	logger,
);
