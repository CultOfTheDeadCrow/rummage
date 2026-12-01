---
status: diagnosed
trigger: "installed-pwa-top-blur — UAT 05 test 3: installed PWA 'still slightly blurred on the very top'"
created: 2026-12-01T17:11:22Z
updated: 2026-12-01T17:40:00Z
---

## Current Focus

bug_class: Bohrbug (deterministic: every launch of the Home Screen web app on the affected OS, visible at rest)
hypothesis: CONFIRMED (find_root_cause_only). iOS 27.x draws a system top band (darken + progressive blur) over the
  Home Screen web app that reaches about 35 CSS px BELOW env(safe-area-inset-top). Rummage puts its first foreground row
  only space.l = 12 px below the inset (Math.max(60|54, insets.top + 12)), so on the iPhone 14 (inset 47) the screen
  titles and top controls start at y = 59-60 and sit inside the band.
test: done (code audit + upstream WebKit bug 301994 + pixel measurement of the bug's iOS 27.2.1 device screenshots)
expecting: n/a
next_action: return ROOT CAUSE FOUND to caller; fix belongs to plan-phase --gaps (G-05-3)

reasoning_checkpoint:
  hypothesis: "The softening at the very top is the iOS 27 Home Screen web-app status-bar band, which extends ~35 px below env(safe-area-inset-top); Rummage's top padding (insets.top + 12) places titles and Back/Cancel/search inside that band."
  confirming_evidence:
    - "No app-side blur exists: no backdrop-filter/BlurView/expo-blur in src or package.json; the only backdropFilter in dist is the inline-style-prefixer table; root Stack and Tabs use headerShown: false."
    - "Every screen's top padding is Math.max(60|54, insets.top + space.l) with space.l = 12 (index.tsx:64, shopping.tsx:16, settings.tsx:82, add.tsx:247, set/[setNum].tsx:420, SortingHeader.tsx:81)."
    - "WebKit bug 301994 (REOPENED, rdar://184081721), comment of 2026-11-28: iPhone 13 Pro on iOS 27.2.1, viewport-fit=cover + black-translucent, no filters or fixed elements: 'a dark blur extending below the system status bar into the page ... visible before I scroll ... softens the upper strokes of the title'; 47 px inset, softening seen 67 px from the top; same page sharp in Safari."
    - "User's test iPhone is an iPhone 14 on iOS 27.2.1 (02-CONTEXT D-08) with the same 47 pt top inset as the 13 Pro in the report."
    - "Pixel measurement of the bug's screenshots (decoder checked against the README reference pixels): the installed page is darkened from the inset down to ~81-84 CSS px, settling to baseline only past ~84 px (inset + ~35)."
    - "Phase 4 already saw the same thing on the same phone (04-05-SUMMARY: add-set field 'inside iOS's status-bar blur band', not overlapping the clock); no plan since changed the top padding, hence 'still'."
  falsification_test: "On the iPhone 14 installed app, a heading placed at insets.top + 48 is still softened (band deeper than measured), OR the user's blur is on the iPad on iPadOS 26.2 only (the iOS 27 band would not explain it), OR the iPhone is not on iOS 27.x."
  fix_rationale: "Moving foreground content below the band's lower edge (or removing the band) removes the softening; the band itself is a system effect the page cannot style."
  blind_spots: "No direct device measurement on the user's iPhone 14 (band depth inferred from an iPhone 13 Pro on the same OS); which device the user saw it on (iPhone vs iPad) is not recorded; behaviour of non-translucent status-bar styles on iOS 27.2.1 is unverified; Apple may change the band in a later 27.x."
  candidate_causes:
    - "environment: iOS 27.x Home Screen web-app status-bar band (darken + blur) extends ~35 px below env(safe-area-inset-top) (WebKit 301994, reopened for iOS 27)"
    - "code: top padding insets.top + 12 (space.l) leaves foreground content inside that band; UI-SPEC/HEADER_TOP assumed the band ends at the inset"
    - "config: apple-mobile-web-app-status-bar-style black-translucent + viewport-fit=cover draws content under the status bar, so the system band overlays web content"
    - "code (eliminated): app-side backdrop-filter / BlurView / transparent blurred header"
  and_gate: "yes: needs (env) the system band reaching below the inset AND (code) foreground content placed within ~35 px of the inset. Either alone gives no visible blur: Safari tabs are sharp; content placed lower is sharp (lower 'Home' in the repro)."

## Symptoms

expected: When the app is installed to the iOS Home Screen ("Open as Web App" on) and opened from the icon: readable status-bar text on dark, nothing under the notch / Dynamic Island, tab bar clears the home indicator.
actual: User reported (verbatim): "still slightly blurred on the very top". Everything else in the test (icon, safe areas, no install tip) was not flagged.
errors: None reported
reproduction: Test 3 in UAT (iPhone and iPad, Safari -> Share -> Add to Home Screen, open the icon) against staging https://rummage-staging.infinite-sidequests.dev (build 2e502da)
started: Discovered during UAT of Phase 5 (PWA and Offline); "still" implies seen before

## Eliminated

- hypothesis: The app itself renders a blur at the top (CSS backdrop-filter, expo-blur BlurView, transparent/blurred navigation header)
  evidence: grep of app/src and app/public finds no blur/backdrop; package.json has no expo-blur; the only "backdropFilter" in app/dist is the inline-style-prefixer property table; app/src/app/_layout.tsx and (tabs)/_layout.tsx set headerShown false
  timestamp: 2026-12-01T17:20:00Z

- hypothesis: insets.top reads 0 on web so content is drawn under the status bar / clock
  evidence: react-native-safe-area-context 5.11.1 web provider reads env(safe-area-inset-top); UAT test 3 found nothing under the notch; even a 0 inset gives 54/60 px > 47 px; the 04-UI-REVIEW arithmetic already showed the clock is cleared. The problem is the band BELOW the inset, not the inset itself
  timestamp: 2026-12-01T17:25:00Z

- hypothesis: The blur is only iOS's normal edge effect on content scrolled under the status bar (Sets ScrollView)
  evidence: Phase 4 saw it on the static Add screen; the WebKit 301994 report shows it at rest before any scroll, on a page with nothing scrolled under the bar
  timestamp: 2026-12-01T17:30:00Z

## Evidence

- timestamp: 2026-12-01T17:12:00Z
  checked: app/public/index.html, app/dist/index.html, app/public/manifest.webmanifest, app/app.json
  found: viewport-fit=cover (line 5), apple-mobile-web-app-capable yes, apple-mobile-web-app-status-bar-style black-translucent (line 8), theme-color #111214 (line 10; Expo injects a duplicate same-value theme-color in dist), html/body background #111214, body overflow hidden; manifest display standalone, theme/background #111214
  implication: content is drawn edge to edge under a transparent status bar; nothing in the page asks for a blur

- timestamp: 2026-12-01T17:15:00Z
  checked: grep for blur|backdrop|headerTransparent|BlurView in app/src, app/public, package.json and the built bundle in app/dist
  found: none in source; the only bundle hit is the inline-style-prefixer table entry backdropFilter:u; root Stack and Tabs headerShown false
  implication: the blur is not produced by app code

- timestamp: 2026-12-01T17:16:00Z
  checked: top padding of every full-screen view
  found: (tabs)/index.tsx:64, (tabs)/shopping.tsx:16, (tabs)/settings.tsx:82 use Math.max(space.screenTop=60, insets.top + space.l=12); add.tsx:247, set/[setNum].tsx:420, components/SortingHeader.tsx:81 use Math.max(HEADER_TOP=54, insets.top + 12) (HEADER_TOP in components/BackButton.tsx:11, tokens in theme/tokens.ts:69-80)
  implication: on an iPhone 14 (inset 47) the first row starts at y=59-60; the 30/36 screenTitle glyph tops sit around y=66-68; Back/Cancel/search field start at 59. Everything at the top is only 12-13 px below the inset

- timestamp: 2026-12-01T17:18:00Z
  checked: .planning history for earlier reports
  found: 04-05-SUMMARY "Issues and follow-ups": installed iPhone app, add-set text field and label "inside iOS's status-bar blur band (not overlapping the clock, but blurred)", left open; 04-UI-REVIEW Pillar 2 analysed it assuming the band ends at the 47 pt inset ("54 pt should clear the band") and asked for an on-device measurement first; 04-VERIFICATION lists it as a known open cosmetic defect; no Phase 5 plan touched top padding
  implication: "still" = the Phase 4 defect, never fixed; the earlier analysis rested on the wrong assumption that the band stops at the inset

- timestamp: 2026-12-01T17:22:00Z
  checked: test devices (02-CONTEXT D-08, 02-DISCUSSION-LOG)
  found: iPhone 14 on iOS 27.2.1; iPad (A16) on iPadOS 26.2
  implication: the phone is on exactly the OS of the upstream report below

- timestamp: 2026-12-01T17:28:00Z
  checked: WebKit bug 301994 "REGRESSION (iOS 26.1): Status bar remains visible in fullscreen mode in Home Screen Web apps" (XML export)
  found: fixed in 26.2, reopened 2026-08-04 for iOS 27 (rdar://184081721), still REOPENED on 2026-11-28. Comments on iOS 27.2: "A translucent, frosted system bar overlays the upper part of the application"; "A blurry bar on full screen PWA launched from the Home Screen"; Reduce Transparency removes the frosting but the system bar then cuts off part of the upper UI. 2026-11-28 (iPhone 13 Pro, iOS 27.2.1, viewport-fit=cover + black-translucent, no filters, no fixed elements): "a dark blur extending below the system status bar into the page ... visible before I scroll ... softens ... the upper strokes of the title"; inset 47 px; softening at 67 px from the top; same page sharp in Safari
  implication: the symptom is a known iOS 27 system behaviour of Home Screen web apps, matching device, OS, inset and wording ("upper strokes of the title" ~ "slightly blurred on the very top")

- timestamp: 2026-12-01T17:35:00Z
  checked: the bug's attachment 482606 screenshots (iOS 27.2.1, 3x), decoded with a stdlib PNG reader (reference pixels (73,201) and (73,978) match the README values exactly) and compared on a text-free column (x=600) between the Safari and Home Screen captures
  found: the Home Screen capture is darkened from the inset (47 CSS px) down to ~81-84 CSS px; the difference falls to the constant baseline only past ~84 px; at y=60 the difference is ~5x baseline, at y=66-72 still 3-4x
  implication: the band reaches about inset + 35 CSS px; Rummage's titles and top controls (inset + 12 = 59-60, glyph tops ~66-68) are well inside it

## Resolution

root_cause: "iOS 27.x (user's iPhone 14 on 27.2.1) draws a system status-bar band over Home Screen web apps launched with viewport-fit=cover + black-translucent that darkens and progressively blurs page content down to about 35 CSS px below env(safe-area-inset-top) (WebKit bug 301994, reopened for iOS 27, rdar://184081721); Rummage places its first foreground row only space.l = 12 px below the inset (Math.max(60|54, insets.top + 12) on every screen), so the screen titles and the Back/Cancel/search controls at y = 59-60 on the iPhone 14 sit inside the band and their top strokes are softened. The Phase 4 analysis assumed the band ends at the inset, so the defect was carried forward unfixed."
fix:
verification:
files_changed: []
