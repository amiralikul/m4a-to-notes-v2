import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const emptyStringToUndefined = (value: unknown) =>
	value === "" ? undefined : value;

const optionalString = () =>
	z.preprocess(emptyStringToUndefined, z.string().min(1).optional());

export const env = createEnv({
	server: {
		NODE_ENV: z
			.enum(["development", "test", "production"])
			.default("development"),
		TURSO_DATABASE_URL: optionalString(),
		TURSO_AUTH_TOKEN: optionalString(),
		LOG_LEVEL: z.enum(["ERROR", "WARN", "INFO", "DEBUG"]).default("INFO"),
		GOOGLE_CLIENT_ID: optionalString(),
		GOOGLE_CLIENT_SECRET: optionalString(),
		RESEND_API_KEY: optionalString(),
		AUTH_EMAIL_FROM: optionalString(),
		AUTH_EMAIL_APP_NAME: z.string().min(1).default("AudioScribe"),
		TRANSCRIPTION_PROVIDER: optionalString(),
		SUMMARY_PROVIDER: optionalString(),
		GROQ_API_KEY: optionalString(),
		OPENAI_API_KEY: optionalString(),
		NEBIUS_API_KEY: optionalString(),
		SUMMARY_MODEL: optionalString(),
		ASSEMBLYAI_API_KEY: optionalString(),
		TRIAL_COOKIE_SECRET: optionalString(),
		PADDLE_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
		PADDLE_API_KEY: optionalString(),
		PADDLE_CLIENT_TOKEN: optionalString(),
		PADDLE_WEBHOOK_SECRET: optionalString(),
		PADDLE_PRO_MONTHLY_PRICE_ID: optionalString(),
		PADDLE_PRO_YEARLY_PRICE_ID: optionalString(),
		PADDLE_DAY_PASS_PRICE_ID: optionalString(),
	},
	client: {
		NEXT_PUBLIC_APP_URL: optionalString(),
		NEXT_PUBLIC_AUDIO_CHUNKER_URL: optionalString(),
	},
	runtimeEnv: {
		NODE_ENV: process.env.NODE_ENV,
		TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
		TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
		LOG_LEVEL: process.env.LOG_LEVEL,
		GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
		GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
		RESEND_API_KEY: process.env.RESEND_API_KEY,
		AUTH_EMAIL_FROM: process.env.AUTH_EMAIL_FROM,
		AUTH_EMAIL_APP_NAME: process.env.AUTH_EMAIL_APP_NAME,
		TRANSCRIPTION_PROVIDER: process.env.TRANSCRIPTION_PROVIDER,
		SUMMARY_PROVIDER: process.env.SUMMARY_PROVIDER,
		GROQ_API_KEY: process.env.GROQ_API_KEY,
		OPENAI_API_KEY: process.env.OPENAI_API_KEY,
		NEBIUS_API_KEY: process.env.NEBIUS_API_KEY,
		SUMMARY_MODEL: process.env.SUMMARY_MODEL,
		ASSEMBLYAI_API_KEY: process.env.ASSEMBLYAI_API_KEY,
		TRIAL_COOKIE_SECRET: process.env.TRIAL_COOKIE_SECRET,
		PADDLE_ENVIRONMENT: process.env.PADDLE_ENVIRONMENT,
		PADDLE_API_KEY: process.env.PADDLE_API_KEY,
		PADDLE_CLIENT_TOKEN: process.env.PADDLE_CLIENT_TOKEN,
		PADDLE_WEBHOOK_SECRET: process.env.PADDLE_WEBHOOK_SECRET,
		PADDLE_PRO_MONTHLY_PRICE_ID: process.env.PADDLE_PRO_MONTHLY_PRICE_ID,
		PADDLE_PRO_YEARLY_PRICE_ID: process.env.PADDLE_PRO_YEARLY_PRICE_ID,
		PADDLE_DAY_PASS_PRICE_ID: process.env.PADDLE_DAY_PASS_PRICE_ID,
		NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
		NEXT_PUBLIC_AUDIO_CHUNKER_URL: process.env.NEXT_PUBLIC_AUDIO_CHUNKER_URL,
	},
});
