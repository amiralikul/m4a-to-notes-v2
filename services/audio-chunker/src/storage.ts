import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import {
	DeleteObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import type { ChunkerEnv } from "./env.js";

export function createChunkStorage(env: ChunkerEnv) {
	const client = new S3Client({
		endpoint: env.S3_ENDPOINT,
		region: env.S3_REGION,
		credentials: {
			accessKeyId: env.S3_ACCESS_KEY_ID,
			secretAccessKey: env.S3_SECRET_ACCESS_KEY,
		},
		requestChecksumCalculation: "WHEN_REQUIRED",
	});

	return {
		async upload(key: string, path: string) {
			const { size } = await stat(path);
			await client.send(
				new PutObjectCommand({
					Bucket: env.S3_BUCKET,
					Key: key,
					Body: createReadStream(path),
					ContentLength: size,
					ContentType: "audio/flac",
				}),
			);
			return { reference: `s3://${env.S3_BUCKET}/${key}`, size };
		},
		async remove(key: string) {
			await client.send(
				new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }),
			);
		},
	};
}
