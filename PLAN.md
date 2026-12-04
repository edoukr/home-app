# Home App — Stage Plan

Rule: every stage ends with something live you can use on your phone.

## Stack
- Next.js (TypeScript), one container on Cloud Run (scale to zero)
- Firestore (DB), Cloud Scheduler + Cloud Run jobs (background jobs)
- Google login, allow-list of 2 emails
- Terraform in `infra/`, GH Actions for CI/CD, Workload Identity Federation (no keys)
- Budget: ₪75 (~$20)/month. Email at 50% and 90%, billing auto-disabled at 100%.

## Stage 0 — Foundation (goal: 1–2 days)
- Repo: `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, Dependabot
- CI on every PR: lint, typecheck, unit tests (Vitest), e2e (Playwright), coverage gate
- Branch protection: merge only when CI green + review agent approves
- Terraform: Cloud Run, Firestore, Artifact Registry, WIF, budget + kill switch
- CD: merge to main → build → deploy
- Done when: "hello" page live on Cloud Run, behind Google login

## The house: 4 rooms
The home screen is a floor plan of 4 rooms. Everything lives in one of them.
- **חדר עבודה** (ochre): הוצאות, תקציב, מגמות
- **מטבח** (sage): מלאי, קניות, ארוחות (next)
- **סדנה** (sky): פרויקטים (smart home later)
- **שירות** (rose): מטלות and maintenance

(The stage list below uses the early section names.)

## Stage 1 — First value (goal: 3–5 days)
- App shell: nav for Expenses, Inventory, Projects, Smart Home
- Expenses: quick-add (mobile first), list, edit/delete, categories, monthly total
- Other 3 sections: simple shared todo list each (placeholder)
- Done when: you and your partner log real expenses daily

## Stage 2 — Expense insights + inventory basics
- Charts per month/category, simple budgets
- Inventory: items, location, where to buy, price, amount; "running low" list

## Stage 3 — Automation
- Gmail scan job → draft expenses for approval (AI parses receipts)
- Decided: no bank/credit-card connection and no statement uploads. Gmail + manual only.
- Refill predictions from purchase history

## Stage 4 — Projects space
- Active projects, todo, to-buy list, photo references (Cloud Storage)

## Stage 5 — Smart home
- Home bridge (Pi/PC) for WiZ + boiler, connected to the app via a secure tunnel
- Cameras later

## Stage 6 — 3D house
- 3D floor map, place designs/devices in it

## Agents (wake on trigger, then stop)
| Agent | Trigger |
|---|---|
| dev | issue labeled `agent:build` |
| reviewer | every PR (code + security review) |
| product | weekly: groom backlog, write next issues |
| finops | weekly: GCP cost report as an issue |
| security / architect / design / ai | added when a stage needs them |

Starting small to stay inside the Claude Pro limits.

## What I need from you
1. Create GCP project + link billing (tell me the project ID)
2. Run a one-time bootstrap script in Cloud Shell (I'll write it: state bucket + WIF)
3. Run `claude setup-token` once and save it as repo secret `CLAUDE_CODE_OAUTH_TOKEN`
4. Reconnect GitHub plugin in the app (optional, `gh` CLI works)
