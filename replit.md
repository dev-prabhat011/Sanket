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

- `artifacts/mobile/lib/detectionEngine.ts` — source of truth for fraud rules, weights, and risk scoring
- `artifacts/mobile/lib/scenarios.ts` — hardcoded demo transcripts and streaming interval
- `artifacts/mobile/lib/callStorage.ts` — AsyncStorage read/write, seed history, `CallRecord` shape
- `artifacts/mobile/context/CallHistoryContext.tsx` — shared call-log state
- `artifacts/mobile/app/(tabs)/` — Recents, Contacts, Keypad
- `artifacts/mobile/app/call/live.tsx` — full-screen in-call experience
- `artifacts/mobile/app/call/[id].tsx` — call detail (verdict, flags, transcript)
- `artifacts/mobile/constants/colors.ts` — dark theme tokens

## Architecture decisions

- **No backend by design.** Call history never leaves the device; this is the core privacy pitch, not a shortcut. The shared api-server and database are unused by the mobile app.
- **The detection engine is stateless per line but call-aware.** `detectRedFlags(line, priorLines)` takes earlier lines so the "impersonation" rule can fire on the line that makes the actual money/info request, matching how scammers split the claim from the ask across sentences.
- **Keyword matching uses explicit non-alphanumeric boundaries**, not naive `includes()`. Otherwise short keywords like "pin" match inside words such as "shipping".
- **Classic `Tabs` on every platform** rather than iOS 26 NativeTabs — liquid glass cannot be tinted, and the dark dialer identity has to hold across the tab bar.
- **Transcript streaming is scripted.** iOS and Android do not allow third-party apps to tap live call audio (that needs a native `CallScreeningService` on Android), so lines are emitted on a timer.

## Product

- **Recents** — persisted call log, newest first, seeded with realistic history on first launch. Fraud-flagged calls carry a red shield badge.
- **Contacts** — six mock contacts; the call button runs the clean "Normal Call" script to demonstrate no false positives.
- **Keypad** — full dialer pad plus a scenario picker that places a screened call.
- **Live call** — timer, streaming transcript, animated risk meter, and slide-in flag banners with concrete advice.
- **Call detail** — verdict headline, flags raised, and the full transcript with triggering lines highlighted.

## Gotchas

- A call is marked as fraud at risk score >= 50 (`FRAUD_THRESHOLD`). Changing rule weights can silently push a demo scenario below the threshold — re-check all four scenarios after editing `detectionEngine.ts`.
- The reset button in the Recents header wipes AsyncStorage and re-seeds the demo history; useful between demo runs.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
