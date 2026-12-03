import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { StorageService } from "@/services/storage";
import { createApiClient } from "./api-client";

const FIXTURE_PATH = resolve(__dirname, "../fixtures/test-audio.m4a");
const CONTENT_TYPE = "audio/mp4";

export async function uploadTestFixture(
	api: ReturnType<typeof createApiClient>,
): Promise<string> {
	const bytes = readFileSync(FIXTURE_PATH);
	const filename = "test-audio.m4a";
	const authorization = await api.post("/api/upload", {
		filename,
		contentType: CONTENT_TYPE,
		size: bytes.length,
	});
	if (!authorization.ok) {
		throw new Error(`Upload authorization returned ${authorization.status}`);
	}

	const upload: {
		url: string;
		fields: Record<string, string>;
		blobUrl: string;
	} = await authorization.json();
	const body = new FormData();
	for (const [name, value] of Object.entries(upload.fields)) {
		body.append(name, value);
	}
	body.append(
		"file",
		new Blob([new Uint8Array(bytes)], { type: CONTENT_TYPE }),
		filename,
	);
	const response = await fetch(upload.url, { method: "POST", body });
	if (!response.ok) {
		throw new Error(`Fixture upload returned ${response.status}`);
	}
	return upload.blobUrl;
}

export async function deleteTestAudio(reference: string): Promise<void> {
	await new StorageService().deleteObject(reference);
}
