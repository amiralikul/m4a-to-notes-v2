# Audio Chunker Service

Standalone microservice for large-audio chunking.

## What it does

- Accepts one audio file (`multipart/form-data`, field name: `audio`)
- Splits audio into overlapping chunks using native `ffmpeg`
- Re-encodes chunks to `audio/flac` (`16kHz`, mono)
- Streams chunks to a private Railway Bucket
- Returns `chunks[]` and `chunkProof` for `/api/start-transcription`

## API

### `GET /health`

Returns service health.

### `POST /chunk`

`multipart/form-data`:

- `audio` (required): audio file up to `1GB`
- `chunkSeconds` (optional): default `600`
- `overlapSeconds` (optional): default `10`

Response:

```json
{
  "jobId": "uuid",
  "filename": "meeting.m4a",
  "chunkCount": 1,
  "totalDurationMs": 600000,
  "chunkSeconds": 600,
  "overlapSeconds": 10,
  "chunkProof": "64-character hexadecimal signature",
  "chunks": [
    {
      "chunkIndex": 0,
      "blobUrl": "s3://example-bucket/transcription-chunks/uuid/meeting_0000.flac",
      "startMs": 0,
      "endMs": 600000,
      "sizeBytes": 1234567,
      "contentType": "audio/flac"
    }
  ]
}
```

## Environment

- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` (required)
- `CHUNK_MANIFEST_SECRET` (required, at least 32 characters, shared with the web service)
- `PORT` (optional, default `8080`)
- `ALLOWED_ORIGINS` (optional, comma-separated CORS origins)
- `LOG_LEVEL` (optional, default `info`)

## Local dev

```bash
cd services/audio-chunker
npm ci
npm run dev
```

## Deploy

The included `Dockerfile` installs FFmpeg. See the [Railway deployment guide](../../docs/deployment/railway.md).
