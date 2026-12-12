// A tiny fake RiseUp server for Playwright. Test-only.
//   GET  /api/external/transactions?cashflowMonth=YYYY-MM   (needs the e2e token)
//   POST /__reset?year=2019&shop=NAME   new transaction ids and dates in that year (shop: name of the first business; twin=1: a second row from the same shop)
//   POST /__expired?on=1|0    make the token look expired (401)
// It also fakes Google (OAuth, Gmail) and Gemini for the Gmail tests:
//   GET  /o/oauth2/v2/auth    -> redirects back with a code
//   POST /token, /revoke      OAuth token endpoint (refresh fails with invalid_grant after /__grant?bad=1)
//   GET  /gmail/v1/users/me/{profile,messages,messages/:id}
//   POST /v1/projects/...:generateContent   Gemini
//   POST /__voice?home=1   the next voice note turns the bedroom light off (already off: other specs see no change)
//   Home Assistant: see e2e/fake-ha.mjs
//   TMDB: see e2e/fake-tmdb.mjs
//   POST /__gmail?n=1&sender=a@b.com&pages=3   which mail Gmail has (pages: 60-day backfill pages of 2); GET /__state for what was seen
//   Decision deck: GET /deck/latest.json, /deck/decks/<id>/deck.json and its pictures; POST /__deck?id=YYYY-MM-DD
//   makes a new deck (fresh picks). Workflow dispatches (deck picks) are kept in /__state .dispatches
import http from "node:http";
import { handleHa } from "./fake-ha.mjs";
import { handleTmdb } from "./fake-tmdb.mjs";

const TOKEN = "e2e-token";
let generation = 0;
let year = 2019;
let shop = "סופר שכונתי";
let twin = false;
let expired = false;
let monitoring = true;
// /__voice?home=1: the next voice note is a smart-home command (bedroom light off), once.
let voiceHome = false;
let badGrant = false;
let mail = { n: "0", sender: "orders@shop-e2e.com", pages: 0 };
const seen = { authQuery: {}, revoked: 0, issues: [], dispatches: [] };
let deckId = "2026-12-13";
// A 1x1 PNG, enough for an <img>.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

function deck(id) {
  const section = (issue, title, extra) => ({
    issue,
    title,
    url: `https://github.com/edoukr/home-app/issues/${issue}`,
    why: "מחיקה בטעות מוחקת את כל ההיסטוריה של המטלה.",
    gains: "both",
    basedOn: [{ text: "Material Design: Snackbar", url: "https://m3.material.io/components/snackbar" }],
    options: [
      { key: "A", text: "הודעת ביטול ל-10 שניות, בלי אישור", recommended: true },
      { key: "B", text: "להשאיר את האישור, עם שם המטלה" },
    ],
    howToTell: "אין יותר מחיקות בטעות",
    ...extra,
  });
  return {
    version: 1,
    id,
    createdAt: `${id}T05:00:00.000Z`,
    waiting: 3,
    sections: [
      section(9001, "מחיקת מטלה: ביטול במקום אישור", { route: "/chores/all", today: "9001-today.png", mock: "9001-mock.png" }),
      section(9002, "שינוי כלל: שמות במטלות", { gains: "dafna", rule: 2 }),
      section(9003, "חיפוש במזווה למעלה", { gains: "edo" }),
    ],
  };
}

function transactions() {
  const base = (n, extra) => ({
    transactionId: `g${generation}-${n}`,
    transactionDate: `${year}-02-10T00:00:00.000Z`,
    isIncome: false,
    isExcluded: false,
    accountNickname: "ויזה",
    ...extra,
  });
  return [
    base("a", { businessName: shop, amount: 77.77, categoryLabel: "סופר" }),
    ...(twin ? [base("d", { businessName: shop, amount: 33.33, categoryLabel: "סופר" })] : []),
    base("b", { businessName: "מסעדה <b>x</b>", amount: 88.88, categoryLabel: "מסעדות" }),
    base("c", { businessName: "קפה", amount: 50, categoryLabel: "אחר", isInstallment: true, installmentNumber: 2, totalNumberOfInstallments: 6 }),
    base("income", { businessName: "משכורת", amount: 9000, isIncome: true }),
    base("excluded", { businessName: "העברה", amount: 300, isExcluded: true }),
  ];
}

function readForm(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(new URLSearchParams(data)));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === "/health") return send(200, { ok: true });
  if (await handleHa(req, res, url)) return;
  if (handleTmdb(req, res, url)) return;
  if (url.pathname === "/__reset") {
    generation += 1;
    year = Number(url.searchParams.get("year") ?? 2019);
    shop = url.searchParams.get("shop") ?? "סופר שכונתי";
    twin = url.searchParams.get("twin") === "1";
    return send(200, { generation });
  }
  if (url.pathname === "/__expired") {
    expired = url.searchParams.get("on") === "1";
    return send(200, { expired });
  }
  if (url.pathname === "/__grant") {
    badGrant = url.searchParams.get("bad") === "1";
    return send(200, { badGrant });
  }
  if (url.pathname === "/__gmail") {
    mail = {
      n: url.searchParams.get("n") ?? "0",
      sender: url.searchParams.get("sender") ?? mail.sender,
      pages: Number(url.searchParams.get("pages") ?? 0),
    };
    return send(200, mail);
  }
  if (url.pathname === "/__deck") {
    deckId = url.searchParams.get("id") ?? deckId;
    return send(200, { id: deckId });
  }
  if (url.pathname === "/deck/latest.json") return send(200, { id: deckId });
  const deckFile = /^\/deck\/decks\/(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(url.pathname);
  if (deckFile && deckFile[2] === "deck.json") return send(200, deck(deckFile[1]));
  if (deckFile && /^\d+-(today|mock)\.png$/.test(deckFile[2])) {
    res.writeHead(200, { "content-type": "image/png" });
    return res.end(PNG);
  }
  // An issue's labels: 9003 is already being built, so its deck pick can't change.
  const ghIssue = /^\/repos\/edoukr\/home-app\/issues\/(\d+)$/.exec(url.pathname);
  if (req.method === "GET" && ghIssue) {
    return send(200, { labels: ghIssue[1] === "9003" ? [{ name: "agent:build" }] : [{ name: "ux" }] });
  }
  if (req.method === "POST" && url.pathname === "/repos/edoukr/home-app/actions/workflows/build-queue.yml/dispatches") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.dispatches.push(JSON.parse(raw));
      res.writeHead(204);
      res.end();
    });
    return;
  }
  // Fake GitHub: feedback issues are kept in /__state .issues
  if (req.method === "POST" && url.pathname === "/repos/edoukr/home-app/issues") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.issues.push(JSON.parse(raw));
      send(201, { html_url: "https://github.com/edoukr/home-app/issues/1" });
    });
    return;
  }
  if (url.pathname === "/__state") return send(200, seen);
  if (url.pathname === "/o/oauth2/v2/auth") {
    seen.authQuery = Object.fromEntries(url.searchParams);
    const back = new URL(url.searchParams.get("redirect_uri"));
    back.searchParams.set("code", "fake-code");
    back.searchParams.set("state", url.searchParams.get("state"));
    res.writeHead(302, { location: back.toString() });
    return res.end();
  }
  if (url.pathname === "/token") {
    return readForm(req).then((form) => {
      if (form.get("grant_type") === "authorization_code") {
        return form.get("code") === "fake-code"
          ? send(200, { access_token: "fake-access", refresh_token: "fake-refresh", expires_in: 3600 })
          : send(400, { error: "invalid_grant" });
      }
      if (badGrant || form.get("refresh_token") !== "fake-refresh") return send(400, { error: "invalid_grant" });
      return send(200, { access_token: "fake-access", expires_in: 3600 });
    });
  }
  if (url.pathname === "/revoke") {
    seen.revoked += 1;
    return send(200, {});
  }
  if (url.pathname.startsWith("/gmail/v1/users/me/")) {
    if (req.headers.authorization !== "Bearer fake-access") return send(401, {});
    const what = url.pathname.slice("/gmail/v1/users/me/".length);
    if (what === "profile") return send(200, { emailAddress: "e2e.person@gmail.example" });
    if (what === "messages" && (url.searchParams.get("q") ?? "").includes("newer_than:60d")) {
      // Backfill: `mail.pages` pages of 2 mails each, newest first, paged by pageToken.
      const page = Number(url.searchParams.get("pageToken") ?? 0);
      if (page >= mail.pages) return send(200, {});
      const messages = [2, 1].map((i) => ({ id: `bf-${mail.n}-${page}-${i}` }));
      return send(200, page + 1 < mail.pages ? { messages, nextPageToken: String(page + 1) } : { messages });
    }
    if (what === "messages") return send(200, { messages: [{ id: `msg-${mail.n}` }] });
    if (what.startsWith("messages/")) {
      const id = what.slice("messages/".length);
      const text = "הזמנה מחנות\nחלב x2 ₪77.77\nסה״כ ₪77.77";
      return send(200, {
        id,
        internalDate: String(Date.now()),
        payload: {
          mimeType: "multipart/alternative",
          headers: [
            { name: "From", value: `Shop <${mail.sender}>` },
            { name: "Subject", value: "ההזמנה שלך" },
            { name: "Message-ID", value: `<${id}@shop-e2e.example>` },
          ],
          parts: [{ mimeType: "text/plain", body: { data: Buffer.from(text).toString("base64url") } }],
        },
      });
    }
  }
  if (req.method === "POST" && url.pathname.endsWith(":generateContent")) {
    // A recording (inline audio) is the voice note: "נגמר החלב ושילמתי 40 בשוק במזומן".
    let sent = "";
    for await (const chunk of req) sent += chunk;
    if (sent.includes("photo of a shopping receipt")) {
      // A receipt photo: store, date, total in shekels and lines.
      const receipt = {
        store: "שופרסל דיל",
        date: "2026-03-09",
        total: 87.4,
        items: [
          { name: "חלב תנובה 3%", quantity: 2, unit: "יח׳", price: 13.8 },
          { name: "במבה", quantity: 1, unit: "יח׳", price: 6.9 },
        ],
      };
      return send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(receipt) }] } }] });
    }
    if (sent.includes('"inlineData"') && voiceHome) {
      voiceHome = false;
      const voice = { items: [], expenses: [], home: [{ kind: "light.off", entity: "light.wiz_tunable_white_5b2620" }] };
      return send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(voice) }] } }] });
    }
    if (sent.includes('"inlineData"')) {
      const voice = { items: ["חלב", "לחם"], expenses: [{ amount: 40, category: "מכולת", note: "שוק, מזומן" }] };
      return send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(voice) }] } }] });
    }
    const order = { store: "סופר שכונתי", date: "2016-02-10", total: 7777, items: [{ name: "חלב", quantity: 2, unit: "", price: 7777 }] };
    return send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(order) }] } }] });
  }
  if (url.pathname === "/__voice") {
    voiceHome = url.searchParams.get("home") === "1";
    return send(200, { voiceHome });
  }
  // Fake Cloud Monitoring. /__monitoring?on=0 makes it answer 403.
  if (url.pathname === "/__monitoring") {
    monitoring = url.searchParams.get("on") !== "0";
    return send(200, { monitoring });
  }
  if (url.pathname.startsWith("/v3/projects/") && url.pathname.endsWith("/timeSeries")) {
    if (!monitoring) return send(403, { error: "denied" });
    const q = url.searchParams;
    const size = Number(q.get("aggregation.alignmentPeriod").replace("s", "")) * 1000;
    const start = Date.parse(q.get("interval.startTime"));
    const n = Math.round((Date.parse(q.get("interval.endTime")) - start) / size);
    const filter = q.get("filter");
    const reducer = q.get("aggregation.crossSeriesReducer");
    const points = Array.from({ length: n }, (_, i) => {
      const interval = { endTime: new Date(start + (i + 1) * size).toISOString() };
      if (reducer === "REDUCE_PERCENTILE_50") return { interval, value: { doubleValue: 85 } };
      if (reducer === "REDUCE_PERCENTILE_95") return { interval, value: { doubleValue: 1200 } };
      if (filter.includes("startup_latencies")) return { interval, value: { distributionValue: { count: i === 1 ? "2" : "0" } } };
      return { interval, value: { int64Value: filter.includes("5xx") ? (i === 0 ? "1" : "0") : "100" } };
    });
    return send(200, { timeSeries: [{ points: points.reverse() }] });
  }
  if (url.pathname === "/api/external/transactions") {
    if (expired || req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: "unauthorized" });
    return send(200, { transactions: transactions(), _meta: { source: "fake" } });
  }
  return send(404, {});
});

server.listen(3101);
