---
name: Sanket risk rendering
description: Rule for how caller risk is computed and displayed across Sanket screens, and why scripted transcripts must stay under a caller's reputation score.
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

If a scripted caller is specified to climb through score thresholds during the
call, give them a number with no reputation entry at all. A known caller is
pinned to `max(reputation, transcript)` from the first second, so the climb
cannot happen and the verdict is spoiled before anyone speaks.

# One weight table, shared by every detection engine

Red-flag category weights live in exactly one exported record keyed by the
category union, and every detection engine resolves its weights from it. No
engine and no rule definition carries an inline weight literal.

**Why:** a second engine (a different language, a different matching strategy)
that keeps its own weights makes a persisted flag list score differently
depending on which code path re-scores it — the live call shows one number and
any later recomputation from the stored flags shows another. Typing the table as
`Record<Category, number>` also turns "added a category but forgot its weight"
from a silent zero into a compile error.

**How to apply:** when adding a category, add it to the union and the weight
table together. When adding an engine, import the shared table rather than
declaring weights beside the new rules, and confirm that re-scoring the engine's
own persisted flags through the shared scoring function reproduces the score the
live screen displayed.
