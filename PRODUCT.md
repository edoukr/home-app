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
- **Less text.** If the screen already shows it, don't write it. No subtitles under titles, no hint
  lines ("לחצו ותגידו..."), no counts nobody acts on (how many projects, how many done). Dates are
  "היום" / "אתמול" / "יום ד׳", not the full date with the day name. Exception: a day outside the current week
  shows its date too (#1532, 2026-12-24). (2026-12-12)
- **Short dates show the year when it is not this year** (#1448, 2026-12-21, a bug against the DD/MM/YYYY rule in
  CLAUDE.md): "יום ש׳ 11/09" this year, "יום ש׳ 11/09/2027" any other year, so a next-year meal never reads as past.
- **Home screen top** (Edo, 2026-12-16, #1009, option A): "היי <שם>" is the page title; there is no date line
  under it (the phone shows the date). The floor plan and the three quick buttons sit higher.
  My round photo sits at the inline-end of that title row and opens "שלי" (Edo, 2026-12-17).
- **No "(לא חובה)" in project labels** (bug #1678, 2026-12-28, "less text"): the project form (תקציב, הערה) and the
  to-buy rows (מחיר, איפה קונים) are named plainly; an optional field has no star and no error.
- **The chore pause banner follows the same day rule** (bug #1700, 2026-12-29): "הפסקה עד יום ה׳" for a day later this week,
  "הפסקה מ־יום א׳ 03/01/2027 עד יום ד׳ 06/01/2027" for days outside it (the year shows when it is not this year).
- **The pause banner never breaks a day from its date** (bug #1716, 2026-12-29): "יום ד׳ 06/01/2027" and the "עד" / "מ־" before it are joined with no-break spaces, so a line never ends on "עד יום ד׳".
- **Meal days follow the same day rule** (bug #1771, 2026-12-31): the meals list, the meal band, the home line and the day hint under
  the date field all say "היום" / "מחר" / "יום ש׳" (later this week) / "יום א׳ 03/01/2027" (next week), never the long "יום חמישי".
- **The past-month chip in the expense form follows the same day rule** (bug #1797, 2027-01-01): a day of last month that is
  yesterday reads "אתמול", an earlier day this week "יום ה׳", else "יום ש׳ 26/12/2026" (year shown when it is not this year),
  never the bare "31/12/2026".
- **Bank-inbox toasts keep a business name in its own run** (bug #1798, 2027-01-01): the name is bidi-isolated so an English
  name ("PAYPAL *SPOTIFY P2E4") never mixes with the amount or the words around it, and "מ־" gets a maqaf before a name that
  starts with a Latin letter or digit: "התעלמנו מ־PAYPAL *SPOTIFY P2E4 · ₪77.77".
- **A chore row shows how often, not minutes** (bug #1701, 2026-12-29, "less text"): no form sets minutes, so the row never shows "20 דק׳".
- **Less text applies to ניהול pages too** (#1003, 2026-12-18): title only in the band, no second line, no hint lines
  under fields, no "(לא חובה)" on the store form. Only text needed to act stays (e.g. Google's "unverified app" note).
- **One layout for every room page**, top to bottom (2026-12-12):
  1. Band in the room's paint, 72px: the room name only, and a "⋯" button at its inline-end.
  2. Tabs right under the band (when the room has tabs).
  3. Content: lists, map, cards. 375px wide, 20px margins, 4 columns, 12px gap, 8px spacing unit.
  The band and the tab row sit in the same place on every tab of a room: no back link above the band
  on a tab page (the bottom bar's בית leaves the room), and the month total / budget line live under
  the tabs, not in the band. (#866, 2026-12-13)
  4. One primary action ("+ פרויקט", "+ פריט", "+ הוצאה"), full width at the bottom, above the
     bottom nav. Never at the top of the page.
- **Picked chips use the room's paint** (Edo, 2026-12-16, #1063, option A): a chosen chip is sage in מטבח, rose in שירות,
  lilac in בית חכם, ochre in משרד (and on ניהול pages), like the selected tab. Text stays ink.
- **Settings live under "⋯"**, never on the main screen. "⋯" opens the room's settings as a bottom
  sheet: groups in a frame with a small title above; a row is a name, an optional small line, and a
  switch or "←" at the end. Same sheet in every room. (2026-12-12)
- **Bottom sheet (popup) vs page.** Sheet: settings, short edits, a room's details, confirm. Page: long
  forms, wizards, a project's page. (2026-12-12)
- **Wizards** only for creating something the first time: full screen, one question per step, a small
  "2/3" at the top, "המשך" at the bottom. (2026-12-12)
- **Lists**: rows of 56px+, name in bold, an optional small line, the value or "←" at the end.
  Picking one of a few modes is one segmented control, not a row of buttons. (2026-12-12)
- **No voice capture** anywhere in the app ("להגיד" is gone). (2026-12-12)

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
  - an easy interactive way to choose (tap an option). Edo never has to type an answer, but he can
    (2026-12-17).
- The deck is **ניהול → החלטות** (`/settings/decisions`). Telegram gets one message with
  the link, only on a day with a proposal no earlier deck showed. Picking an option
  approves it for building; "לא לבנות" closes it; "אחר כך" keeps it for a later deck.
  A pick can change until the build starts; after that, a change goes in as a fix. (2026-12-12)
- **The deck page** (Edo, 2026-12-17, #1149): it opens on what still waits ("מחכות"). A status switch
  (מחכות · אחר כך · הוחלט · לא לבנות) moves decided proposals out of the way, and chips filter by type
  (עיצוב, שימוש, טכני, אחר, from the issue labels) and by page (the room or screen the change is on).
  A card picked on this visit stays in view until the filter changes. Besides the options, a proposal
  can be answered in words ("לענות במילים"): that counts as a decision like an option (approved, Edo's
  words go on the issue, the dev agent builds what he wrote), and can change until the build starts.
- **Nightly usage sheet** (Edo, 2026-12-17, #1190): for the product-discovery interview about weak areas,
  which runs with Claude outside the app, the app writes a usage summary every night at 03:00 to a Google
  Sheet in Edo's Drive, "home-app — סיכום שימוש", found by name among the files shared with the app (its id
  is not in the repo). Tabs: כללי (when written, how much data), אזורים and דפים (visits in 7/30/90 days, last
  visit, quick backs), נתונים (how many of each thing, last change, changes in 30 days). House totals only:
  no names, no split by person, no bank amounts or transactions (rules 3 and 4). It is a tool for this
  stage of building, not a feature of the app. ניהול → ניטור has "עדכן את הגיליון עכשיו" to write it at once
  (Edo, 2026-12-17, #1192).
- A proposal that breaks a rule in this file is not proposed. If an agent thinks a rule
  should change, that is its own deck section: "change rule N", with the reasons.
- Research first: look at how leading apps solve it, then adapt to Edo and Dafna.
  Every proposal has a `Based on:` line. (2026-12-05)

## Refresh after changes
- **Pantry actions refresh only the kitchen and home pages** (Edo, 2026-12-16, #1065, option A): adding, counting,
  editing, deleting and buying pantry items refresh the kitchen pages (מלאי, קניות, ארוחות) and the home screen,
  not every page, like the "צריך לקנות" tick already does.

- **A pantry tap on an item the other phone deleted is never lost silently** (bug #1449, 2026-12-21, built without a
  deck because the app already promises the tap): a toast "<name> נמחק בינתיים" with "להוסיף לרשימה" (adds a one-off
  shopping line). The row stays until the toast closes, then the list refreshes.

- **"אולי נגמר?" taps say what they did** (bug #1618, 2026-12-26, built without a deck because every other pantry action
  already has a toast with ביטול): "הוסף לרשימה" shows "נוסף לרשימה: X" and "לא צריך" shows "לא נציע את X השבוע", each with
  ביטול for 10 s. The toast lives above the rows, so it stays when the row leaves.

- **Bulk approve never adds a "כנראה כבר נרשם" row** (bug #1640, 2026-12-27, rule 8): "אישור הכול" and "אישור כל המוכרים"
  skip bank rows marked as probably already written by hand. They stay in the inbox, the button counts only the rows it
  will add, and the toast says "נוספו 2 הוצאות · אחת נשארה לבדיקה". "אישור" on that row itself stays a deliberate choice.

- **A bank-inbox tap on a row the other phone already decided says so** (bug #1655, 2026-12-27, built without a deck because
  #1449 already promises a tap is never lost silently): "אישור" on an ignored row shows "<name> כבר סומן ׳התעלם׳ בטלפון השני"
  with "להוסיף בכל זאת" (adds it with the category and payer picked). On an approved row: "<name> כבר נוסף (<category>)",
  linked to the expense. "התעלם" on a decided row says the same, with no button.

- **A tap on a store or item the other phone deleted stays in ניהול** (bug #1739, 2026-12-30, like #941 and #1449): `/settings/stores/<id>` and `/settings/items/<id>` of a deleted row show the ניהול band "מקום הקנייה נמחק" / "הפריט נמחק" with the back link and a link to the list, never the bare "הדף לא נמצא".

- **Every page names itself in the tab title** (bug #1741, 2026-12-30, WCAG 2.4.2): "<page> · בית" ("ניהול · בית", "משרד · הוצאות · בית"); a store's page uses the store's name. The home screen is just "בית".

- **No gendered verb about a named person** (bug #1728, 2026-12-30, like #1000): the disconnected-Gmail line in ניהול reads "מנותק מאז 07:15 · החיבור מחדש אצל דפנה", never "רק דפנה יכול לחבר".

- **Budget averages are placeholders, never values** (bug #1657, 2026-12-27, rule 8): with no budget saved, the תקציב boxes
  are empty and show the average in grey; only "מלאו לפי הממוצע" or typing puts a number in, and only filled boxes are saved.

## The house (rooms)
The home screen is a floor plan. Everything lives in a room.
The house has 4 rooms (Edo, 2026-12-12). There is no סדנה.
- **משרד** (ochre): expenses, budgets, bills, trends, bank and Gmail sync.
  Month screen (Edo, 2026-12-12): the month switch (→ דצמבר ←) is small under the tabs, not in the band; no "מי שילם" section (rule 4); Gmail and bank lines show only when someone must act.
  **Payer name on expense rows stays** (Edo, 2026-12-16, #1020, option C): the small line under an expense keeps the payer's first name next to the category ("Test · מכולת"). This is Edo's decision and an exception to rule 4 for expense rows only; nothing else shows "paid by" (no "מי שילם" section, no per-person totals). Do not propose removing it again.
- **מטבח** (sage): pantry, shopping list, meals.
- **שירות** (rose): chores, home projects, house book. Chores are the house's, not a person's (rules 1-3).
- **Project cards in שירות's paint** (Edo, 2026-12-19, #1250, option A): on /projects every card is paper with a 1.5px ink
  wall, never another room's paint (no sky, ochre or sage). A project in work has a 6px rose edge at the inline-start; an
  idea and a finished one have none (finished text is ink-soft). A card with only a name is a 56px row; with a second line
  or a bar it is taller. The progress bar is an ink fill on a soft ink track. The picked status chip on the project form is rose.
- **Project money: one line** (Edo, 2026-12-17, #704, option A): each project shows its money once. On the page, under the
  status line: "שולם ₪6,140 מתוך ₪5,000 · עוד ₪1,340 לקנות" (rose bar when over; without a budget "שולם ₪6,140 · עוד ₪1,340 לקנות"),
  then the bar. On the card: "₪6,140 / ₪5,000 · עוד ₪1,340". "עוד … לקנות" is the priced open to-buy items; a finished project
  has none. No "סה״כ לקנות" under לקנות, no "צפוי", and "תקציב ועלויות" keeps only the add-cost row and the list.
- **Edit a cost in place** (Edo, 2026-12-17, #705, option A): in "תקציב ועלויות", tapping a cost row opens the edit
  right there (description, ₪, שמירה, ביטול), like a to-buy item. A row marked "מהרשימה" opens the edit of the item itself.
- **בית חכם** (lilac): devices and scenes. One page, no tabs. Its plan tile shows how many
  devices are on; with Home Assistant unreachable it shows no live line.
- **רייזאפ page** (Edo, 2026-12-16, #754): "של מי החשבון" and "של מי כל כרטיס" are chips, saved on tap with
  "נשמר"; no "שמירה" button, no select. Headings use the ניהול section-title size. The never-synced state
  says "עוד לא עודכן" everywhere.
- **Notifications page** (Edo, 2026-12-16, #755): each type is a switch in the app's look (ink track, ochre fill
  when on), the whole row is the tap target, and "נשמר" shows after every change. No browser-default checkboxes.
- **Disconnect and confirms** (Edo, 2026-12-16, #757): "נתק את המייל" (Gmail page and /privacy) is a quiet rose text
  link at the bottom of the page, never a big button. Every confirm in the app reads "כן, <פועל>" / "לא, להשאיר"
  (here "כן, לנתק").
- **Finish sheet follows the confirm form** (#1243, 2026-12-18): "סיימנו" with open items asks "כן, לסיים ולסמן הכול" /
  "כן, לסיים בלי לסמן" / "לא, להשאיר". "לא, להשאיר" only closes the sheet; it never finishes the project.
- **"מה האפליקציה למדה"** (Edo, 2026-12-16, #756): every learned row has "←" at its end. The item page has a row
  "לפריט במלאי ←" to the item in the pantry. One copy for the empty history: "כל ״נגמר״ או ״−״ במלאי נרשם כאן".
  Empty states link to adding an item ("להוספת פריט ←"). History rows show no names (rule 4).
- **Pantry save says what happened** (Edo, 2026-12-17, #1094, option A): after a pantry save (add from search, copy, edit)
  the list shows the same dark toast "נשמר: <שם>" (no "ביטול") and scrolls to that row. Still to build from this
  decision: "לא היה מה לשנות" for a save with no change, and "המנות כבר כאן" for copying dishes already there.
- **Deleting an expense is one tap** (Edo, 2026-12-17, #1129, option A): "מחיקת הוצאה" on the expense page is a quiet rose
  text link at the bottom, not a button, and deletes at once with no confirm. The toast "ההוצאה נמחקה" with "ביטול" stays and brings it back.
- **ניהול loads in one step** (Edo, 2026-12-16, #1007, option A): the page reads its data in parallel, the users once.
  The row "פריטים במלאי" shows only the item count ("14 פריטים"); known/learning stays on /settings/learned.
- **Saving in ניהול** (Edo, 2026-12-16, #758): one small shared helper (no new library) for the forms: it keeps
  typed values, moves focus to the first field with an error, and shows one status line: "שומר…" then "נשמר".
  Used by the five forms: name, settings, RiseUp account, card owners, home buttons.
- **Ignoring a bank transaction** (Edo, 2026-12-16, #871, option A): "התעלם" in the bank inbox shows the same dark toast
  as deleting an expense: "התעלמנו מ<עסק> · <סכום>" with "ביטול". One tap puts the transaction back to pending.
  No separate screen for ignored transactions.
- **Bank inbox: pick several** (Edo, 2026-12-17, #1148): every row has a checkbox, and "התעלם" sits in plain sight next to
  "אישור" (no "⋯" menu on the row). With rows ticked, the bottom bar shows "נבחרו N תנועות", "בחירת הכול" / "ניקוי הבחירה",
  "התעלם (N)" and "אישור (N)". Approve uses each row's own category and payer and remembers them like a single approve.
  Ignoring several shows one toast "התעלמנו מ־N תנועות · <סכום>" with one "ביטול" for all. With none ticked, the bar
  stays "אישור הכול" / "אישור כל המוכרים".
- **Home buttons in שלי** (Edo, 2026-12-16, #1006, option A; moved from ניהול to the page "שלי" 2026-12-17): under the title "במסך הבית שלי", three rows
  (הוספת הוצאה, רשימת קניות, צילום קבלה), each with the same switch as בית חכם at its end; the whole row toggles.
  No hint line. "נשמר" shows on the row that changed. No chips that look like action buttons.
- **Stores list and privacy** (Edo, 2026-12-16, #1008, option A): "+ מקום קנייה" is the one primary action,
  full width at the bottom above the bar (no button at the top); the empty state is one line. /privacy has the
  same sky band as the rest of ניהול.
- **Office month screen** (Edo, 2026-12-16, #874, option A): the band is "משרד" only (72px, like every tab). Under the
  tabs, as one centered block: the month switch, the big month total, and the budget line.
- **Receipt photo that fails** (Edo, 2026-12-16, #759): the message sits full width under the home buttons, so
  they never move, with a link under it "להקליד במקום ←" that opens a new expense.
- **Trends categories** (Edo, 2026-12-16, #872, option A): each row in "קטגוריות" on מגמות is a link with "←" to that
  category's expenses in the month selected in the chart (`/expenses?month=…&cat=…`). No new screen.
- **Bought project items are office expenses** (Edo, 2026-12-16, #912, option A): ticking a priced to-buy item on the
  project page asks "כמה שילמנו?" (prefilled with the price) with "שמירה" / "רק לסמן". Saving logs an expense in
  משרד (category בית, note "פרויקט: <name> · <item>") and the item's price becomes what was paid. "רק לסמן" logs
  nothing. Unticking removes that expense. Never logged silently (rule 8). Typed project costs: not yet.
- **After saving a chore** (Edo, 2026-12-16, #965, option A): the list scrolls to the saved row, marks it for a
  moment, and shows the dark toast "<name> נשמרה" (no "בטל"; closes by itself or with ✕). Saved from today's empty
  state, the toast shows on /chores. The toast never says who saved (rule 2).
- **Fewer background loads on chores** (Edo, 2026-12-16, #966, option A): the week-strip links and "הפסקה" on /chores
  are not prefetched, and a tick, undo or skip refreshes only the chore pages and the home tile, never the whole layout. Only the page on screen is re-rendered (`refresh()`), so other rooms
  are not fetched again (#1547, 2026-12-24): at most 5 background GETs after one tick, none to other rooms, no URL twice.
- **Home "last expense" line** (Edo, 2026-12-16, #957, option A): never shows who paid (rule 4). With a note:
  "אחרונה: <note> ₪84.50 · <category> · היום"; without: "אחרונה: מכולת ₪84.50 · היום".
- **ניהול**: setup and health of the house (stores, budget, sync runs, what the app learned, decisions).
  Each person's own things (name, connections, home buttons, notifications, sign out) are in "שלי" (2026-12-17).
  Open to both. ניטור shows the house as one unit: totals only, never opens, taps, expenses,
  errors or "last seen" per person (rules 3 and 4). (#999, 2026-12-15)

## שלי: each person's own page (Edo, 2026-12-17)
- Page `/me`, "שלי", opened from the person's round photo next to "היי <שם>" on the home screen. Sky band like ניהול.
- Top: the photo (the Google account photo; without one, the first letter of the name on ink), the shown name and
  the email used to sign in.
- "השם שלי": each person sets only their own shown name.
- "החיבורים שלי": only the person's own connections, each with its state and "←" to connect or fix it: their Gmail,
  and RiseUp when the house's RiseUp token is theirs ("של מי החשבון" on the RiseUp page). The house has one RiseUp
  account, so it shows on one person's page only; the bank inbox stays in משרד for both.
  The other person's connections are never shown here; ניהול's "צריך טיפול" still says when theirs broke (rule 4).
  Claude (Edo, 2026-12-17, #1219, part of his ask for each person's own connections in שלי): "מחובר" while the person's own Claude connector holds a working token, with
  "נתק את Claude" (asks first) that removes it, so Claude has to be approved again. "לא מחובר" shows the address
  to add in Claude as a custom connector.
- "במסך הבית שלי" (home buttons) and התראות.
- "מראה" (Edo, 2026-12-17): a segmented control "כמו בטלפון" / "בהיר" / "כהה". Default is like the phone. A tap
  repaints at once and says "נשמר". The choice is the person's own: saved on their user record and on the phone, so
  each page paints in it from the start, and a choice made on one phone reaches their other phones when they next
  open the home screen.
- "התנתקות" at the bottom.
- Nothing on it compares the two people (rule 3).

## Smart home page (Edo, 2026-12-12)
- Band: "בית חכם", the outside temperature small, "⋯". No subtitle, no voice capture, no "פועל עכשיו"
  list.
- **Scenes** right under the band: one row of small chips, in this order: **אורות חזקים, ארוחת ערב,
  לילה, לכבות הכל, להדליק הכל**. The scene that ran last is filled.
- Every scene and every timed automation sets the full state of every light in the house (on, off,
  brightness). It never relies on the scene that ran before it. (2026-12-12)
- **One place for light levels** (Edo, 2026-12-21): Home Assistant's scripts. Each chip runs one script
  (אורות חזקים: `script.bright_lights`, ארוחת ערב: `script.dinner_lights`, לילה: `script.night_lights`,
  לכבות הכל: `script.all_lights_off`, להדליק הכל: `script.all_lights_on`), with no fade. The timed
  automations run the same scripts, so a chip and its automation light the house the same way. The app
  keeps no brightness table of its own; levels are changed in Home Assistant only.
- **House map**: the real floor plan drawn with walls and door gaps (real plan stays out of git, see
  Privacy). A room's color shows its lights: light yellow = on and bright, dark yellow = on and dimmed,
  plain = off. Rooms with no devices are plain floor. Tapping a room turns all its lights on or off;
  a long press opens its sheet. The room's measured temperature and humidity (from its AC's sensors)
  show small inside the room, "21.5° · 48%", whether the AC is on or off (Edo, 2026-12-17, #1150).
- **Room list** under the map: one row per room, painted with the same colors as the map, with a small
  line (lights, AC) and the room's temperature and humidity at the row's end. Tapping a row opens the
  room's sheet: a switch for the whole room in the title, the room's readings, then brightness sliders
  and the AC with − / + and a switch.
- **Readings in a room's sheet** (Edo, 2026-12-17, #1156): never rows in the device list (a row there is
  something to switch). They are their own strip under the title: one small framed cell per reading,
  the value large and its name small (טמפרטורה, לחות, צריכת חשמל). AC power shows only while it draws
  some. Values with units read left to right ("450 W", "48%").
- **Room readings** (Edo, 2026-12-17, #1150): a room's readings come from the sensors of its AC (or any
  sensor mapped to the room); without a sensor, from the AC's own current temperature and humidity.
  Outside readings are not a room's: the band shows the outside temperature.
- **Internet** (Edo, 2026-12-17, #1150): a row "אינטרנט" under the room list, only when Home Assistant has a
  speed test (Speedtest.net or Fast.com): download and upload in the small line, a calm quality word at the
  end (מהיר מאוד: 100 Mbps and ping up to 30 ms; טוב: 25 Mbps and ping up to 80 ms; else איטי). Tapping it
  opens a sheet: quality, download, upload, ping, and when it was last checked.
- **Water heater** (Edo, 2026-12-22): a Switcher on the דוד, in Home Assistant through the Switcher integration
  (`switcher_kis`). Its own row "דוד" right under the scenes, above the map, only when Home Assistant has a Switcher.
  The small line: כבוי, or "נכבה ב-14:30 · עוד 25 דק׳" while it heats (from its shutdown time); its power at the row's
  end while it draws some. Tapping it opens a sheet: the power reading, on or off and until when, "להדליק ל-" 30 · 45 ·
  60 דק׳ (the Switcher's own timer, so it turns itself off also with the app closed; on again resets the timer), and
  "לכבות" while it is on. A timer tap closes the sheet and the page shows a toast "כן, שמתי טיימר..." for 5 seconds,
  word for word: a joke of Edo and Dafna's (Edo, 2026-12-22). It counts in the plan tile's "מכשירים פועלים", and its power is a line on the graphs' צריכת
  חשמל chart. The page may switch no other switch.
- **"⋯"** sheet: automations (switches), גרפים, סרטים וסדרות, the Home Assistant connection.
- **Graphs** (Edo, 2026-12-17, #1151): page `/smart-home/graphs`, "גרפים", opened from the "⋯" sheet. Every
  metric and state over time, like monitoring graphs. Range (Edo, 2026-12-17, #1178: "any range, not only 24h or
  a week"): 6 שעות · 24 שעות · 3 ימים · שבוע · חודש, or "טווח אחר": any days from and to (Israel days, at most
  31). When Home Assistant's history starts later than the range, a line says from when. A line chart per kind of sensor
  (טמפרטורה, לחות, צריכת חשמל: the same readings the rooms show, plus outside; מהירות אינטרנט and פינג from the
  speed test), at most 4 lines a chart.
  ACs and lights are timelines (AC by mode; lights painted like the map: bright, dimmed, off). A tap or a drag
  sideways reads one moment on every chart at once; "חזרה לעכשיו" goes back to the current values.
  The data is Home Assistant's own recorder, read when the page opens: no copy in Firestore, no job.
  How far back it goes is the recorder's `purge_keep_days` (10 days by default).
  Units: readings show in °C, Mbps and ms whatever unit Home Assistant gives (#1178). A room temperature above
  45° that is a room temperature in °F is read as °F (an AC once sent 59 for 15°); anything else shows as it came.
  An AC's own thermometer sits in the indoor unit, so while it heats it reads the warm air near it, not the room.
- The app loads the real plan at runtime from the Firestore doc `settings/house-plan` (field `json`,
  the plan as a JSON string). Tests and e2e use a made-up house. Without a plan there is no map.
  Scene chips run Home Assistant scripts (see "One place for light levels").

## One chore log per chore per day (Edo, 2026-12-19, #1318, option A)
A chore's log for a day has a fixed id, `<choreId>_<YYYY-MM-DD>` (Jerusalem day). "Already done today?" is one read by id,
and two phones tapping at once cannot write two logs for one day. The phone says whether the tap was on a card.
Nothing changes on screen; ticking and "בטל" are faster and read less. Old logs with random ids are still read
(for days up to 2026-12-21).

## Movies and series (Edo, 2026-12-12, #807)
- Page `/media`, "סרטים וסדרות", opened from the "⋯" sheet of בית חכם (2026-12-12), not a tab or button. Search (TMDB, Hebrew titles first), ask with
  "לבקש", and follow each request: ממתין למחשב בבית, מחפש, יורד · N%, מוכן לצפייה, לא הצליח.
- The app never talks to Sonarr, Radarr or Plex. A bridge program on the home PC polls the app with a
  bearer token (`MEDIA_BRIDGE_TOKEN`), adds requests there and reports back. No open ports at home.
- A series is requested with all its seasons. No quality or season picking in the app.
- The request list shows no names (rule 4): the house asks, not a person. `requestedBy` is kept for audit only.
- When the bridge has not reported for 15 minutes the page says so, with the last time seen.

## Service (Edo, 2026-12-12)
- היום: the title is just "היום" (or "אתמול" / "מחר" / "יום ד׳" for a day of this week). A day outside this week
  adds its date, and the year when it is not this year: "יום ש׳ 19/12", "יום ש׳ 02/01/2027", so two Saturdays never
  look the same (#1532, 2026-12-24, a bug: an ambiguous title, same rule as #1448). The week is closed; "שבוע ▾" opens one
  small row of 7 days. No done dots, no week range bar. "הפסקה במטלות" moves to "⋯".
- No done counts anywhere in שירות, project cards included (#1247, 2026-12-19; the bar alone): no "נעשו 1 מתוך 3", no week line, no "0 מתוך 1 היום" on the home
  tile (the tile shows a line only when there are no cards). A screen says a thing once: during a pause
  only the banner speaks; no hint paragraphs on the pause page or the empty list. (2026-12-14, #960)
- Deleting "הזמנת סופר" is never final: the שירות "⋯" sheet then shows a row "יום הזמנת סופר" with
  "להחזיר" (back on Mondays). The row shows only while the chore is missing. (2026-12-14, #961, a bug fix)
- Starter chores claim no past: no made-up "done N days ago". They show "עוד לא נעשה" until someone
  ticks them. (2026-12-14, #962, a bug fix)
- New chore (Edo, 2026-12-16, #736): "מתי נעשתה לאחרונה?" chips under "כל כמה זמן": היום · לפני שבוע · מזמן,
  default מזמן (due now, "עוד לא נעשה"). היום sets the clock and writes a log line; לפני שבוע moves the clock
  back 7 days with no log. Not on the edit form. A new chore never reads "נעשה היום" without a log.
- היום shows each done chore once (Edo, 2026-12-16, #737): the ticked card is the only place it shows.
  "נעשה היום" lists only chores ticked outside the cards (from "כל המטלות", or the bonus) and is hidden when
  empty. No "סיימתם את של היום" line; when more is due under "עוד N", there is no status line at all.
- Service spacing (Edo, 2026-12-16, #740): "+ מטלה" is full width at the bottom above the bottom bar, never under
  the tabs. A hint under a chip sits on its own line, 4px below it. Consecutive buttons on a form are 12px apart.
- פרויקטים order (Edo, 2026-12-16, #913, option A): "בעבודה" is ordered by last activity, newest first: a task,
  a purchase, a cost, a photo or an edit. Ideas stay A–Z, done stays by stage order. No sort control.
- Project photos (Edo, 2026-12-16, #946, option A): one "הוספת תמונה" button next to the "תמונות" title; the photo goes
  to the project's current stage. Only stages that hold photos are shown, no empty stage blocks.
- פרויקטים: the project list first (בעבודה, רעיונות, הושלמו folded). No status tiles, no counts in
  headers. "+ פרויקט" at the bottom.

## Office (Edo, 2026-12-12)
- The month switch sits small under the tabs, not in the band. "+ הוצאה" at the bottom.
- No "מי שילם" section (rule 4). Gmail and bank lines show only when someone must act.

## Kitchen: the pantry list (2026-12-12)
- The list serves two jobs: checking what we have, and updating it after shopping.
  Three modes: **מה יש** (check), **ספירה** (type what we have now), **קניתי** (add what was bought).
- Counted items have three amounts: **יש עכשיו**, **צריך** (below it the item goes on the shopping
  list) and **משלימים עד** (how much we buy up to). They are edited on the item page only, never with
  +/- on the list. Rows always show the amount with its unit, יח׳ included ("1 יח׳", not "1"). (#1057, 2026-12-16)
- Rose chip = on the shopping list. Items we do not count show their state in color (יש sage,
  נגמר בקרוב ochre, נגמר rose). A tap never cycles a state: it is picked.
- A row has no buy/out buttons. Its "⋯" menu has a "צריך לקנות" checkbox (on/off the list; taking a low
  item off holds until its amount changes), edit, copy to a new item, delete.
- קניתי starts from what is on the list with the missing amount; people change it to what they bought.
  Filling it from a receipt photo or a receipt email is a later proposal.
- מה יש rows: the name, the amount chip and "⋯". No small line under the name.
- Top of the מלאי tab: only the mode switch (one segmented control). No "נגמר" tiles and no "n לקנות"
  line (the קניות tab has it). "לפי קטגוריה / לפי חנות", stores and the starter list are in "⋯".
  "+ פריט" at the bottom. (2026-12-12)
- **One button at the bottom** (Edo, 2026-12-16, #1031, option A): the pantry always has exactly one full-width button
  above the bottom nav: "+ פריט" in מה יש and ספירה, "עדכון המלאי (n)" in קניתי, "מחיקה (n)" in select mode (it
  replaces "+ פריט" while selecting). In select mode the count and "בחירת הכול" / "ניקוי הבחירה" sit under the search row.
- **קניתי adds new names** (Edo, 2026-12-16, #1033, option A): a name typed in "קניתי עוד משהו" that is not in the
  pantry becomes a new row ("חדש · <קטגוריה>") with an amount box (1 יח׳). "עדכון המלאי" creates it as a counted item,
  category and place by guess (`guessCategory`, `suggestPlace`); no error "אין פריט כזה במלאי". Undo removes it.
- **Search first** (Edo, 2026-12-16, #785): in מה יש the search box (with "בחירה") sits right under the mode
  switch, above "אולי נגמר?" and the list. Chosen in the decision deck, option A.

- **Starter basics are not counted** (Edo, 2026-12-16, #902, option A): "מוצרי בסיס" adds items as יש / נגמר בקרוב / נגמר
  (a picked "חסר" starts as נגמר, on the shopping list). Counting is opt-in per item, on its page.
- **Starter list shows what is already in** (Edo, 2026-12-16, #1035, option A): in "מוצרי בסיס" a basic that is already in
  the pantry (matched by name) shows ticked, sage, with "במלאי" in place of "יש לנו / חסר", and cannot be changed. The
  button counts only new ones; when all are in it reads "הכול כבר במלאי" and is disabled. Not hidden.

## Receipts page (Edo, 2026-12-19, #1323)
- Kitchen "⋯" → **קבלות** lists every receipt, newest first, by day: receipt photos saved from the home screen and
  receipt emails. A row: store and total, what it did ("2 חזרו למלאי · 3 לא במלאי", or the email's state), time and
  source (צילום / מייל). No names (rule 4).
- A receipt's page: total, purchase date, when it was saved, a link to the expense it made, then the lines in groups:
  "חזרו למלאי" (from ← to), "כבר היו במלאי", "לא במלאי", and the photo under them. An email receipt shows what was
  bought and its state.
- Saving a receipt photo keeps this record and the photo (in the photos bucket, like project photos). After "שמירה"
  the home screen shows "מה הקבלה עדכנה ←" next to the other links.
- What a receipt photo changes is logged with the source "קבלה" (the pantry restocks and the expense), not "ידני".
  The expenses list in ניהול → פעולות can filter by it.
- Receipts saved before this have no record (no backfill).
- **A receipt photo waits for the bank charge** (Edo, 2026-12-19): with the bank connected (RiseUp), saving a receipt photo
  makes no expense. The receipt joins the bank charge from the same store within 3 days (the charge can be lower, down
  to half, for a discount or club cashback), and the bank amount wins: the bank inbox row shows "קבלה מצולמת ₪X · הנחה ₪Y",
  and approving it makes the expense. After "שמירה": "ההוצאה תיכנס עם החיוב מהבנק". When no charge came 7 days after the
  purchase date, the app asks: a strip on משרד ("קבלה אחת בלי חיוב מהבנק"), a section at the top of the bank inbox and
  the receipt's page, each with "להוסיף הוצאה של ₪X" (an expense of the receipt total) and "לא צריך". The receipts page
  shows what happened to the money (מחכה לחיוב מהבנק, מחכה לאישור בתיבת הבנק, חויב בבנק, נוספה כהוצאה, בלי הוצאה).
  Without a bank connection the expense is made at once, as before.

## Project stage button (Edo, 2026-12-17, #703, option A)
- The closed "סיימנו" button looks exactly like "התחלנו": dark, full width, centered label, no frame,
  whether or not tasks are open. The frame shows only while the sheet is open, with "נשארו …" and
  the buttons inside. No question line at the top of the sheet.

## Meal page taps answer at once (Edo, 2026-12-16, #1034, option A)
- The ingredient tick (see the next section) and the prep/house task tick flip on tap, like the pantry rows; the
  server's answer replaces them. Meal actions refresh only the meal page, the meals list, the shopping list
  and the home page (plus the pantry or שירות when they changed), never the whole app.

## Meal ingredients go on the list only after one confirm (Edo, 2026-12-17, #1092, option A)
- Rule 8 applies to meals: a saved dish never puts anything on the shopping list by itself.
- The meal page's "קניות" section lists every ingredient with a checkbox. Missing ones are ticked up front,
  ingredients in stock are not; a person changes the ticks. Under the section one full-width button,
  "הוספה לרשימה (n)", sends the ticked ones (grouped "לארוחת <name>" as before). Then a link "ברשימה (n) ←"
  opens the list.
- After that, a new dish, new guests or a changed pantry show new missing lines as ticked suggestions with
  the same button. Lines already on the list stay. Unticking a sent line takes it off the list.
- Dishes added from Claude follow the same rule: their ingredients wait on the meal page.

## Meals list status (Edo, 2026-12-16, #784)
- A meal row's status ("7 לקנות") is rose text in the small line, no border, so it doesn't look like a button.
  "אין מנות" is not shown on the list (an empty meal needs no tag). "הכול מוכן" is plain small text.

## A meal that is over (Edo, 2026-12-16, #1062, option A)
- The page of a past meal shows "כמה עלתה" at the top (the cost, and the form to set it), then the dishes as plain
  text. It hides the prep, house and shopping sections and the dish forms. "עריכה" stays.

## Meal dishes: edit in place, undo instead of asking (Edo, 2026-12-16, #1032, option A)
- A tap on a dish in the meal page opens it for editing right there (name, ingredients, שמירה, ביטול).
- Removing a dish and deleting a meal do not ask first. Both show the same dark toast as the pantry
  ("הוסרה: <מנה>" / "נמחקה: <ארוחה>") with "ביטול" for 10 seconds; one tap brings it back, in its place.
  A deleted meal's toast shows on the meals list.

## Shopping list refresh (Edo, 2026-12-16, #778)
- While the קניות tab is open and in focus, the list looks again quietly every 10 seconds, so the other
  phone's ticks show up. About 6 requests a minute only during shopping; no new infrastructure.
- It pauses when the app is in the background, while the finish sheet, the save offer or the add box is in
  use, and for one round after a tick on this phone. The pantry page does not poll.

## Recent chips on the shopping list (Edo, 2026-12-16, #1061, option A)
- "קנינו לאחרונה" and its chips show only while the add box is focused, and always when the list is empty.
  Otherwise the list starts right under the add box. A chip still puts the item back in one tap.

## Shopping refresh scope (Edo, 2026-12-16, #779)
- A tick refreshes only the shopping page. Adding, undo and finishing refresh only the pages that show the
  change (shopping, pantry, home, and expenses for finish and undo), never the whole app.

## Shopping list amounts (Edo, 2026-12-16, #782)
- An amount shows only when it is not a single unit: "מלפפונים 1 ק״ג" and "ביצים ×6" stay, "לחם ×1" is just
  "לחם". "העתקה כטקסט" follows the same rule (no "×1").

## Shopping trip expense title (Edo, 2026-12-16, #781)
- "סיימנו קניות" titles the expense "<store>: <first 3 names> ועוד N", e.g. "שופרסל: לחם, קוטג׳, אורז ועוד 2".
  Without a store: "קניות: לחם, קוטג׳, אורז". At most 120 characters. Not "קניות: 3 פריטים".

## Background loading (Edo, 2026-12-16, #707)
- The home tab loads the home screen in full (with its numbers) only when a finger touches the tab,
  not in the background on every screen.
- An action (tick a task, a chore, a pantry item) refreshes only the page the person is on. Other pages
  load fresh when opened. Saves phone data and Firestore reads.

## Claude connector (MCP) (Edo, 2026-12-17, #1201)
- The smart work (planning a meal, finding recipes, turning them into tasks and a shopping list) happens in
  Claude, on Edo's own subscription, not inside the app. The app holds the data and the actions and makes no
  AI calls for this. It exposes them as an MCP server at `/api/mcp`, added in Claude as a custom connector.
- Sign-in is the app's own: the same Google login and allowlist, then a consent screen ("חיבור Claude",
  "לאשר" / "לא עכשיו"). Nothing is reachable without it. Either of the two can connect their own Claude.
- First tools (#1203): read the shopping list, pantry, meals, today's chores and stores; add to the list,
  set a pantry amount or state, add a pantry item, plan a meal, add dishes (their ingredients wait on
  the meal page for "הוספה לרשימה", #1092) and meal tasks. A change made from Claude shows in the app at once. Not exposed:
  bank data and expenses, smart home, deletes, unless Edo asks.

## Priorities (2026-12-07; voice input dropped 2026-12-12)
Now: smart home; notifications (no Friday summary);
house book (warranties, technicians, maintenance); bills; settings both can do.
Not now: price memory, hosting mode.

## Privacy
The repo is public. Real house data (floor plan, safe room, device IPs/MACs, Wi-Fi
readings) never goes in git. Tests use a made-up house. (2026-12-07)
