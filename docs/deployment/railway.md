# Railway Deployment Guide

Deploy the Next.js app and the FFmpeg chunker as two services in one Railway project. Both use the private Railway bucket named `wavestotext-audio` for new audio. The web service continues to use the existing production Turso database, managed Inngest environment, and AI providers.

## Service setup

| Setting                             | Web                                               | Audio chunker                                |
| ----------------------------------- | ------------------------------------------------- | -------------------------------------------- |
| Suggested service name              | `web`                                             | `audio-chunker`                              |
| Repository root directory           | `/`                                               | `/services/audio-chunker`                    |
| Dockerfile relative to service root | `Dockerfile`                                      | `Dockerfile`                                 |
| Railway configuration               | `/railway.toml`                                   | Service settings with health check `/health` |
| Health check                        | `/api/health`                                     | `/health`                                    |
| Networking                          | Public HTTPS, then the existing production domain | Public HTTPS at a stable hostname            |

Connect both services to the `railway-migration` branch of `amiralikul/m4a-to-notes-v2`. Set each health check in that service's Railway settings. The repository-level configuration covers the shared Docker build only. Use the same reviewed revision for both services. Confirm the chunker builds from its own directory and uses its own Dockerfile. Both containers must listen on Railway's `PORT`. Generate the service domains before building the web image. The browser posts uploads over 100 MiB directly to the chunker, so the chunker's URL must be reachable from the browser. [Railway monorepo setup](https://docs.railway.com/deployments/monorepo) · [Railway Dockerfile builds](https://docs.railway.com/builds/dockerfiles)

## Environment variables

### Web build

Set `NEXT_PUBLIC_AUDIO_CHUNKER_URL` to the chunker's HTTPS origin, without a trailing slash. Pass it and the existing `NEXT_PUBLIC_APP_URL` and enabled `NEXT_PUBLIC_LEMONSQUEEZY_PRO_*_VARIANT_ID` values into the Docker builder stage before `next build`. For production, use the canonical app URL for `NEXT_PUBLIC_APP_URL`. A change to a public build variable requires rebuilding the web image. Keep secrets in runtime service variables. [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)

### Web runtime

Copy the active production values from the current deployment, including the following where applicable.

| Dependency                   | Variables                                                                                                                                                                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Turso                        | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`                                                                                                                                                                                                                                      |
| Railway bucket               | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CHUNK_MANIFEST_SECRET`                                                                                                                                                                  |
| Legacy Vercel audio deletion | Existing `BLOB_READ_WRITE_TOKEN` or `M4A_TO_NOTES_READ_WRITE_TOKEN`, if available                                                                                                                                                                                             |
| Inngest                      | `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`                                                                                                                                                                                                                                    |
| Auth and email               | Existing Better Auth settings and secrets, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `AUTH_EMAIL_FROM`, `AUTH_EMAIL_APP_NAME`, `TRIAL_COOKIE_SECRET`                                                                                                      |
| Billing                      | `LEMONSQUEEZY_API_KEY`, `LEMONSQUEEZY_STORE_ID`, `LEMONSQUEEZY_WEBHOOK_SECRET`                                                                                                                                                                                                |
| AI and job data              | `TRANSCRIPTION_PROVIDER`, `SUMMARY_PROVIDER`, `SUMMARY_MODEL`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_MAX_RETRIES`, `ANTHROPIC_MAX_ATTEMPTS`, `ASSEMBLYAI_API_KEY`, `BRIGHTDATA_API_KEY`, `BRIGHTDATA_LINKEDIN_JOBS_DATASET_ID` |
| Runtime                      | `NODE_ENV=production`, optional `LOG_LEVEL`                                                                                                                                                                                                                                   |

Retain the existing auth secret and production callback URLs. If testing auth on a generated Railway domain, use an authorized test origin and callback configuration instead of replacing the production callback.

To generate summaries with Nebius Token Factory, add `NEBIUS_API_KEY` to the web service's Variables tab and set `SUMMARY_PROVIDER=nebius` after deploying a build that supports it. Nebius uses `openai/gpt-oss-120b`. `SUMMARY_MODEL` configures the OpenAI text client used for translations and OpenAI summaries. [Nebius Token Factory quickstart](https://docs.tokenfactory.nebius.com/quickstart)

### Audio chunker runtime

- Set the five `S3_*` variables in both services from the bucket credentials or Railway bucket references. Use the S3 API bucket name, including its suffix.
- Set the same `CHUNK_MANIFEST_SECRET` in both services. It must be at least 32 characters. The chunker signs its manifest and the app validates it before starting transcription.
- Configure bucket CORS for `POST`, `GET`, and `HEAD` from the production and generated test web origins. The browser submits the server's presigned POST directly to the bucket.
- Turso stores new audio references as stable `s3://` references in the existing fields. The app signs reads on demand for playback and transcription. Existing Vercel Blob references stay in place and require the old store to serve those files.
- Set `ALLOWED_ORIGINS` to a comma-separated list of exact HTTPS web origins, including the production origin and the generated web origin during testing. Remove the test origin when it is no longer needed.
- Set `LOG_LEVEL` only if the default is unsuitable. Confirm the app uses Railway's injected `PORT`.
- Give the chunker enough temporary disk for concurrent uploads and generated chunks. Check RAM as well, since it reads each output chunk into memory for Blob upload.
- Verify the existing ingress controls for the chunker. CORS alone does not stop direct requests to `POST /chunk`.

## Database migration policy

Use the same production Turso database throughout the rollout and rollback. The hosting and storage cutover requires zero schema migrations. Keep migrations out of image builds and container startup. Reserve `npm run db:migrate:deploy` for a separately reviewed release that requires a schema change.

## Pre-cutover validation

There are currently no users or live traffic. Run the smoke tests, then switch DNS and the existing Inngest endpoint in one pass.

1. Record the current production DNS, deploy revisions, chunker URL, auth and webhook callback URLs, Inngest app serving URL, and Vercel integration behavior.
2. Deploy the chunker first. Check `GET /health`, then post a non-sensitive test file to `/chunk` with the generated web origin and verify the CORS response and signed chunk manifest and readable FLAC objects via presigned GET.
3. Build and deploy the web service with the chunker's HTTPS URL. From the generated web domain, check `/`, `/api/health`, sign-in, history reads, and the presigned direct-upload and signed playback paths. From the browser, verify a representative file over 100 MiB takes the chunker path and returns a valid manifest.
4. Exercise a representative large upload. Record upload and time-to-response, CPU, RAM, temporary disk, and cleanup on failure. Railway documents a five-minute request-body upload limit, a five-minute inactivity limit, and a fifteen-minute request ceiling. The chunker returns a manifest after processing, so test the full browser request, including the period after upload. If the test exceeds those limits, resolve the upload path before switching domains. [Railway public networking limits](https://docs.railway.com/networking/public-networking/specs-and-limits)
5. Confirm the Railway `/api/inngest` route is reachable. Run the end-to-end checks after the existing Inngest app points to Railway.

## Production cutover

1. Confirm both services and the generated domains passed pre-cutover checks. Pause any manual test runs during the switch.
2. Repoint the existing production web domain to Railway. Check DNS, HTTPS, the app health endpoint, and the production origin's access to the new chunker.
3. Verify the existing production Inngest app `m4a-to-notes-v2` serves the same functions at the intended `/api/inngest` URL. If that URL used the previous deployment hostname, resync the existing app to the stable production URL. Ensure the Vercel integration cannot resync a later Vercel deploy over the Railway sync. [Inngest apps and syncs](https://www.inngest.com/docs/platform-and-operations/apps-and-syncs)
4. Complete a small-file and a representative large-file transcription from the production web domain using a test account. Confirm the Inngest steps execute on Railway and finish, the transcripts appear in history, and the chunks land in the private Railway bucket. Check production auth, billing webhook delivery, and service metrics before retiring the old endpoints.

## Rollback

1. Restore the previous DNS target and confirm the prior app build's chunker URL still serves uploads. Verify the domain resolves to the previous web deployment.
2. Restore and verify the previous production Inngest serving URL and integration settings. If the app used the same stable hostname before and after the cutover, confirm that it resolves back to Vercel and that Inngest reaches the prior handlers.
3. Restore any callback settings changed during the rollout. Verify sign-in, a real upload, and a completed transcription. Keep the Railway bucket and Turso data intact. A web rollback that needs to read new recordings must use a build with Railway bucket support.

[Implementation plan](../superpowers/plans/2026-04-06-railway-migration.md)
