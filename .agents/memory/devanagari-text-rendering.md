---
name: Devanagari text rendering in the Sanket mobile app
description: Why Hindi strings must not carry the app's Inter fontFamily, and the two Expo Go font traps that produced this rule.
---

# Hindi strings must not carry an Inter fontFamily

The app's typography is built on Inter faces, and Inter carries no Devanagari
glyphs. Any Hindi string rendered with `fontFamily: 'Inter_*'` shows as empty
tofu boxes on Android. The fix is to drop `fontFamily` entirely so the platform
substitutes its own Devanagari face, and to carry the intended weight over to
`fontWeight` so hierarchy survives the substitution.

**Why:** this fails silently and only on device — the text is present, the
layout is correct, the typecheck is clean, and nothing is logged. It is
invisible in review and only shows up when someone actually looks at the screen
in Expo Go.

**How to apply:** never assume a string's script from where it is displayed.
Any surface that can receive user- or transcript-supplied text should route it
through the script-detecting text wrapper rather than a plain `Text`, because
the same component renders English on one call and Hindi on the next. Also give
Devanagari noticeably more line height than Latin at the same point size; it
clips otherwise.

# Expo Go on Android cannot fetch icon fonts over the dev server

Icon packs that download a TTF at runtime fail in Expo Go on Android here: the
client requests the font over `http://` while the Replit proxy only serves
`https://`. The symptom is a launch crash or missing glyphs, not a network
error. Prefer icon libraries that ship as vector components with no font
download.

**Why:** it looks like a bundling or package-resolution problem and sends you
into Metro config, which is the wrong place to look.

# The web preview is not a check for this app

The mobile artifact renders blank in the workspace web preview, including at
`/`. That is pre-existing and is not evidence that a change broke something.
To verify a change actually compiles for the real target, request the Android
bundle from the Metro dev server and assert HTTP 200 — a resolution or syntax
error returns a JSON error body with a non-200 status.
