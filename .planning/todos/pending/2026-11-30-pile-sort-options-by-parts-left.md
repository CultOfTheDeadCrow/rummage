---
created: 2026-11-30T17:40:34.557Z
title: Pile sort options (by parts left)
area: ui
severity: minor
files:
  - app/src/sorting/piles.ts:17
  - app/src/components/PileRail.tsx
---

## Problem

The pile rail orders open piles by catalog family order (orderOf, then familyId), with finished piles last (piles.ts:17-27). The user wants to sort piles by parts ("stones") left to find, and possibly by other sensible orders.

## Solution

TBD. Candidate orders: pieces left (descending: biggest piles first, matching the existing "start pile" rule at piles.ts:33), pieces left ascending (finish nearly-done piles), progress %, alphabetical by family name, and the current catalog order. Keep comparisons plain (no localeCompare) so every device orders alike. Remember the choice per set. Consider whether the footer's "Next pile" should follow the chosen order.
