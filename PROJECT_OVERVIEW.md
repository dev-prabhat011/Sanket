# CallShield — Project Overview

## What We're Building

**CallShield** is a fraud-call-detection dialer app for Android, built with **Expo / React Native** inside a **pnpm monorepo**.

Core concept: when the user receives or places a call, the app analyses the caller ID in real time and surfaces a risk rating (Safe / Suspicious / Likely Fraud) with supporting metadata (carrier, location, known-scam flags). The UI is a native-feeling dialer with:

- **Recents tab** — call log with per-call risk badges
- **Contacts tab** — address book with inline risk scores
- **Keypad tab** — numeric dialer with live shield indicator
- **Live call screen** — real-time fraud analysis overlay during a call
- **Call detail screen** — full risk breakdown per call record

---

## Problem Statement

The app runs on **Expo Go** on a physical Android device via Replit's cloud environment. Two compounding issues prevented the app from launching at all:

### Problem 1 — Font download fails in Expo Go on Android (HTTPS mismatch)
`@expo/vector-icons` (specifically the **Feather** icon set) ships a `.ttf` font file that Expo downloads at runtime. On Expo Go for Android, asset requests are made over `http://`, but Replit's reverse proxy **only accepts `https://`**. This mismatch causes an immediate crash before the app renders anything.

### Problem 2 — `lucide-react-native` not resolved by Metro (pnpm symlink issue)
After replacing Feather with `lucide-react-native` (SVG-based, no font download), Metro's bundler couldn't find the package. In a pnpm workspace, packages in a sub-package's `node_modules` are **symlinks** into the global pnpm store (`node_modules/.pnpm/…`). Metro's default config does not follow symlinks, so it reported `UnableToResolveError` even though the package was physically installed.

---

## Solution Applied

### Fix 1 — Replace `@expo/vector-icons` with `lucide-react-native`

`lucide-react-native` renders icons as **inline SVG paths** via `react-native-svg`. No font file is ever downloaded, so the HTTP/HTTPS mismatch is irrelevant.

All Feather icon usage was replaced across **9 files**:

| File | Feather icons replaced with |
|---|---|
| `app/_layout.tsx` | (font load removed entirely) |
| `app/(tabs)/_layout.tsx` | `Clock`, `Users`, `Grid3X3` |
| `app/(tabs)/index.tsx` | `PhoneOff`, `RotateCcw` |
| `app/(tabs)/contacts.tsx` | `Phone` |
| `app/(tabs)/keypad.tsx` | `Delete`, `Shield`, `PhoneCall` |
| `app/call/live.tsx` | `Mic`, `MicOff`, `PhoneOff`, `Volume1`, `Volume2` |
| `app/call/[id].tsx` | `AlertCircle`, `AlertOctagon`, `AlertTriangle`, `ArrowDownLeft`, `ArrowUpRight`, `CheckCircle`, `ChevronLeft`, `Clock`, `Watch` |
| `components/ErrorFallback.tsx` | `AlertCircle`, `X` |
| `components/FlagBanner.tsx` | `AlertTriangle`, `X` |
| `components/CallRow.tsx` | `ArrowDownLeft`, `ArrowUpRight`, `ChevronRight`, `ShieldOff` |

### Fix 2 — Update `metro.config.js` to resolve pnpm symlinks

`artifacts/mobile/metro.config.js` was updated to:

```js
config.watchFolders = [workspaceRoot];          // watch the pnpm store root
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),  // include workspace root
];
config.resolver.unstable_enableSymlinks = true; // follow pnpm symlinks
```

This lets Metro traverse pnpm symlinks and find packages installed anywhere in the monorepo.

---

## Architecture

```mermaid
graph TD
    subgraph Monorepo ["pnpm Monorepo (workspace root)"]
        ROOT[package.json + pnpm-workspace.yaml]
        STORE[node_modules/.pnpm/ — global package store]
    end

    subgraph Mobile ["artifacts/mobile — Expo App"]
        METRO[Metro Bundler]
        APP[Expo Go on Android device]
        SCREENS["Screens: Recents · Contacts · Keypad · LiveCall · CallDetail"]
        ICONS[lucide-react-native — SVG icons, no font download]
        SVG[react-native-svg]
    end

    subgraph API ["artifacts/api-server — Backend"]
        SERVER[Fastify API Server]
        RISK[Risk analysis endpoints]
    end

    STORE -->|symlink| ICONS
    METRO -->|unstable_enableSymlinks| STORE
    ICONS --> SVG
    METRO --> APP
    APP --> SCREENS
    SCREENS -->|HTTP calls| SERVER
    SERVER --> RISK
```

---

## What's Next

| Priority | Item | Notes |
|---|---|---|
| 🔴 High | **Verify app launches on device** | Scan the new QR code in Expo Go after the Metro restart; confirm the Recents tab renders without crash |
| 🔴 High | **Wire up real API calls** | Screens currently use mock data; connect to `artifacts/api-server` endpoints for call history and risk scores |
| 🟡 Medium | **Implement risk-analysis backend** | The API server shell exists; build the actual fraud-detection logic (carrier lookup, known-scam number DB, ML score) |
| 🟡 Medium | **Phone call integration** | Hook into Android's `CallLog` and `TelecomManager` via an Expo Dev Client build (not available in Expo Go) — requires ejecting to a development build |
| 🟡 Medium | **Push notifications for incoming calls** | Real-time fraud alerts need a background service + push; not possible in Expo Go, needs dev build |
| 🟢 Low | **Auth / user accounts** | Persist call history and preferences per user |
| 🟢 Low | **Contacts sync** | Pull from the device address book and pre-score known contacts |
| 🟢 Low | **Reporting flow** | Let users flag a number as fraud to feed back into the risk model |

> **Key constraint:** Features that intercept actual phone calls (live analysis, incoming-call alerts) require an **Expo Development Build** (not Expo Go). The current Expo Go setup is sufficient for building and testing the UI layer, but native telephony plugins need a custom dev client.
