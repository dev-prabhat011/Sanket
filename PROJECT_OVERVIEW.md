# Sanket (Call-Shield) — Project Overview

## 🛡️ What We're Building

**Sanket** (Call-Shield) is a privacy-first, ultra-low-latency threat detection dialer application and real-time audio intelligence pipeline built with **React Native (Expo)** inside a **pnpm monorepo**. It is engineered to protect citizens in India against **Digital Arrest**, law enforcement impersonation, and coercive voice-phishing (vishing) scams.

When a call is active, Sanket captures ambient audio, streams it to an ultra-fast Speech-to-Text (STT) pipeline supporting Indian languages and code-switching, evaluates the conversation with a Small Language Model (SLM) across a 5-utterance sliding window, and raises immediate visual, multilingual, and tiered haptic warnings to break the victim's trance.

---

## 🌟 Key Capabilities & Technical Highlights

### 1. ⚡ Real-Time STT WebSocket Pipeline (Sarvam AI)
- Proxies 16kHz raw PCM audio chunks via a lightweight Node.js WebSocket proxy (`/api/stt`) to Sarvam AI's Realtime API (`saaras:v4`, `mode=codemix`, `language_code=auto`).
- Automatic language detection across **22 Indian languages** and code-switched dialects (**Hinglish**, **Tanglish**).
- Ultra-low round-trip latency (<200ms STT return).

### 2. 🔊 Real Acoustic Audio Loop & Speaker-Nudge UX
- Configured with native Acoustic Echo Cancellation (AEC) and Noise Suppression.
- Computes in-memory Root-Mean-Square (RMS) amplitude on incoming PCM buffers (strict buffer hygiene: raw audio memory TTL < 500ms).
- If audio volume remains below conversational threshold (indicating the device is held to the ear), triggers an animated **Speaker-Nudge Banner**: *"🔊 Switch to Speakerphone for Real-Time AI Call Shielding"*.

### 3. 🧠 SLM Context Optimization & Multi-Vector Corroboration
- Maintains an unbroken **5-utterance sliding window** with filler-word stripping (`removeFillerWords`).
- Evaluates high-threat Indian scam patterns:
  - *CBI / Police / ED / Customs Impersonation & Digital Arrest orders*
  - *FedEx / Parcel Seizure & Narcotics Claims*
  - *Urgent Electricity (TNEB) Disconnection Threats*
  - *Urgent UPI Transfers, Fine Demands, and OTP Disclosures*
- Evaluates the 5-utterance sliding window via `/api/analyze` powered by **Sarvam Prism** (`POST /v2/systemone`, calibrated probabilities, zero free-form text generation), with deterministic offline fallback and strict fail-safe hold.
- Optional **Mayura / Sarvam-Translate** (`/api/translate`), **Bulbul v4 Flash** spoken warnings (`/api/alert-audio`), and **Sarvam 105B Conversations** post-call 1930 complaint summaries (`/api/call-summary`).
- **Fail-Safe Principle (Never Fail Open):** On network timeouts, model drops, or JSON parse errors, the engine strictly **holds the previous threat level**; it never auto-downgrades to `SAFE`.

### 4. ⏱️ Adaptive Sampling & Cost Gating
- **Continuous Mode:** Active on call start (initial 120s for native unknown numbers, 90s for VoIP).
- **Downshifted Burst Mode:** If initial window expires with threat level strictly `SAFE`, continuous streaming pauses and switches to 30-second STT evaluation bursts every 2 minutes.
- **Re-Escalation:** If any suspicious vector fires during a burst, immediately returns to Continuous Mode for the rest of the call.
- **Context Retention:** The sliding text window persists unbroken across mode transitions to catch delayed financial coercion.

### 5. 🌐 Dynamic Multilingual UI (`react-i18next`) & Tiered Haptics (`expo-haptics`)
- Instant locale switching across **English (`en`)**, **Hindi (`hi`)**, and **Tamil (`ta`)** based on caller language.
- Real-time warning banners dynamically switch language to match the scammer's spoken dialect.
- **Tiered Haptic System:**
  - `SUSPICIOUS`: Warning haptic pulse.
  - `HIGH_RISK` / `LIKELY_FRAUD`: Aggressive error pulse paired with an escalating Android vibration pattern `[0, 400, 200, 400, 200, 600]`.

### 6. 📊 Latency Benchmarking & Supabase Telemetry
- Pipeline latency instrumentation tagging `t_chunk_sent`, `t_stt_received`, `t_slm_start`, and `t_verdict_emitted`.
- Telemetry persisted to PostgreSQL/Supabase via Drizzle ORM (`callThreatTelemetryTable`) under Row Level Security (RLS) with zero storage of raw audio or transcript PII.
- Real-time on-screen telemetry debug readout overlay in the live call screen.

---

## 🏗️ System Architecture

```mermaid
graph TD
    subgraph Mobile ["artifacts/mobile (Expo / React Native)"]
        UI["Dialer UI (Recents, Contacts, Keypad)"]
        LiveCall["Live Call Screen (live.tsx)"]
        i18n["react-i18next (EN / HI / TA)"]
        Haptics["expo-haptics & Android Vibration"]
        SpeakerNudge["RMS Amplitude & Speaker-Nudge"]
        STTProvider["transcriptProvider.ts (AEC & WebSocket)"]
        SLM["conversationAnalysis.ts (SLM Sliding Window)"]
        Reputation["callerReputation.ts & detectionEngine.ts"]
        Storage["AsyncStorage (Local Call Log)"]
    end

    subgraph Backend ["artifacts/api-server (Node.js)"]
        WSServer["WebSocket Proxy (/api/stt)"]
        SarvamWS["Sarvam AI Realtime API (saaras:v4)"]
        SarvamAPIs["Sarvam Prism / Mayura / Bulbul v4 Flash / 105B"]
        TelemetryAPI["Telemetry Endpoint (/api/telemetry)"]
    end

    subgraph Database ["lib/db (Drizzle ORM & Supabase)"]
        Drizzle["Drizzle ORM Schema"]
        SupabaseRLS["Supabase Database (RLS Enabled)"]
    end

    UI --> LiveCall
    LiveCall --> SpeakerNudge
    LiveCall --> i18n
    LiveCall --> Haptics
    LiveCall --> STTProvider
    LiveCall --> Storage

    STTProvider -->|16kHz PCM Chunks| WSServer
    WSServer -->|Proxy wss://| SarvamWS
    SarvamWS -->|Partial & Final Transcripts| WSServer
    WSServer -->|Transcript Events + language_code| STTProvider

    STTProvider --> SLM
    SLM --> LiveCall
    Reputation --> LiveCall

    LiveCall -->|End-of-Call Latency Metrics| TelemetryAPI
    TelemetryAPI --> Drizzle
    Drizzle --> SupabaseRLS
```

---

## 📁 Monorepo Structure & Key Modules

```
Call-Shield/
├── artifacts/
│   ├── mobile/                           # React Native / Expo Mobile Application
│   │   ├── app/
│   │   │   ├── (tabs)/                   # Recents, Contacts, Keypad screens
│   │   │   ├── call/
│   │   │   │   ├── live.tsx              # Live in-call screen with threat meter & debug overlay
│   │   │   │   ├── [id].tsx              # Caller security report & risk breakdown
│   │   │   │   └── demo.tsx              # Interactive multi-scenario fraud simulator
│   │   │   └── _layout.tsx               # Root navigation layout
│   │   ├── components/                   # UI components (RiskScoreCard, CallRow, FlagBanner, etc.)
│   │   ├── lib/
│   │   │   ├── conversationAnalysis.ts   # SLM intent prompt, multi-signal corroboration & fail-safe JSON parser
│   │   │   ├── transcriptProvider.ts     # Audio recording, RMS amplitude, STT WebSocket client & burst gating
│   │   │   ├── detectionEngine.ts        # Stateless transcript heuristics, rules & weights
│   │   │   ├── callerReputation.ts       # Caller reputation scoring, normalisation & reconciliation
│   │   │   ├── i18n.ts                   # Multilingual i18n configuration (EN / HI / TA)
│   │   │   ├── callStorage.ts            # On-device AsyncStorage persistence
│   │   │   └── scenarios.ts              # Demo scripts & scenario matrix
│   │   └── metro.config.js               # Metro bundler config with pnpm symlink resolution
│   │
│   └── api-server/                       # Node.js backend
│       └── src/
│           ├── index.ts                  # WebSocket proxy server to Sarvam AI (saaras:v4)
│           ├── lib/sarvam.ts             # Server-side client (Prism, Translate, Bulbul TTS, 105B)
│           └── routes/                   # /api/telemetry, /api/analyze, /api/translate, /api/alert-audio, /api/call-summary
│
├── lib/
│   ├── db/                               # Drizzle ORM schema targeting Supabase with RLS
│   │   └── src/schema/index.ts           # callThreatTelemetryTable definition
│   ├── api-zod/                          # Shared Zod validation schemas
│   └── api-client-react/                 # React Query client hooks
│
├── Plan A forward.md                     # Phase 0 architectural execution specifications
├── README.md                             # Repository introduction & quick start guide
└── package.json                          # Workspace root configuration
```

---

## 🚦 Roadmap & Implementation Status

| Milestone | Status | Details |
|---|---|---|
| **Phase 0: Real Acoustic Audio Loop** | ✅ Completed | 16kHz PCM capture, RMS volume monitor, Speaker-Nudge banner UX |
| **Phase 0: Realtime STT Pipeline** | ✅ Completed | Sarvam AI `saaras:v4` WebSocket proxy, 22 Indian languages + Hinglish/Tanglish |
| **Phase 0: Threat Engine & Fail-Safe** | ✅ Completed | Sarvam Prism (`sarvam-prism`) via `/api/analyze`, 5-utterance sliding window, offline fail-safe fallback |
| **Phase 0: Voice Alert & 1930 Report** | ✅ Completed | Bulbul v4 Flash (`/api/alert-audio`), Mayura translate (`/api/translate`), Sarvam 105B summary (`/api/call-summary`) |
| **Phase 0: Adaptive Cost Gating** | ✅ Completed | Continuous (120s) ➔ Downshifted Burst (30s / 2m) ➔ Re-escalation |
| **Phase 0: Dynamic i18n & Tiered Haptics** | ✅ Completed | English/Hindi/Tamil auto-switch, escalating haptic warning pulse |
| **Phase 0: Telemetry & Latency Instrumentation** | ✅ Completed | Supabase RLS logging via Drizzle ORM, on-screen debug readout |
| **Phase 0: Interactive Demo Simulator** | ✅ Completed | Multi-scenario tester (`demo.tsx`) for CBI, FedEx, TNEB & Bank scams |
| **Phase 1: Android Dev Client & Call State Triggers** | 🟡 Next | `TelephonyCallback` & VoIP `NotificationListenerService` integration |
| **Phase 1: Native Audio Tap (CallScreeningService)** | 🟡 Next | Custom native module for direct in-call audio screening |
| **Phase 2: Community Threat Intelligence** | 🟢 Planned | Crowd-sourced scam number reporting & sync |
