<!-- GSD:project-start source:PROJECT.md -->

## Project

**Rummage**

An installable web app (PWA, iPhone and iPad first) for rebuilding a brick set from loose parts.
You add a set by its number, sort your bricks into colour piles, then go through one pile at a time,
counting what you find. Whatever is still missing becomes a shopping list. It works fully offline and
is built for me and my family.

**Core Value:** **Pile-by-pile sorting that is fast and never loses a count.** Tapping through the largest pile of a
1,500-part set must feel instant on a mid-range iPhone, and found counts must survive app closes,
reboots, iOS storage wipes and switching between iPhone and iPad.

### Constraints

- **Platform**: PWA first via Expo web export; code stays native-compatible (platform code behind `*.web.ts` / `*.native.ts` interfaces) — native builds come later
- **No App Store**: no paid Apple Developer account
- **Performance**: under 16 ms per tap write, under 300 ms to load a 1,500-part set, smooth scrolling of the largest pile in Safari on a mid-range iPhone
- **Offline**: every added set must work fully offline, images included
- **Accessibility**: never show status by colour alone; colour names always shown in text; accessible labels on steppers and progress rings — users sorting by colour may be colourblind
- **Theme**: dark mode first, light mode supported
- **Trademark**: no "LEGO" in the app name, icon, manifest or branding
- **Data licence**: Rebrickable attribution in About; check whether image proxying or hotlinking is allowed
- **Security**: the sync endpoint is unauthenticated, so strict input validation, body and size limits, rate limiting, the key only in the `Authorization` header and never logged, and only the key hash stored
- **Dependencies**: keep them few; ask before adding large ones or anything that blocks native builds
- **Code quality**: ESLint + Prettier (app), clippy + rustfmt (server); CI runs lint and tests for everything

<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->

## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
