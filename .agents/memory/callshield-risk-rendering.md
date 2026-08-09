---
name: CallShield risk rendering
description: Rule for how caller risk is computed and displayed across CallShield screens, and why scripted transcripts must stay under a caller's reputation score.
---

# One assessment, one set of score components

Any screen that shows how risky a caller is must take its score, classification
and evidence from the shared caller-assessment function, and render them with
the shared score components (full-size card, or its inline badge sibling). No
screen recomputes `max(reputation, transcript)`, re-derives thresholds, or
invents its own badge.

**Why:** the score is the product's whole claim. When the call list, the live
call and the caller report each did their own arithmetic, the same caller could
read 91 in one place and 100 in another during a single demo, which destroys
trust in the verdict faster than any visual polish can rebuild it.

**How to apply:** when adding a surface that mentions risk, call the shared
assessment with the call's number/name/screening state and pass the result
straight through. If you need new copy (a one-line reason, a status pill),
derive it from fields the assessment already carries rather than writing claims
the evidence does not contain.

# Scripted transcripts must not out-score a caller's reputation

A caller with a reputation entry displays `max(reputation score, transcript
score)`. A scripted conversation whose keyword weights sum above that caller's
reputation score silently raises the number shown on screen.

**Why:** the scripted fraud caller is specified to land on an exact score, and
adding one more red-flag line to their script is enough to push it past that
without any visible warning.

**How to apply:** after editing a script for a caller that has reputation data,
add up the unique red-flag category weights it triggers and keep the total below
that caller's reputation score.
