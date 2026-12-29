# home-app

Home management app for 2 people: expenses, inventory, home projects, smart home.
Product rules: `PRODUCT.md` (source of truth, read it first). Plan and stages: `PLAN.md`.
Ship small, working slices. Value first.

@AGENTS.md

## Stack
- Next.js 16 (App Router, TypeScript), `src/`. Request guard is `src/proxy.ts` (not middleware).
- Auth: Auth.js v5, Google login, allowlist in `ALLOWED_EMAILS` (`src/lib/allowlist.ts`).
- DB: Firestore via `getDb().repo<T>(collection)` (`src/lib/db`). Tests use `DATA_BACKEND=memory`.
  Jobs: Cloud Scheduler -> Cloud Run jobs.
- e2e sign-in: `signIn(page)` from `e2e/helpers.ts` (test-only provider, see `src/lib/e2e-login.ts`).
- Infra: Terraform in `infra/` (GCP project `home-management-516617`, region `me-west1`).
- Runs on Cloud Run, scale to zero. Monthly budget ₪75 (~$20) with billing kill switch.

## Commands
- `npm run lint` / `npm run typecheck` / `npm test` (unit + coverage) / `npm run test:e2e`
- `npm run test:emulator`: Firestore backend tests (needs Java 21)
- `npm run build` before e2e (e2e runs the production server).

## Rules
- `PRODUCT.md` wins. Never build or propose against it. When Edo decides something about
  the product (chat, issue, PR, decision deck), update `PRODUCT.md` (and any agent file in
  `.claude/agents/` that disagrees) in the same change. Only bugs are built without his OK;
  everything else waits for the daily decision deck (see `PRODUCT.md`).
- Every change has tests. Logic goes in `src/lib/` with 100% coverage (enforced).
  Pages and flows are covered by Playwright tests in `e2e/` (mobile viewport).
  An e2e spec owns its data: all specs share one in-memory store, so create data with a
  unique name (`uid()` in `e2e/helpers.ts`) and assert only on your own rows, never on exact
  counts of shared or seeded data.
- Keep pages thin: they call `src/lib` functions.
- Mobile first. The main users are on phones.
- UI is Hebrew only, RTL (`<html lang="he" dir="rtl">`). Write UI copy in Hebrew.
  Use logical CSS (inline-start/end, not left/right). Code, PRs and issues stay English,
  except the deck part of a proposal (`.claude/proposal-format.md`): Hebrew, Edo reads it.
- Israeli locale everywhere, not just Hebrew text:
  - Dates DD/MM/YYYY (or "היום" / "אתמול" / "יום רביעי, 3 בדצמבר"). Never show a native
    `<input type="date">` value: it follows the phone's locale (often US). Show our own
    he-IL formatted text; use the native picker only to pick.
  - Time zone Asia/Jerusalem for "today", month boundaries and display. 24h time.
  - Money: ₪ with he-IL grouping (₪1,234.50; drop .00). Week starts Sunday.
  - Format with `Intl` (`he-IL`) via helpers in `src/lib`, never ad hoc.
- No secrets in the repo. Secrets live in Secret Manager.
- Cost matters: no always-on resources, no min instances, no Cloud SQL, no paid APIs
  without a note in the PR saying the monthly cost.
- Don't change `infra/` and app code in the same PR unless needed.
- Plain, short English in PRs, issues and comments.

## Workflow
- One issue -> one branch -> one PR. Branch: `agent/<issue>-<short-name>`.
- PR must pass `ci` (app, infra) and `claude-review`. Then it auto-merges (squash).
- Merge to main deploys to Cloud Run automatically.
- A dev PR whose checks fail gets one more dev run from the build queue (label `retried`)
  before the next issue starts. Red PRs older than 3 days are closed and their issue goes back
  to the queue (Edo, 2026-12-26).
- Own a change to the end (Edo, 2026-12-12). A PR is not "done": done = CI green, merged,
  deployed, and checked on the live app. A check that blocks your PR is yours to fix, even if it
  is flaky or not caused by your change. Never report "done" or "ready" before that.
  In the desktop app, turn on Auto-fix for every PR you open, so the session wakes on CI
  failures, conflicts and review comments.
- Agents: dev (builds issues), reviewer (gates PRs), product (weekly backlog), qa (uses the app like a user, twice a week), ux (product and usability review, same schedule),
  design (UI rules), sre (explains failed runs, daily health check, read-only).
