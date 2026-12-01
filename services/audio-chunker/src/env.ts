import { z } from "zod";

const emptyStringToUndefined = (value: unknown) =>
	value === "" ? undefined : value;

const chunkerEnvSchema = z.object({
	LOG_LEVEL: z.string().min(1).default("info"),
	S3_ENDPOINT: z.url(),
	S3_REGION: z.string().min(1),
	S3_BUCKET: z.string().min(1),
	S3_ACCESS_KEY_ID: z.string().min(1),
	S3_SECRET_ACCESS_KEY: z.string().min(1),
	CHUNK_MANIFEST_SECRET: z.string().min(32),
	ALLOWED_ORIGINS: z.preprocess(
		emptyStringToUndefined,
		z.string().min(1).optional(),
	),
	PORT: z.preprocess(
		emptyStringToUndefined,
		z.coerce.number().int().default(8080),
	),
});

export type ChunkerEnv = z.infer<typeof chunkerEnvSchema>;

export function getChunkerEnv(): ChunkerEnv {
	return chunkerEnvSchema.parse(process.env);
}
