# Sanket (Call-Shield)

A privacy-first mobile dialer app with a real-time, on-device fraud call detection and audio intelligence layer — Recents, Contacts, and Keypad tabs plus a live in-call screen that streams real-time transcripts via Sarvam AI, scores fraud risk via SLM sliding window analysis, triggers tiered haptic alerts, and logs latency telemetry.

## Run & Operate

- **Mobile App**: `pnpm --filter @workspace/mobile dev` (Expo dev server, Expo Go & Dev Client compatible)
- **API Server**: `pnpm --filter @workspace/api-server dev` (Node.js WebSocket proxy to Sarvam AI & telemetry receiver)
- **Typecheck**: `pnpm run typecheck` (or `pnpm --filter @workspace/mobile run typecheck`)
- **Database**: `pnpm --filter @workspace/db build` (Drizzle ORM schema with Supabase RLS)

## Stack

- **Monorepo**: pnpm workspaces, Node.js 20+, TypeScript 5.9
- **Mobile**: React Native (Expo Router managed workflow), `lucide-react-native`, `react-native-svg`
- **Speech-to-Text**: Sarvam AI Realtime WebSocket API (`saaras:v4`, `mode=codemix`, `language_code=auto`) via `artifacts/api-server`
- **Threat Intelligence**: Sarvam Prism Decisions API (`sarvam-prism` via `/api/analyze`) over a 5-utterance sliding window (`conversationAnalysis.ts`), with offline fail-safe fallback and dual-layer caller reputation
- **Voice Alerts, Translation & Reports**: Bulbul v4 Flash (`/api/alert-audio`), Mayura / Sarvam-Translate (`/api/translate`), and Sarvam 105B Conversations (`/api/call-summary`)
- **Multilingual**: `react-i18next` supporting English, Hindi, and Tamil
- **Haptics**: `expo-haptics` with escalating Android vibration patterns
- **Telemetry & DB**: Drizzle ORM PostgreSQL schema for Supabase (`callThreatTelemetryTable`)
- **Local Storage**: `@react-native-async-storage/async-storage` for private on-device call history

## Key Modules

- `artifacts/mobile/lib/transcriptProvider.ts` — 16kHz PCM audio capture, RMS faint-audio detection (Speaker-Nudge), WebSocket client, adaptive burst sampling
- `artifacts/mobile/lib/conversationAnalysis.ts` — SLM intent prompt, multi-vector corroboration, fail-safe JSON parser
- `artifacts/mobile/lib/detectionEngine.ts` — transcript fraud heuristic rules, weights, and scoring
- `artifacts/mobile/lib/callerReputation.ts` — caller reputation database, normalisation, reconciliation thresholds
- `artifacts/mobile/lib/i18n.ts` — multilingual translations and live dialect switching
- `artifacts/mobile/lib/scenarios.ts` — demo scripts & interactive scenario matrix
- `artifacts/mobile/lib/callStorage.ts` — AsyncStorage persistence for call records
- `artifacts/mobile/app/call/live.tsx` — live in-call screen with live threat meter, speaker nudge banner & telemetry readout
- `artifacts/mobile/app/call/[id].tsx` — caller security report & risk breakdown
- `artifacts/mobile/app/call/demo.tsx` — interactive multi-scenario simulator
- `artifacts/api-server/src/lib/sarvam.ts` — server-side Sarvam client (Prism, Translate, Bulbul v4 Flash, 105B)
- `artifacts/api-server/src/routes/sarvam.ts` — `/api/analyze`, `/api/translate`, `/api/alert-audio`, `/api/call-summary`
- `artifacts/api-server/src/index.ts` — WebSocket proxy server to Sarvam AI and telemetry endpoint
- `lib/db/src/schema/index.ts` — Drizzle ORM schema for Supabase telemetry

## Core Architecture Highlights

- **Fail-Safe Principle (Never Fail Open)**: On model/network timeout or malformed JSON, the engine strictly maintains the prior threat level.
- **Privacy-First In-Memory Processing**: Raw audio PCM buffers are ephemeral (TTL < 500ms). Call logs remain private on the user's device.
- **Adaptive Cost Gating**: Continuous 120s/90s initial window downshifts to 30s burst samples every 2 minutes on safe calls, re-escalating instantly on suspicious vectors.
- **Multi-Vector Corroboration**: High-risk escalation requires distinct corroborating signals across the 5-utterance window (e.g. Authority Impersonation + Urgency/Isolation).
