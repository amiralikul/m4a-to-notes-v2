# WavesToText V2 — Architecture

Audio transcription SaaS that converts audio files to text via Whisper, with a web app and Telegram bot.

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack) |
| Language | TypeScript (strict mode) |
| Auth | Better Auth |
| Payments | Paddle |
| Database | Turso (managed SQLite) + Drizzle ORM |
| Storage | Railway Buckets |
| Background jobs | Inngest |
| Transcription | Groq `whisper-large-v3-turbo` / OpenAI `whisper-1` (configurable) |
| Chat | OpenAI GPT-4o (Telegram Q&A only) |
| Telegram | Grammy (webhook mode) |
| UI | React 19, Tailwind CSS 4, shadcn/ui |

---

## Directory Structure

```
src/
├── app/
│   ├── layout.tsx                     # Root layout (auth UI, payments, SiteHeader)
│   ├── page.tsx                       # Home — hero, file upload, pricing
│   ├── pricing/page.tsx               # Plan comparison + FAQ
│   ├── subscription/page.tsx          # Subscription management dashboard
│   ├── checkout/success/page.tsx      # Post-checkout confirmation
│   ├── about|contact|features/        # Static pages
│   ├── cookies|privacy|terms/         # Legal pages
│   └── api/
│       ├── upload/route.ts            # Presigned Railway Bucket uploads
│       ├── start-transcription/route.ts
│       ├── transcriptions/[id]/       # Status polling + transcript download
│       ├── me/entitlements/route.ts   # User subscription data
│       ├── telegram/route.ts          # Grammy webhook
│       ├── inngest/route.ts           # Inngest webhook (GET/POST/PUT)
│       ├── webhook/paddle/route.ts    # Paddle subscription webhooks
│       ├── auth/[...all]/route.ts     # Better Auth handler
│       ├── paddle/cancel/route.ts     # Subscription cancellation
│       ├── validate-purchase/route.ts
│       └── health/route.ts
├── components/
│   ├── file-upload.tsx                # Drag-and-drop upload + status polling
│   ├── paddle-provider.tsx            # Paddle.js SDK context
│   ├── paddle-checkout.tsx            # Checkout overlay trigger
│   ├── cancel-subscription.tsx        # Cancellation dialog
│   └── ui/                            # shadcn/ui primitives
├── hooks/
│   └── use-entitlements.tsx           # Client-side entitlements state
├── services/
│   ├── index.ts                       # Singleton instantiation
│   ├── ai/
│   │   ├── index.ts                   # AI module exports
│   │   ├── transcription-ai.service.ts # Whisper transcription (Groq/OpenAI)
│   │   ├── text-ai.service.ts         # Summary + translation (OpenAI)
│   │   ├── providers/
│   │   │   └── openai.client.ts       # OpenAI client factory
│   │   └── schemas/
│   │       └── summary.schema.ts      # Summary/translation output schema
│   ├── transcriptions.ts             # Transcription CRUD
│   ├── users.ts                       # User entitlements
│   ├── storage.ts                     # Railway Bucket operations
│   ├── conversation.ts               # Telegram conversation state
│   ├── paddle-sync.ts                # Paddle → entitlements sync
│   ├── chat.ts                        # GPT-4o chat completions
│   ├── telegram.ts                    # Direct Telegram API calls
│   └── __tests__/                     # Service unit tests
├── inngest/
│   ├── client.ts                      # Inngest client (app: m4a-to-notes-v2)
│   ├── events.ts                      # Event definitions
│   └── functions/
│       └── process-transcription.ts   # Main transcription workflow
├── db/
│   ├── schema.ts                      # Drizzle table definitions
│   └── index.ts                       # DB connection singleton
├── lib/
│   ├── errors.ts                      # Error classes (AppError hierarchy)
│   ├── logger.ts                      # JSON structured logger
│   ├── validation.ts                  # Audio file validation
│   ├── types.ts                       # Shared type definitions
│   ├── pricing.ts                     # Plan definitions and pricing
│   ├── utils.ts                       # cn() utility
│   └── constants/
│       └── plans.ts                   # Plan hierarchy + Paddle mappings
├── proxy.ts                           # Lightweight no-op Next proxy
└── test/
    ├── setup.ts                       # Test logger
    └── db.ts                          # In-memory SQLite for tests
```

---

## Database Schema

Four tables in Turso (SQLite):

```
┌─────────────────────────────────────────────┐
│ transcriptions                              │
├─────────────────────────────────────────────┤
│ id            TEXT PK                       │
│ status        TEXT (pending|processing|     │
│               completed|failed)             │
│ progress      INTEGER (0–100)               │
│ audioKey      TEXT (Railway Bucket reference)│
│ filename      TEXT                           │
│ source        TEXT (web|telegram)            │
│ transcriptText TEXT                          │
│ preview       TEXT (first 150 chars)         │
│ userMetadata  JSON                           │
│ errorDetails  JSON ({code?, message?})       │
│ createdAt     TEXT                           │
│ startedAt     TEXT                           │
│ completedAt   TEXT                           │
│ updatedAt     TEXT                           │
├─────────────────────────────────────────────┤
│ indexes: status, createdAt                  │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ userEntitlements                            │
├─────────────────────────────────────────────┤
│ userId        TEXT PK (app auth user ID)    │
│ plan          TEXT (free|pro|business)       │
│ status        TEXT (none|active|trialing|   │
│               past_due|canceled)            │
│ expiresAt     TEXT                           │
│ features      JSON (string[])               │
│ limits        JSON (Record<string, number>) │
│ createdAt     TEXT                           │
│ updatedAt     TEXT                           │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ conversations                               │
├─────────────────────────────────────────────┤
│ chatId        TEXT PK (Telegram chat ID)    │
│ data          JSON (ConversationData)       │
│ createdAt     TEXT                           │
│ updatedAt     TEXT                           │
│ expiresAt     TEXT (7-day TTL)              │
├─────────────────────────────────────────────┤
│ index: expiresAt                            │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ jobs (legacy, unused)                       │
└─────────────────────────────────────────────┘
```

---

## Service Layer

All services are singletons instantiated in `src/services/index.ts`:

| Service | Responsibility |
|---|---|
| `TranscriptionsService` | CRUD for transcription records, status transitions, progress tracking |
| `TranscriptionAiService` | Whisper API calls via Groq or OpenAI (configurable via `TRANSCRIPTION_PROVIDER` env var) |
| `TextAiService` | Transcript summary + translation |
| `StorageService` | Authorize uploads, sign reads, and delete Railway Bucket objects |
| `UsersService` | User entitlements — get, set (upsert), access checks with plan hierarchy |
| `ConversationService` | Telegram conversation state with 7-day TTL, message history for LLM context |
| `PaddleSyncService` | Webhook → fetch canonical Paddle state → map to entitlements → save |
| `TranscriptionOrchestrator` | Coordinates full transcription workflow (used by Inngest function) |
| `getChatCompletion()` | GPT-4o chat for Telegram Q&A |
| `sendTelegramMessage()` | Direct Telegram Bot API calls (used by Inngest to notify) |

---

## Authentication & Middleware

```
                    ┌──────────────────────────┐
                    │       Next Proxy          │
  All requests ────►│      (src/proxy.ts)      │
                    └────────────┬─────────────┘
                                 │
                    ┌────────────┴─────────────┐
                    │                          │
              App routes                Webhooks / public infra
              (server auth checks)      (public endpoints)
                    │                          │
              /api/upload              /api/inngest  ── Inngest signing key
              /api/start-*             /api/webhook/* ── HMAC-SHA256 (Paddle)
              /api/transcriptions/*    /api/telegram ── Bot token query param
              /api/me/*                /api/health
              /api/paddle/*
              All page routes
```

Protected API routes use Better Auth session resolution to extract `userId`.

---

## Flows

### 1. Web Transcription

```mermaid
sequenceDiagram
    participant U as User (Browser)
    participant FE as FileUpload Component
    participant UP as /api/upload
    participant ST as /api/start-transcription
    participant DB as Turso DB
    participant IG as Inngest
    participant BL as Railway Bucket
    participant AI as Groq/OpenAI Whisper
    participant PO as /api/transcriptions/[id]

    U->>FE: Drop audio file
    FE->>UP: POST (request a presigned upload)
    UP-->>FE: Presigned POST and bucket reference
    FE->>BL: Direct upload (client-side)
    BL-->>FE: Upload accepted

    FE->>ST: POST {blobUrl, filename}
    ST->>DB: Create transcription (status: pending)
    ST->>IG: Send event audio/transcription.requested
    ST-->>FE: {transcriptionId}

    Note over FE,PO: Polling every 2s

    IG->>DB: Mark processing
    IG->>AI: Transcribe using a signed audio URL
    AI->>BL: Read audio
    AI-->>IG: Transcript text
    IG->>DB: Mark completed + save text

    FE->>PO: GET (poll)
    PO->>DB: Fetch status
    PO-->>FE: {status: completed, preview, progress: 100}
    FE->>U: Display transcript + download button
```

### 2. Telegram Transcription (retired)

```mermaid
sequenceDiagram
    participant TU as Telegram User
    participant TG as Telegram API
    participant WH as /api/telegram
    participant BL as Vercel Blob
    participant DB as Turso DB
    participant IG as Inngest
    participant AI as Groq/OpenAI Whisper
    participant TN as sendTelegramMessage()

    TU->>TG: Send audio/voice message
    TG->>WH: Webhook POST

    WH->>TG: getFile (get download URL)
    TG-->>WH: File URL
    WH->>TG: Download audio
    TG-->>WH: Audio bytes
    WH->>BL: Upload audio
    BL-->>WH: Blob URL

    WH->>DB: Create transcription (source: telegram)
    WH->>IG: Send event audio/transcription.requested
    WH-->>TU: "Processing your audio..."

    IG->>BL: Download audio
    IG->>AI: transcribeAudio()
    AI-->>IG: Transcript text
    IG->>DB: Mark completed
    IG->>BL: Delete audio

    Note over IG,TN: notify-telegram step
    IG->>TN: Send transcript
    TN->>TG: sendMessage (Markdown)
    TG->>TU: Transcript text
```

### 3. Telegram Q&A (Chat with Transcriptions)

```mermaid
sequenceDiagram
    participant TU as Telegram User
    participant WH as /api/telegram
    participant CS as ConversationService
    participant DB as Turso DB
    participant GPT as GPT-4o

    TU->>WH: Text message "Summarize the key points"

    WH->>CS: getConversation(chatId)
    CS->>DB: Fetch conversation
    DB-->>CS: Conversation with messages

    WH->>CS: hasRecentTranscriptions? (30 min window)
    CS-->>WH: true

    WH->>CS: addUserMessage()
    WH->>CS: getContextForLLM(last 10 messages)
    CS-->>WH: Formatted message history

    WH->>GPT: Chat completion (system + context + question)
    GPT-->>WH: Response text

    WH->>CS: addBotResponse()
    CS->>DB: Save updated conversation
    WH-->>TU: GPT response
```

### 4. Subscription Purchase

```mermaid
sequenceDiagram
    participant U as User (Browser)
    participant PC as PaddleCheckout
    participant PA as Paddle
    participant WH as /api/webhook/paddle
    participant PS as PaddleSyncService
    participant DB as Turso DB
    participant ME as /api/me/entitlements

    U->>PC: Click "Upgrade to Pro"
    PC->>PA: Open checkout overlay (userId, priceId)
    U->>PA: Complete payment

    PA->>WH: POST transaction.completed (HMAC signed)
    WH->>WH: Verify HMAC-SHA256 signature
    WH->>PS: syncPaddleDataToKV(subscriptionId)
    PS->>PA: GET /subscriptions/{id} (canonical state)
    PA-->>PS: Subscription object
    PS->>PS: mapPaddleToEntitlements()
    PS->>DB: Upsert userEntitlements

    U->>ME: GET (poll after checkout)
    ME->>DB: Fetch entitlements
    ME-->>U: {plan: "pro", status: "active"}
    U->>U: UI updates to show active plan
```

### 5. Subscription Cancellation

```mermaid
sequenceDiagram
    participant U as User
    participant CX as CancelSubscription
    participant CA as /api/paddle/cancel
    participant PA as Paddle API
    participant WH as /api/webhook/paddle
    participant PS as PaddleSyncService
    participant DB as Turso DB

    U->>CX: Confirm cancel
    CX->>CA: POST {subscriptionId}
    CA->>PA: Cancel (effective_from: next_billing_period)
    PA-->>CA: OK
    CA-->>CX: Success

    PA->>WH: Webhook (subscription updated with scheduled_change)
    WH->>PS: syncPaddleDataToKV()
    PS->>DB: Update entitlements with scheduledChange meta
    PS-->>U: "Cancels on [date], access until then"
```

---

## Inngest: process-transcription

The core background job with 4 idempotent steps:

```
┌──────────────────────────────────────────────────────────────────┐
│  process-transcription (retries: 4, backoff: exponential)       │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  1. fetch-transcription                                          │
│     ├── Load record from DB                                      │
│     ├── Skip if already completed/failed                         │
│     └── Mark status → "processing"                               │
│                                                                  │
│  2. download-and-transcribe                                      │
│     ├── Sign Railway Bucket audio URLs                          │
│     ├── Update progress → 20%                                    │
│     ├── Call Whisper API (Groq or OpenAI)                        │
│     ├── Update progress → 90%                                    │
│     └── Throw NonRetriableError if no speech detected            │
│                                                                  │
│  3. save transcript                                              │
│     ├── Generate preview (first 150 chars)                       │
│     ├── Mark completed + save transcript                         │
│     └── Keep audio available for playback                        │
│                                                                  │
│  4. notify-telegram (conditional)                                │
│     ├── Only if source = "telegram" && chatId exists             │
│     └── Send transcript to Telegram chat (max 4000 chars)        │
│                                                                  │
│  DLQ handler: marks transcription as failed after max retries    │
└──────────────────────────────────────────────────────────────────┘
```

Groq rate limits (20 req/min) are handled by Inngest's built-in retry with exponential backoff.

---

## Access Control

Plan hierarchy: `free (0) < pro (1) < business (2)`

| Feature tier | Required plan | Required status |
|---|---|---|
| `basic` | Any (including no record) | Any |
| `pro` | `pro` or `business` | `active` or `trialing` |
| `business` | `business` | `active` or `trialing` |

Canceled or past_due users lose access to paid tiers.

---

## Environment Variables

| Variable | Used by | Required |
|---|---|---|
| `TURSO_DATABASE_URL` | DB connection | Yes |
| `TURSO_AUTH_TOKEN` | DB connection | Yes |
| `OPENAI_API_KEY` | AiService (if provider=openai), Chat (GPT-4o) | Yes |
| `TRANSCRIPTION_PROVIDER` | AiService | No (defaults to `groq`) |
| `GROQ_API_KEY` | AiService (if provider=groq) | When provider=groq |
| `TELEGRAM_BOT_TOKEN` | Telegram webhook auth + API calls | For Telegram |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Railway Bucket | Yes |
| `NEXT_PUBLIC_AUDIO_CHUNKER_URL` | Browser URL for the audio chunker, set at build time | For large uploads |
| `CHUNK_MANIFEST_SECRET` | Signed audio chunk manifests | For chunked uploads |
| `INNGEST_SIGNING_KEY` | Inngest webhook verification | Yes |
| `INNGEST_EVENT_KEY` | Inngest event sending | Yes |
| `PADDLE_API_KEY` | PaddleSyncService | For payments |
| `PADDLE_ENVIRONMENT` | Paddle SDK | For payments |
| `PADDLE_NOTIFICATION_WEBHOOK_SECRET` | Webhook HMAC verification | For payments |
| `BETTER_AUTH_SECRET` | Better Auth session signing | Yes |
| `BETTER_AUTH_URL` | Better Auth base URL | Yes |
| `GOOGLE_CLIENT_ID` | Google OAuth | Optional |
| `GOOGLE_CLIENT_SECRET` | Google OAuth | Optional |
| `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` | Paddle.js SDK | For payments |
| `NEXT_PUBLIC_PADDLE_ENV` | Paddle.js SDK | For payments |
| `NEXT_PUBLIC_POSTHOG_KEY` | Analytics | Optional |

---

## Testing

**Framework:** Vitest with in-memory SQLite (`better-sqlite3`) for DB tests.

```
src/test/db.ts      → Creates in-memory DB with schema applied
src/test/setup.ts   → Silent logger (ERROR level only)
```

Tests live in `__tests__/` directories next to source. Services are tested with real (in-memory) DB, external APIs are mocked with `vi.mock()`.
