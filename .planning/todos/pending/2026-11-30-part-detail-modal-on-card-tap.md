---
created: 2026-11-30T17:40:34.557Z
title: Part detail modal on card tap
area: ui
severity: minor
files:
  - app/src/components/PartTile.tsx
  - app/src/components/PartImage.tsx
  - app/src/components/SortingGrid.tsx
---

## Problem

On the sorting screen, part tiles are small, so it's hard to identify a part from its picture. The user wants tapping a part card to open a modal with the part shown much bigger: a large picture plus all its details (name, part number, colour name in text, found/required, category). Taps on the stepper must still count and must not open the modal (Core Value: tapping must stay instant).

## Solution

TBD. Ideas: make the tile body (not the stepper) a pressable that opens a sheet or modal. Reuse PartImage at a larger size (check the offline image cache serves a resolution that looks good when large). Consider including the stepper in the modal so counting can continue there. Accessibility: the modal needs a label and focus handling, and the colour name must be shown as text, never as colour alone.
