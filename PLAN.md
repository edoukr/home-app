# Home App — Stage Plan

Rule: every stage ends with something live you can use on your phone.

## Stack
- Next.js (TypeScript), one container on Cloud Run (scale to zero)
- Firestore (DB), Cloud Scheduler + Cloud Run jobs (background jobs)
- Google login, allow-list of 2 emails
- Terraform in `infra/`, GH Actions for CI/CD, Workload Identity Federation (no keys)
- Budget: ₪75 (~$20)/month. Email at 50% and 90%, billing auto-disabled at 100%.

## Stage 0 — Foundation — DONE
Repo, CI, branch protection, Terraform, auto-deploy, Google login, budget kill switch.

## The house: 4 rooms
The home screen is a floor plan of 4 rooms. Everything lives in one of them.
- **חדר עבודה** (ochre): הוצאות, תקציב, מגמות
- **מטבח** (sage): מלאי, קניות, ארוחות
- **סדנה** (sky): פרויקטים (smart home later)
- **שירות** (rose): מטלות and maintenance

## Stage 1 — First value — DONE
- Expenses: quick-add, list, edit/delete, categories, monthly total
- Charts per month/category, budgets, trends

## Stage 2 — Kitchen and the rest of the house — DONE
- מטבח: inventory (items, locations, where to buy), "running low" list, shopping list with learned refill rates, meals
- שירות: chores (today, week, recurring)
- סדנה: projects (todo, to-buy list, photos)
- Management: settings, shopping places, sync history, audit, monitoring

## Stage 3 — Automation — DONE
- RiseUp bank sync (read-only) with an approval inbox for new transactions
- Gmail receipts: each person connects their own Gmail; only mail from stores we list is read
- Not planned: statement uploads, recurring bills (#228 closed)

## Stage 4 — Quick start — NEXT
Goal: daily use can begin on day one.
- Starter pantry: add ~40 common basics in one tap on an empty inventory (#84)

## Later
- Smart home: home bridge (Pi/PC) for WiZ + boiler over a secure tunnel; cameras after that
- 3D house: floor map, place designs/devices in it

## Agents (wake on trigger, then stop)
| Agent | Trigger |
|---|---|
| dev | issue labeled `agent:build`, or the build queue (next `qa` / `dev` issue, every 5 min) |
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
