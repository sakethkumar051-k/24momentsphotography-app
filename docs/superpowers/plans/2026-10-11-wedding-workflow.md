# Wedding Workflow Implementation Plan

> **For agentic workers:** Use Superpowers debugging, test-driven development and verification. User explicitly requests autonomous reversible decisions and implementation without routine approval stops.

**Goal:** Make wedding-to-team handoffs understandable and reliable across existing admin and mobile applications.
**Architecture:** Retain current stack and database; use existing authenticated Next.js API for mobile/admin writes and admin reads. Preserve Firestore realtime crew reads with backend-enforced ownership.
**Tech Stack:** Next.js 14, React, Expo 54 / React Native 0.81, Firebase Auth/Firestore, Node test runner, Playwright.
**Spec:** ../specs/2026-10-11-wedding-workflow-design.md

## Global Constraints
- Original gold #C9A84C and black #0A0A0B; preserve business features and records.
- No production deployments, customer messages, purchases or destructive data operations.
- Keep unrelated files untouched; use isolated attached worktree and local configuration.

## Review Focus
- Duplicate create/status submissions must not repeat records or completion timestamps.
- Disabled/demoted accounts and unrelated team members cannot retain writes through stale claims.
- Failed loads must not resemble no assignments, no payments or success.
- Long labels, narrow screens and keyboard-open forms must preserve reachable actions.
- Assignment changes must preserve roster access while removing obsolete work-only access.

## Tasks and evidence checklist
- [x] Inspect architecture, prior audit and actual sources; baseline types/tests and read-only browser journey.
- [x] Backend: transactional upsert/status, session assignment GET/DELETE, meaningful regression tests.
- [x] Admin: reliable assignment panel, accessible dialog, contextual wedding next actions and payment overview.
- [x] Mobile: named project assignment flow, actionable My Work, load/retry states, bounded keyboard-aware forms.
- [x] Authorization: current role/deactivation consistency and Firestore emulator ownership tests.
- [x] Verify integration: unit suite, types, production admin build, Android JS export, desktop/mobile-width browser checks, real emulator rules.
- [x] Handoff: feature/role inventory, issue checklist, run commands, actual verification and external limitations.

Native Android screen inspection remains open because this machine has no Android SDK or connected device. The issue checklist records the remaining mobile and legacy access work.

Each business-logic repair gets a failing regression before implementation, then focused and full suite verification. Visual changes get browser inspection, not implementation-mirroring tests. Final review checks all changed files against the inventory. Local commits only; production changes require separate authorization.
