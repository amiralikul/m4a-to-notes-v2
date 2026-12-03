# Railway Migration Design

Updated 2026-11-30.

Move the Next.js app and the FFmpeg audio chunker to two Docker services in the same Railway project. Keep Turso, managed Inngest, and the AI providers. Store new audio in a private Railway bucket and preserve historical Vercel Blob references.

## Service boundaries

| Service         | Build context            | Dockerfile                          | Health check  | Role                                                                                  |
| --------------- | ------------------------ | ----------------------------------- | ------------- | ------------------------------------------------------------------------------------- |
| `web`           | Repository root          | `Dockerfile`                        | `/api/health` | Next.js standalone server, web UI, API, and Inngest handlers                          |
| `audio-chunker` | `services/audio-chunker` | `services/audio-chunker/Dockerfile` | `/health`     | Express endpoint, FFmpeg, temporary audio files, and chunk uploads to Railway Buckets |

The browser sends files over the app's 100 MiB threshold directly to the chunker's public HTTPS `POST /chunk` endpoint. The chunker uploads FLAC chunks to the private bucket and returns a signed manifest. The browser submits that manifest to the Next.js app, and the existing Inngest workflow transcribes and merges the chunks. For small files, Next.js issues a scoped presigned POST on the private bucket. Turso keeps stable object references in the existing fields. Playback and Inngest sign reads when needed.

With no live users, the reason to keep two services is to reuse the current endpoint and Dockerfiles with minimal application changes. Separate resource allocations remain available if needed. Putting FFmpeg in the Next.js container would require changing how uploads reach the chunker and would share resources with web traffic. Hosting the chunker on Railway while leaving Next.js on Vercel remains a fallback when troubleshooting, but leaves the app on the serverless runtime.

## Deployment behavior

- Give the chunker a stable public HTTPS URL. Set it as `NEXT_PUBLIC_AUDIO_CHUNKER_URL` when building the web image. Set the chunker's `ALLOWED_ORIGINS` to the exact browser origins used for rollout and production.
- Keep the current `/chunk` multipart request and include a proof for the returned manifest. The current route is unauthenticated, and its CORS allowlist only controls browser access to responses. Verify any existing ingress protections and account for direct requests that can consume compute, disk, and Blob storage.
- Scope credentials by service. Share bucket credentials and the manifest secret between the two services. The web service also uses the existing database, Inngest, auth, billing, and provider settings.
- Keep database migrations separate from image builds and service startup. The hosting cutover requires zero schema changes.
- Keep Inngest app ID `m4a-to-notes-v2`, its functions, and event contracts. Update the existing production app sync to the new serving URL if needed, and prevent Vercel deployment integration from silently syncing it back.
- Preserve the previous web and chunker endpoints through the rollback window. Record DNS and Inngest settings before cutover.

## Acceptance criteria

- Both Railway services boot and return successful health checks.
- A browser on the intended web origin completes both the existing small-file flow and a representative large-file upload through Railway, with working Inngest execution and a completed transcript in Turso.
- A representative large upload finishes within the Railway edge and application timeouts. Measure chunker memory, CPU, and temporary disk use, and check cleanup after a failed request. The current implementation writes temporary files and streams each generated chunk to the bucket.
- The previous web deployment and chunker path can be restored by routing traffic and Inngest back to their previous endpoints. Keep Turso and the object stores intact. A compatible web rollback must support Railway references created after the cutover.

[Implementation plan](../plans/2026-04-06-railway-migration.md) · [Deployment guide](../../deployment/railway.md)
