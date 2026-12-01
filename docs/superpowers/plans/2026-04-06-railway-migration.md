# Railway Migration Implementation Plan

**Goal.** Move the Next.js app and FFmpeg audio chunker to two Railway Docker services.

**Architecture.** Deploy the existing Next.js standalone server from the repository root. Deploy the existing Express/FFmpeg service from `services/audio-chunker`. Preserve the browser's direct upload to the chunker and the app's existing Inngest handlers.

## Constraints

- Reuse the existing Turso database, managed Inngest app, and AI provider settings. Send new audio to the private Railway bucket and preserve legacy Vercel references.
- Keep migrations out of both builds and startup. Use zero schema migrations for this hosting cutover.
- Keep the Inngest contracts and the browser's two upload paths. Use presigned POST for direct uploads and signed manifests for chunks.
- There are currently no users or live traffic. Use a single switchover and keep the previous settings for rollback.

## 1. Verify both container builds

- [x] Reuse the local standalone setup in `next.config.ts`, `package.json`, `Dockerfile`, `.dockerignore`, and `railway.toml`. Confirm `npm run build` runs `next build` and the final image starts `node server.js` on `0.0.0.0` with Railway's `PORT`.
- [x] In the root Dockerfile builder stage, declare these public build arguments before `RUN npm run build` so Railway can expose the corresponding service variables to Next.js.

  ```dockerfile
  ARG NEXT_PUBLIC_APP_URL
  ARG NEXT_PUBLIC_AUDIO_CHUNKER_URL
  ARG NEXT_PUBLIC_LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID
  ARG NEXT_PUBLIC_LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID
  ```

- [x] Build both images using their separate contexts. Use development or test settings for local smoke tests. Next.js imports DB-backed routes while collecting page data. The Docker build command supplies `TURSO_DATABASE_URL=file:/tmp/wavestotext-build.db` only to `npm run build`. The standalone server reads its actual database URL at runtime.

  ```sh
  docker build --build-arg NEXT_PUBLIC_AUDIO_CHUNKER_URL=http://localhost:8080 -t wavestotext-web .
  docker build -t wavestotext-chunker services/audio-chunker
  docker run --rm --entrypoint ffmpeg wavestotext-chunker -version
  docker run --rm --entrypoint ffprobe wavestotext-chunker -version
  ```

- [x] Start the images with their service-specific test settings and `PORT` (web 3000, chunker 8080). Confirm `GET /api/health` and `GET /health` return 200. Run `npm run lint`, `npm run type-check`, and `npm test` before rollout.

Local smoke tests passed with a throwaway SQLite database and a local Blob stub. Both health endpoints responded, the browser bundle contained the chunker URL, and the chunker returned three overlapping FLAC chunks with the expected CORS header. The tests used no production credentials.

## 2. Bring up the chunker on Railway

- [x] Deploy `audio-chunker` from its existing Docker build context. Configure the Railway bucket credentials, shared manifest secret, and production browser origin. Deployment `44dac63e-af93-48fe-b9dd-25bf97ef0cd4` is healthy at `https://audio-chunker-production.up.railway.app`.
- [x] Upload a synthetic WAV to the live chunker. HTTP 201 returned three overlapping FLAC objects and a valid signed manifest. Each object returned HTTP 200 with a presigned GET and 403 without one. The synthetic objects were removed after the check.

## 3. Deploy and verify the Next.js service

- [ ] Create `web` from root `/` using `/railway.toml`. Add the generated web origin to the chunker's `ALLOWED_ORIGINS` for testing. Set the web variables from the [deployment guide](../../deployment/railway.md), including the chunker's HTTPS URL as `NEXT_PUBLIC_AUDIO_CHUNKER_URL` before building. Keep runtime secrets in service variables.
- [ ] Verify the generated web domain, both health checks, sign-in, and the browser sending its multipart upload directly to the Railway chunker. Use a representative file over 100 MiB. Verify response and upload times, temp file cleanup after success and failure, and Railway CPU, RAM, and disk headroom.
- [ ] Confirm the Railway `/api/inngest` route is reachable. After the switchover, verify that the existing Inngest app ID and function set are active at the intended URL and complete one small-file and one chunked transcription.

## 4. Cut over and retain a rollback path

- [ ] Record existing DNS, web deployment, chunker URL, Inngest sync and integration settings, and callback URLs. Use the [deployment guide](../../deployment/railway.md) to sequence the DNS and Inngest changes and to retest the production origin.
- [ ] Verify both transcription paths on the final domain. Restore the previous routing and sync settings if those checks fail.
