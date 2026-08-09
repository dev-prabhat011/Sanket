# CallShield

A mobile phone-dialer app with a built-in, on-device fraud call detection layer — Recents, Contacts, and Keypad tabs plus a live in-call screen that streams a transcript, scores fraud risk 0-100 in real time, and raises actionable red-flag alerts.

## Run & Operate

- The mobile app runs via the `artifacts/mobile: expo` workflow (Expo dev server, Expo Go compatible)
- `pnpm --filter @workspace/mobile run typecheck` — typecheck the mobile app
- `pnpm run typecheck` — full typecheck across all packages
- No environment variables or secrets are required

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Mobile: Expo (managed workflow) + Expo Router, React Native
- Persistence: `@react-native-async-storage/async-storage` (on-device only)
- Styling: React Native `StyleSheet` with semantic tokens, Inter typeface

## Where things live

- `artifacts/mobile/lib/detectionEngine.ts` — source of truth for transcript fraud rules, weights, and scoring
- `artifacts/mobile/lib/callerReputation.ts` — source of truth for caller reputation: demo caller records, number normalisation, score reconciliation, classification thresholds, report categories, explanation assembly
- `artifacts/mobile/lib/scenarios.ts` — hardcoded demo transcripts and streaming interval
- `artifacts/mobile/lib/callStorage.ts` — AsyncStorage read/write, seed history, `CallRecord` shape
- `artifacts/mobile/context/CallHistoryContext.tsx` — shared call-log state
- `artifacts/mobile/context/ReportsContext.tsx` — reports the user filed this session (in-memory only)
- `artifacts/mobile/components/RiskScoreCard.tsx` — the only place a risk score is rendered
- `artifacts/mobile/components/ReportSheet.tsx` — "Report this number" bottom sheet
- `artifacts/mobile/app/(tabs)/` — Recents, Contacts, Keypad
- `artifacts/mobile/app/call/live.tsx` — full-screen in-call experience
- `artifacts/mobile/app/call/[id].tsx` — caller report (identity, risk, evidence, community, explanation, actions, metadata, transcript)
- `artifacts/mobile/constants/colors.ts` — dark theme tokens

## Architecture decisions

- **No backend by design.** Call history never leaves the device; this is the core privacy pitch, not a shortcut. The shared api-server and database are unused by the mobile app.
- **The detection engine is stateless per line but call-aware.** `detectRedFlags(line, priorLines)` takes earlier lines so the "impersonation" rule can fire on the line that makes the actual money/info request, matching how scammers split the claim from the ask across sentences.
- **Keyword matching uses explicit non-alphanumeric boundaries**, not naive `includes()`. Otherwise short keywords like "pin" match inside words such as "shipping".
- **Classic `Tabs` on every platform** rather than iOS 26 NativeTabs — liquid glass cannot be tinted, and the dark dialer identity has to hold across the tab bar.
- **Risk has two independent layers.** `detectionEngine.ts` scores what is *said*; `callerReputation.ts` scores *who is calling*, keyed by phone number. Both are offline and deterministic — the same number always yields the same score, evidence and explanation.
- **One reconciliation rule, one place.** `assessCall()` in `callerReputation.ts` decides everything the user sees: displayed score = max(reputation score, transcript score), evidence = union of reputation signals and transcript flags, classification derived from the displayed score. Taking the maximum keeps a known-bad number pinned to its reputation score during and after a live call, and leaves transcript-only calls behaving exactly as before.
- **The "AI-assisted explanation" is assembled, not generated.** `buildExplanation()` composes sentences strictly from fields on the assessment, so the copy can never assert a fact the structured evidence does not contain. No model, no network.
- **An unrecognised number never gets an invented score.** With no reputation match and no screening, the caller report renders "Risk analysis unavailable" / "Unable to verify caller" rather than guessing.
- **Reports are session-only.** There is no backend and no account, so a report lives in `ReportsContext` and resets on a cold start instead of pretending it synced anywhere.
- **Transcript streaming is scripted.** iOS and Android do not allow third-party apps to tap live call audio (that needs a native `CallScreeningService` on Android), so lines are emitted on a timer.

## Product

- **Recents** — persisted call log, newest first, seeded with realistic history on first launch. Fraud-flagged calls carry a red shield badge.
- **Contacts** — six mock contacts; the call button runs the clean "Normal Call" script to demonstrate no false positives.
- **Keypad** — full dialer pad plus a scenario picker that places a screened call.
- **Live call** — timer, streaming transcript, animated risk meter, and slide-in flag banners with concrete advice.
- **Caller report** (call detail) — reads top-down as identity → risk level and score → why it's risky → evidence cards → community intelligence → CallShield explanation → Decline / Report / Call Anyway, with call metadata and the full transcript below. Calling is never blocked.
- **Demo callers** — Rahul Sharma (SAFE, 8), Unknown Business (SUSPICIOUS, 54) and QuickLoan Services (LIKELY FRAUD, 91) are seeded into Recents on first launch.

## Gotchas

- Two different thresholds exist and they are not the same thing: `FRAUD_THRESHOLD` (50) drives the stored `flagged` boolean and the red badge in Recents, while `SUSPICIOUS_THRESHOLD` (25) / `LIKELY_FRAUD_THRESHOLD` (65) drive the SAFE / SUSPICIOUS / LIKELY FRAUD label. Changing rule weights can silently move a demo scenario across either line — re-check all scenarios after editing `detectionEngine.ts` or a reputation score.
- Changing the seed set means bumping **both** `CALLS_KEY` and `SEED_KEY` in `callStorage.ts`. A device that seeded an older history would otherwise never see the new callers.
- The reset button in the Recents header wipes AsyncStorage and re-seeds the demo history; useful between demo runs.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
