# home-app: product rules

The source of truth for what the app is and is not. Every agent and every session reads
this before proposing, filing or building anything that users see.
`PLAN.md` says what we build next; this file says how the product behaves.

**This file is alive.** When Edo decides something about the product (in chat, an issue,
a PR comment, a decision deck), update this file in the same change. If code or an agent
file disagrees with it, this file wins: fix the other one or file an issue.
Each rule has the date Edo decided it. Don't remove a rule without his decision.

## Who uses it
- Edo and Dafna, a couple living together in Israel. Equal partners. (2026-12-07)
- No roles. There is no admin and no "everyday user". Both see and do everything,
  ניהול included. (2026-12-12)
- On phones, in Hebrew, busy. A daily action that takes more than a few seconds loses them.
- They already run the house without the app. The app has to earn its place.
  Success is how the two of them feel, not usage numbers. (2026-12-07)
- Pre-launch: still being built and tested. Dafna doesn't use it yet, so production usage
  is not a signal. (2026-12-07)

## Hard rules (never)
1. **Chores never belong to a person.** No owner, no "mine / yours", no "your turn", no
   rotation, no split, not now and not later. (#284, #787)
2. **No people in chores at all.** Chores show what was done and when, never who did it.
   No names on cards, lists, history or toasts. Logs may keep `by` for audit only;
   it is never shown on a chore screen. (2026-12-12)
3. **No scores, points, streaks, leaderboards or "who did more"**, anywhere, ever. No
   comparing the two people. (2026-12-12)
4. **A name appears only when it is needed to act.** Example: "Dafna's Gmail is
   disconnected" (only she can reconnect it). Otherwise the house is one unit: no
   "added by", no "paid by", no per-person totals. Alerts reach both of them. (2026-12-12)
5. **No alarm states.** No red, no overdue counts, no "stuck" markers. Calm. (2026-12-04)
6. **No emoji, no decorative icons, no gradients, no tilted cards.** See
   `.claude/agents/design.md`. (2026-12-04)
7. **No pep talk in copy.** Copy names things and says what a button does. Technical
   words (token, Home Assistant, sync failed) are allowed where they are true and useful;
   say them plainly. (2026-12-12)
8. **Never add silently.** The app suggests ("אולי נגמר?"); a person confirms.
9. **Cost:** no always-on resources, no paid APIs without a monthly cost note.

## Look and feel

- **Buttons feel pressable.** Buttons, chips and tabs have a key edge under them, sink a
  little when pressed, and give a short vibration on touch where the phone supports it. (#689, 2026-12-12)

## How the product changes
- **Bugs** (the app doesn't do what it already promises) are fixed without asking.
- **Everything else waits for Edo**: new features, new info on a screen, new fields,
  new concepts, changed behavior, UX and design proposals, tech proposals. (2026-12-12)
- Proposals are not sent one by one. They reach Edo **at most once a day, as one
  decision deck**, one section per proposal. Each section has: (2026-12-12)
  - why change it, and who gains (Edo, Dafna, both);
  - what it is based on (apps, standards, research, with links);
  - **options**, not just yes/no, with a recommendation;
  - a picture of how it will look (mock or screenshot);
  - an easy interactive way to choose (tap an option). Edo never has to type an answer.
- The deck is **ניהול → החלטות** (`/settings/decisions`). Telegram gets one message with
  the link, only on a day with a proposal no earlier deck showed. Picking an option
  approves it for building; "לא לבנות" closes it; "אחר כך" keeps it for a later deck.
  A pick can change until the build starts; after that, a change goes in as a fix. (2026-12-12)
- A proposal that breaks a rule in this file is not proposed. If an agent thinks a rule
  should change, that is its own deck section: "change rule N", with the reasons.
- Research first: look at how leading apps solve it, then adapt to Edo and Dafna.
  Every proposal has a `Based on:` line. (2026-12-05)

## The house (rooms)
The home screen is a floor plan. Everything lives in a room.
The house has 4 rooms (Edo, 2026-12-12). There is no סדנה.
- **משרד** (ochre): expenses, budgets, bills, trends, bank and Gmail sync.
- **מטבח** (sage): pantry, shopping list, meals.
- **שירות** (rose): chores, home projects, house book. Chores are the house's, not a person's (rules 1-3).
- **בית חכם** (lilac): devices and scenarios. One page, no tabs. Its plan tile shows how many
  devices are on; with Home Assistant unreachable it shows no live line.
- **ניהול**: setup and health (stores, connections, sync runs, what the app learned).
  Open to both.

## Smart home page (Edo, 2026-12-12, #795; replaced by #839)
Top to bottom:
- **Band**: "בית חכם", the outside temperature small, and a "⋯" button. No movies button, no voice
  capture, no "פועל עכשיו" list.
- **Scenes**: one row of small chips: אורות חזקים, ארוחת ערב, לילה, לכבות הכל, להדליק הכל. The last
  one that ran is filled. Each scene sets the full state of every light (off, or a brightness),
  never relying on the previous scene. The app sends the per-light calls itself.
- **House map**: the floor plan with walls and door gaps. Room fill: light yellow = bright, dark
  yellow = dimmed, plain = off; a room with no lights is plain. Tap = all lights in the room on/off;
  long press = the room sheet. AC temperatures are small inside the room.
- **Room list** under the map, rows painted the same way, with a small line (lights, AC). A tap opens
  the room sheet: a room switch in the title, brightness sliders, AC - / + and a switch.
- **"⋯" sheet**: automations (switches), סרטים וסדרות (link to `/media`), Home Assistant connection.
- The real floor plan is never in git: it is loaded at runtime from private storage (Firestore doc
  `settings/house-plan`, field `json`). Tests and e2e use a made-up house. Without a plan, no map.
- Wi-Fi coverage is not on the page.

## Movies and series (Edo, 2026-12-12, #807)
- Page `/media`, "סרטים וסדרות", linked from בית חכם. Search (TMDB, Hebrew titles first), ask with
  "לבקש", and follow each request: ממתין למחשב בבית, מחפש, יורד · N%, מוכן לצפייה, לא הצליח.
- The app never talks to Sonarr, Radarr or Plex. A bridge program on the home PC polls the app with a
  bearer token (`MEDIA_BRIDGE_TOKEN`), adds requests there and reports back. No open ports at home.
- A series is requested with all its seasons. No quality or season picking in the app.
- The request list shows no names (rule 4): the house asks, not a person. `requestedBy` is kept for audit only.
- When the bridge has not reported for 15 minutes the page says so, with the last time seen.

## Kitchen: the pantry list (2026-12-12)
- The list serves two jobs: checking what we have, and updating it after shopping.
  Three modes: **מה יש** (check), **ספירה** (type what we have now), **קניתי** (add what was bought).
- Counted items have three amounts: **יש עכשיו**, **צריך** (below it the item goes on the shopping
  list) and **משלימים עד** (how much we buy up to). They are edited on the item page only, never with
  +/- on the list. Rows always show the amount with its unit.
- Rose chip = on the shopping list. Items we do not count show their state in color (יש sage,
  נגמר בקרוב ochre, נגמר rose). A tap never cycles a state: it is picked.
- A row has no buy/out buttons. Its "⋯" menu has a "צריך לקנות" checkbox (on/off the list; taking a low
  item off holds until its amount changes), edit, copy to a new item, delete.
- קניתי starts from what is on the list with the missing amount; people change it to what they bought.
  Filling it from a receipt photo or a receipt email is a later proposal.

## Priorities (2026-12-07)
Now: smart home; voice input (iPhone and Android); notifications (no Friday summary);
house book (warranties, technicians, maintenance); bills; settings both can do.
Not now: price memory, hosting mode.

## Privacy
The repo is public. Real house data (floor plan, safe room, device IPs/MACs, Wi-Fi
readings) never goes in git. Tests use a made-up house. (2026-12-07)
