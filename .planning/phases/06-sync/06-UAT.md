---
status: testing
phase: 06-sync
source: [06-VERIFICATION.md]
started: 2026-12-17T11:18:42Z
updated: 2026-12-17T11:18:42Z
---

## Current Test

number: 1
name: Deploy the CR-01 fix to staging and production, then add a set that exists in the sync document and enter the existing key on a device
expected: |
  The set keeps the saved counts and the server document is unchanged; staging and production currently serve fe0c96f, which still has CR-01
awaiting: user response

## Tests

### 1. Deploy the CR-01 fix to staging and production, then add a set that exists in the sync document and enter the existing key on a device
expected: The set keeps the saved counts and the server document is unchanged; staging and production currently serve fe0c96f, which still has CR-01
result: [pending]

### 2. Run the backup restore drill from docs/operations.md against the R2 backup
expected: A restored progress-YYYY-MM-DD.sqlite opens and the service starts with its data; operations.md says the drill is still to do
result: [pending]

### 3. Optional: step-by-step device pass of 06-15 steps a-f (fresh-install restore, counts both ways, QR, offline, UI backstops)
expected: Each behaves as specified; the user reported 'works well on both devices' as a whole
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
