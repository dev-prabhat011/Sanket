# 🛡️ Sanket (Call-Shield)

> **Sanket** is a privacy-first, ultra-low-latency threat detection pipeline and React Native (Expo) dialer application designed to protect citizens in India against **Digital Arrest**, police impersonation, and coercive voice-phishing (vishing) scams.

---

## 🌟 Key Features

- **⚡ Real-Time STT WebSocket Pipeline (Sarvam AI)**:
  - Proxies 16kHz audio stream chunks to Sarvam AI's Realtime WebSocket API (`wss://api.sarvam.ai/speech-to-text-realtime/ws`).
  - Powered by the `saaras:v4` model (`mode=codemix`, `language_code=auto`) for automatic language detection across **22 Indian languages** + English and code-switched speech (**Hinglish**, **Tanglish**).
  - Pairs with **Sarvam Prism** (`/api/analyze`, `~330–400ms` calibrated probabilities, `output_tokens: 0`), **Mayura / Sarvam Translate** (`/api/translate`), **Bulbul v4 Flash** spoken warnings (`/api/alert-audio`), and **Sarvam 105B Conversations** 1930 complaint summaries (`/api/call-summary`).
  - Sub-200ms round-trip latency.

- **🧠 SLM Context Optimization & Indian Scam Vectors**:
  - Dense 5-utterance sliding window (`getSlidingWindow`) with filler word stripping (`removeFillerWords`).
  - Uses **Sarvam Prism** (`/v2/systemone` Decisions API) via `/api/analyze` to score high-signal Indian fraud vectors with calibrated probabilities (zero free-form text generation):
    - *CBI / Police Impersonation & Digital Arrest orders*
    - *Customs / FedEx parcel seizure claims*
    - *Urgent Electricity (TNEB) power disconnection threats*
    - *Demands for immediate UPI transfers & OTP disclosures*
  - Strict JSON output: `{ "threat_level": "SAFE" | "SUSPICIOUS" | "HIGH_RISK", "tactic_detected": string, "confidence_score": number }`.

- **🔐 Enterprise Privacy & Telemetry (Drizzle ORM & Supabase RLS)**:
  - End-of-call telemetry logged to Supabase via Drizzle ORM schema (`call_threat_telemetry`).
  - Strictly adheres to Row Level Security (RLS) policies to protect user privacy without storing sensitive raw transcripts.

- **🌐 Dynamic Multilingual UI (`react-i18next`)**:
  - Instant locale switching across **English (`en`)**, **Hindi (`hi`)**, and **Tamil (`ta`)**.
  - UI warning banners and score cards automatically switch language to match the scammer's spoken dialect in real time.

- **📳 Tiered Haptic Warning System (`expo-haptics`)**:
  - **`SUSPICIOUS`**: Triggers a subtle warning pulse (`Haptics.NotificationFeedbackType.Warning`).
  - **`HIGH_RISK` / `LIKELY_FRAUD`**: Triggers an aggressive error pulse (`Haptics.NotificationFeedbackType.Error`) combined with an escalating Android vibration pattern `[0, 400, 200, 400, 200, 600]` to physically break the victim's trance.

- **🎮 Interactive Multi-Scenario Demo Mode (`demo.tsx`)**:
  - Live simulator allowing hackathon judges, government officials, or enterprise reviewers to switch scam scenarios on the fly and watch the UI & haptics react instantly.

---

## 🎭 Demo Scenario Matrix

| Scenario Chip | Primary Language | Scam Vector | Triggered Escalation |
| --- | --- | --- | --- |
| **⚖️ CBI Digital Arrest** | Hindi / Hinglish | Law Enforcement Impersonation, Room Isolation, Urgent UPI | `HIGH_RISK` + Error Vibration |
| **📦 FedEx Customs** | English / Hinglish | NCB / Customs Parcel Seizure, Court Deposit | `HIGH_RISK` + Error Vibration |
| **⚡ TNEB Power Cut** | Tamil / Tanglish | Electricity Cut Threat, Fine via UPI, OTP Ask | `SUSPICIOUS` / `HIGH_RISK` |
| **🏦 Bank OTP Scam** | Hindi / English | Financial Urgency, Credential Extraction | `HIGH_RISK` |
| **✅ Safe Contact** | English | Routine Personal Call | `SAFE` (Baseline) |

---

## 🏗️ Architecture

```mermaid
graph TD
    subgraph Mobile ["Mobile App (React Native / Expo)"]
        UI["Dialer & Live Call Screen"]
        i18n["react-i18next (EN / HI / TA)"]
        Haptics["expo-haptics & Vibration"]
        STTProvider["SarvamTranscriptProvider"]
        SLM["SLM Intent Analyzer (Sliding Window)"]
    end

    subgraph Backend ["Node.js API Server (artifacts/api-server)"]
        WSServer["WebSocket Proxy (/api/stt)"]
        SarvamWS["Sarvam AI Realtime API (saaras:v4)"]
        SarvamAPIs["Sarvam Prism / Mayura / Bulbul v4 Flash / 105B"]
        TelemetryEndpoint["Telemetry API (/api/telemetry)"]
    end

    subgraph Database ["Database (lib/db)"]
        Drizzle["Drizzle ORM Schema"]
        SupabaseRLS["Supabase Row Level Security (RLS)"]
    end

    UI --> i18n
    UI --> Haptics
    STTProvider -->|16kHz Audio Chunks| WSServer
    WSServer -->|Proxy wss://| SarvamWS
    SarvamWS -->|Partial & Final Transcripts| WSServer
    WSServer -->|Transcript Events + language_code| STTProvider
    STTProvider --> SLM
    SLM --> UI
    UI -->|End-of-Call Telemetry| TelemetryEndpoint
    TelemetryEndpoint --> Drizzle
    Drizzle --> SupabaseRLS
```

---

## 🧠 Sarvam AI Products & Endpoints

All API calls are proxied through `artifacts/api-server` so `SARVAM_API_KEY` stays strictly server-side:

| Product / Model | Backend Route | Role in Sanket |
| --- | --- | --- |
| **Saaras v4** (`saaras:v4`) | `WS /api/stt` | Real-time code-mixed speech-to-text & auto language detection (`mode=codemix`) |
| **Sarvam Prism** (`sarvam-prism`) | `POST /api/analyze` | Calibrated `noul`/`choice` scoring of 4 scam vectors (`~330–400ms`, `output_tokens: 0`) |
| **Mayura / Sarvam Translate** (`mayura:v1`, `sarvam-translate:v1`) | `POST /api/translate` | Dynamic warning translation into the caller's detected Indian language |
| **Bulbul v4 Flash** (`bulbul:v4-flash`, configurable via `SARVAM_TTS_MODEL`) | `POST /api/alert-audio` | Synthesizes spoken `HIGH_RISK` alert audio (supports Sarvam's latest TTS model via env var; web playback live) |
| **Sarvam 105B Conversations** (`sarvam-105b-conversations`) | `POST /api/call-summary` | Post-call safety guidance & draft `1930` / `cybercrime.gov.in` complaint summary |

---

## 🚀 Monorepo Structure

```
Sanket/
├── artifacts/
│   ├── api-server/         # Node.js + Express WebSocket & Sarvam REST proxy server
│   └── mobile/             # React Native / Expo Mobile Dialer application
├── lib/
│   ├── db/                 # Drizzle ORM schema targeting Supabase with RLS
│   ├── api-zod/            # Shared Zod validation schemas
│   └── api-client-react/   # React Query hooks for API client
├── scripts/                # Safety engine & fail-safe verification suite
├── .env.example            # Environment variable template
└── package.json            # pnpm workspace configuration
```

---

## 🛠️ Quick Start

### 1. Prerequisites
- Node.js v20+
- pnpm v9+
- Expo Go app on iOS/Android or simulator

### 2. Installation
```bash
# Clone repository
git clone https://github.com/dev-prabhat011/Sanket.git
cd Sanket

# Install workspace dependencies
pnpm install --ignore-scripts
```

### 3. Environment Setup
Copy `.env.example` to `.env` and fill in your keys:
```bash
cp .env.example .env
```
```env
PORT=3000
SARVAM_API_KEY=your_sarvam_api_key_here
DATABASE_URL=postgresql://postgres.xxx:your_password@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
EXPO_PUBLIC_DOMAIN=http://localhost:3000
```

### 4. Running the Development Server
```bash
# Run backend server (Node.js v22+ can also pass --env-file=.env)
pnpm --filter @workspace/api-server dev

# Run mobile app (Expo)
pnpm --filter @workspace/mobile dev
```
*(No login required; `DATABASE_URL` is optional — telemetry skips DB writes cleanly when unset. Open the Demo simulator at `artifacts/mobile/app/call/demo.tsx` to replay scam scenarios.)*

### 5. Running the Safety & Fail-Safe Test Suite
```bash
cd scripts
node ./run_test.cjs
```
Verifies JSON fail-safe holds, multi-vector corroboration, adaptive burst downshifting, and sliding-window continuity (`12/12` passing).

---

## 📜 License

MIT License. Designed to protect citizens against financial coercion and digital arrest scams.
