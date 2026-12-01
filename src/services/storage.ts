import {
	createHash,
	createHmac,
	randomUUID,
	timingSafeEqual,
} from "node:crypto";
import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { del } from "@vercel/blob";
import { env } from "@/env";
import { AUDIO_LIMITS } from "@/lib/validation";

type ChunkReference = {
	chunkIndex: number;
	blobUrl: string;
	startMs: number;
	endMs: number;
};

function uploadPrefix(owner: string) {
	return `uploads/${createHash("sha256").update(owner).digest("hex")}/`;
}

export function uploadOwner(userId: string | null, actorId: string | null) {
	if (userId) return `user:${userId}`;
	if (actorId) return `actor:${actorId}`;
	return null;
}

export function audioPlaybackPath(reference: string, transcriptionId: string) {
	return reference.startsWith("s3://")
		? `/api/transcriptions/${encodeURIComponent(transcriptionId)}/audio`
		: reference;
}

export class StorageService {
	private client?: S3Client;

	private bucket() {
		const {
			S3_ENDPOINT: endpoint,
			S3_REGION: region,
			S3_BUCKET: name,
			S3_ACCESS_KEY_ID: accessKeyId,
			S3_SECRET_ACCESS_KEY: secretAccessKey,
		} = process.env;
		if (!endpoint || !region || !name || !accessKeyId || !secretAccessKey) {
			throw new Error("Railway bucket is not configured");
		}
		this.client ??= new S3Client({
			endpoint,
			region,
			credentials: { accessKeyId, secretAccessKey },
			requestChecksumCalculation: "WHEN_REQUIRED",
		});
		return { name, client: this.client };
	}

	private key(reference: string) {
		const prefix = `s3://${this.bucket().name}/`;
		return reference.startsWith(prefix) ? reference.slice(prefix.length) : null;
	}

	async createUpload(
		owner: string,
		filename: string,
		contentType: string,
		size: number,
	) {
		const { name, client } = this.bucket();
		const extension =
			filename.match(/\.[a-zA-Z0-9]+$/)?.[0].toLowerCase() ?? "";
		const key = `${uploadPrefix(owner)}${randomUUID()}${extension}`;
		const { url, fields } = await createPresignedPost(client, {
			Bucket: name,
			Key: key,
			Expires: 600,
			Fields: { "Content-Type": contentType },
			Conditions: [
				["eq", "$Content-Type", contentType],
				["content-length-range", size, size],
			],
		});
		return { url, fields, blobUrl: `s3://${name}/${key}` };
	}

	async canUseUpload(reference: string, owner: string) {
		if (!reference.startsWith("s3://")) return false;
		const key = this.key(reference);
		if (!key?.startsWith(uploadPrefix(owner))) return false;
		const { name, client } = this.bucket();
		try {
			const object = await client.send(
				new HeadObjectCommand({ Bucket: name, Key: key }),
			);
			return Boolean(
				object.ContentLength &&
					object.ContentLength <= AUDIO_LIMITS.MAX_FILE_SIZE &&
					object.ContentType &&
					AUDIO_LIMITS.VALID_MIME_TYPES.includes(object.ContentType),
			);
		} catch (error) {
			if (
				error instanceof Error &&
				["NotFound", "NoSuchKey"].includes(error.name)
			)
				return false;
			throw error;
		}
	}

	canUseChunks(chunks: ChunkReference[], proof: string | undefined) {
		const secret = process.env.CHUNK_MANIFEST_SECRET;
		if (!secret || !proof || !/^[0-9a-f]{64}$/.test(proof)) return false;
		if (
			!chunks.every(({ blobUrl }) =>
				this.key(blobUrl)?.startsWith("transcription-chunks/"),
			)
		) {
			return false;
		}
		const expected = createHmac("sha256", secret)
			.update(
				JSON.stringify(
					chunks.map(({ chunkIndex, blobUrl, startMs, endMs }) => [
						chunkIndex,
						blobUrl,
						startMs,
						endMs,
					]),
				),
			)
			.digest();
		return timingSafeEqual(expected, Buffer.from(proof, "hex"));
	}

	async readUrl(reference: string) {
		if (!reference.startsWith("s3://")) return reference;
		const key = this.key(reference);
		if (!key) throw new Error("Invalid Railway object reference");
		const { client, name } = this.bucket();
		return getSignedUrl(
			client,
			new GetObjectCommand({ Bucket: name, Key: key }),
			{ expiresIn: 3600 },
		);
	}

	async deleteObject(reference: string) {
		if (!reference.startsWith("s3://")) {
			await del(reference, {
				token: env.BLOB_READ_WRITE_TOKEN || env.M4A_TO_NOTES_READ_WRITE_TOKEN,
			});
			return;
		}
		const key = this.key(reference);
		if (!key) throw new Error("Invalid Railway object reference");
		const { client, name } = this.bucket();
		await client.send(new DeleteObjectCommand({ Bucket: name, Key: key }));
	}
}
