---
status: testing
phase: 02-app-skeleton-and-storage-spike
source: [02-VERIFICATION.md]
started: 2026-11-29T09:09:36Z
updated: 2026-11-29T09:09:36Z
---

## Current Test

number: 1
name: Final Dexie build on the installed iPhone 14 (add, close/reopen, benchmark)
expected: |
  31388-1 is still on the Sets tab after reopening. The scorecard shows PASS for tap (p95 under 16 ms) and load (under 300 ms) on 31388-1 and SYNTH1500-1 for the adopted build.
awaiting: user response

## Tests

### 1. Final Dexie build on the installed iPhone 14 (add, close/reopen, benchmark)
expected: Deploy current main to the spike host ("Spike deploy" action). On the installed iPhone 14 app: add 31388-1 through Add set, swipe the app away, reopen it, then run the Dexie benchmark (Settings > Storage spike). 31388-1 is still on the Sets tab after reopening; the scorecard shows PASS for tap (p95 under 16 ms) and load (under 300 ms) on 31388-1 and SYNTH1500-1.
result: [pending]

## Summary

total: 1
passed: 0
issues: 0
pending: 1
skipped: 0
blocked: 0

## Gaps
