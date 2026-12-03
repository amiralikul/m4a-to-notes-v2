FROM node:24.22.1-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
	&& rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_AUDIO_CHUNKER_URL
ARG NEXT_PUBLIC_LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID
ARG NEXT_PUBLIC_LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next.js imports DB-backed routes when collecting page data.
RUN TURSO_DATABASE_URL=file:/tmp/wavestotext-build.db npm run build

FROM node:24.22.1-bookworm-slim AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3000

CMD ["node", "server.js"]
