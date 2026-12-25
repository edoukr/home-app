import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  buildStarted,
  DECIDE_ERRORS,
  DECK_RAW,
  decide,
  deckBase,
  filterChoices,
  filterQuery,
  isFinal,
  kindOf,
  matches,
  parseFilter,
  placeOf,
  statusOf,
  loadDeck,
  loadPicks,
  openText,
  parseDeck,
  pickText,
  type Deck,
  type Pick,
} from "@/lib/deck";

const BASE = "http://deck.test";
const env = { DECK_BASE_URL: `${BASE}/`, GITHUB_DISPATCH_TOKEN: "ghp_x", GITHUB_API_BASE: "http://gh.test" };

const section = (issue: number, extra: Record<string, unknown> = {}) => ({
  issue,
  title: "ביטול במקום אישור",
  url: `https://github.com/edoukr/home-app/issues/${issue}`,
  why: "מחיקה בטעות מוחקת היסטוריה",
  gains: "both",
  basedOn: [{ text: "Material", url: "https://m3.material.io/x" }, { text: "שלנו", url: "javascript:alert(1)" }, { text: "" }],
  options: [
    { key: "A", text: "ביטול ל-5 שניות", recommended: true },
    { key: "B", text: "להשאיר אישור" },
    { key: "Z", text: "bad key" },
  ],
  howToTell: "פחות טעויות",
  rule: 2,
  route: "/chores/all",
  today: `${issue}-today.png`,
  mock: `${issue}-mock.png`,
  ...extra,
});
const RAW = { id: "2026-12-13", createdAt: "2026-12-13T05:00:00.000Z", waiting: 2, sections: [section(738), section(5, { options: [] })] };

function server(files: Record<string, unknown>, dispatchStatus = 204, issue: unknown = { labels: [{ name: "ux" }] }) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("http://gh.test") && url.includes("/issues/")) {
      if (issue instanceof Error) throw issue;
      return typeof issue === "number" ? new Response("x", { status: issue }) : new Response(JSON.stringify(issue), { status: 200 });
    }
    if (url.startsWith("http://gh.test")) return new Response(null, { status: dispatchStatus });
    const path = url.replace(BASE, "");
    if (!(path in files)) return new Response("no", { status: 404 });
    const body = files[path];
    if (body instanceof Error) throw body;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: init ? 200 : 200 });
  });
}
const files = { "/latest.json": { id: "2026-12-13" }, "/decks/2026-12-13/deck.json": RAW };

describe("deckBase", () => {
  it("reads the branch from GitHub unless told otherwise", () => {
    expect(deckBase({})).toBe(DECK_RAW);
    expect(deckBase({ DECK_BASE_URL: "unset" })).toBe(DECK_RAW);
    expect(deckBase({ DECK_BASE_URL: "http://x//" })).toBe("http://x");
  });
});

describe("parseDeck", () => {
  it("keeps only safe, complete sections", () => {
    const deck = parseDeck(RAW, BASE)!;
    expect(deck.id).toBe("2026-12-13");
    expect(deck.waiting).toBe(2);
    expect(deck.sections).toHaveLength(1);
    const s = deck.sections[0];
    expect(s.basedOn).toEqual([{ text: "Material", url: "https://m3.material.io/x" }, { text: "שלנו" }]);
    expect(s.options.map((o) => [o.key, o.recommended])).toEqual([["A", true], ["B", false]]);
    expect(s.today).toBe(`${BASE}/decks/2026-12-13/738-today.png`);
    expect(s.mock).toBe(`${BASE}/decks/2026-12-13/738-mock.png`);
    expect(s).toMatchObject({ rule: 2, route: "/chores/all", howToTell: "פחות טעויות", gains: "both" });
    expect(s.kind).toBeUndefined();
    expect(parseDeck({ id: "2026-12-13", sections: [section(1, { kind: "ux" }), section(2, { kind: "bug" })] }, BASE)!.sections.map((x) => x.kind)).toEqual([
      "ux",
      undefined,
    ]);
  });

  it("drops what it can't trust", () => {
    const s = parseDeck(
      { id: "2026-12-13", sections: [section(7, { today: "../x.png", mock: "8-mock.png", rule: 0, route: "chores", howToTell: " " })] },
      BASE,
    )!.sections[0];
    expect(s.today).toBeUndefined();
    expect(s.mock).toBeUndefined();
    expect(s.rule).toBeUndefined();
    expect(s.route).toBeUndefined();
    expect(s.howToTell).toBeUndefined();
    expect(parseDeck({ id: "2026-12-13", sections: [] }, BASE)).toEqual({ id: "2026-12-13", createdAt: "", waiting: 0, sections: [] });
  });

  it.each([
    [{ ...section(1), issue: 0 }],
    [{ ...section(1), issue: "1" }],
    [{ ...section(1), title: "" }],
    [{ ...section(1), why: undefined }],
    [{ ...section(1), url: "ftp://x" }],
    [{ ...section(1), gains: "me" }],
    [{ ...section(1), options: "A" }],
    [{ ...section(1), options: [null, { key: "A", text: "x" }] }],
    [null],
  ])("drops a broken section %#", (bad) => {
    expect(parseDeck({ id: "2026-12-13", sections: [bad] }, BASE)!.sections).toEqual([]);
  });

  it("keeps a section with no sources", () => {
    expect(parseDeck({ id: "2026-12-13", sections: [{ ...section(1), basedOn: undefined }] }, BASE)!.sections[0].basedOn).toEqual([]);
  });

  it("refuses something that is not a deck", () => {
    expect(parseDeck(null, BASE)).toBeNull();
    expect(parseDeck({ id: "today", sections: [] }, BASE)).toBeNull();
    expect(parseDeck({ id: "2026-12-13" }, BASE)).toBeNull();
  });
});

describe("loadDeck", () => {
  it("loads the latest deck", async () => {
    const res = await loadDeck(env, server(files));
    expect(res.status).toBe("ok");
    expect(res.status === "ok" && res.deck.sections[0].issue).toBe(738);
  });

  it("says when there was never a deck", async () => {
    expect(await loadDeck(env, server({}))).toEqual({ status: "none" });
  });

  it.each([
    [{ "/latest.json": new Error("down") }],
    [{ "/latest.json": { id: "../x" } }],
    [{ "/latest.json": null }],
    [{ "/latest.json": { id: "2026-12-13" } }],
    [{ "/latest.json": { id: "2026-12-13" }, "/decks/2026-12-13/deck.json": { id: "x" } }],
    [{ "/latest.json": "not json" }],
  ])("fails softly %#", async (f) => {
    expect(await loadDeck(env, server(f as Record<string, unknown>))).toEqual({ status: "error" });
  });

  it("fails softly on a server error", async () => {
    const fetchFn = vi.fn(async () => new Response("x", { status: 500 }));
    expect(await loadDeck(env, fetchFn)).toEqual({ status: "error" });
  });
});

describe("texts", () => {
  const deck = parseDeck({ id: "2026-12-13", sections: [section(1), section(2), section(3)] }, BASE) as Deck;
  const p = (issue: number, pick: Pick["pick"], option?: string): Pick => ({ id: "x", deck: deck.id, issue, pick, option, at: "", by: "" });

  it("counts what is still open", () => {
    expect(openText(deck, {})).toBe("3 מחכות להחלטה");
    expect(openText(deck, { 1: p(1, "option", "A"), 2: p(2, "later") })).toBe("אחת מחכה להחלטה");
    expect(openText(deck, { 1: p(1, "later") })).toBe("2 מחכות להחלטה");
    expect(openText(deck, { 1: p(1, "later"), 2: p(2, "later"), 3: p(3, "no") })).toBe("אין מחכות להחלטה");
    expect(openText(deck, { 1: p(1, "option", "A"), 2: p(2, "no") })).toBe("אחת מחכה להחלטה");
    expect(openText(deck, { 1: p(1, "no"), 2: p(2, "no"), 3: p(3, "option", "B") })).toBe("הכול הוחלט");
  });

  it("says what was picked", () => {
    const s = deck.sections[0];
    expect(pickText(s, undefined)).toBe("");
    expect(pickText(s, p(1, "no"))).toBe("נסגר. לא נבנה.");
    expect(pickText(s, p(1, "later"))).toBe("נשאר לחבילה הבאה");
    expect(pickText(s, p(1, "option", "A"))).toBe("נבחרה אפשרות א: ביטול ל-5 שניות. נכנס לתור הבנייה.");
    expect(pickText(s, p(1, "option", "Q"))).toBe("נבחרה אפשרות . נכנס לתור הבנייה.");
    expect(pickText(s, p(1, "option"))).toBe("נבחרה אפשרות . נכנס לתור הבנייה.");
    expect(pickText(s, p(1, "text"))).toBe("נשלחה תשובה במילים. נכנס לתור הבנייה.");
    expect(isFinal(p(1, "text"))).toBe(true);
    expect(isFinal(p(1, "later"))).toBe(false);
    expect(isFinal(undefined)).toBe(false);
  });
});

describe("filters", () => {
  const deck = parseDeck(
    {
      id: "2026-12-13",
      sections: [
        section(1, { kind: "design", route: "/" }),
        section(2, { kind: "ux", route: "/expenses/new" }),
        section(3, { kind: "dev", route: undefined }),
        section(4, { route: "/inventory" }),
        section(5, { kind: "ux", route: "/meals" }),
        section(6, { route: "/chores/all" }),
        section(7, { route: "/smart-home" }),
        section(8, { route: "/settings/decisions" }),
        section(9, { route: "/somewhere" }),
      ],
    },
    BASE,
  ) as Deck;
  const p = (issue: number, pick: Pick["pick"]): Pick => ({ id: "x", deck: deck.id, issue, pick, at: "", by: "" });
  const [s1, s2, s3, s4, s5] = deck.sections;

  it("sorts each proposal by status, type and page", () => {
    expect([undefined, p(1, "later"), p(1, "no"), p(1, "option"), p(1, "text")].map((x) => statusOf(x))).toEqual([
      "open",
      "later",
      "no",
      "decided",
      "decided",
    ]);
    expect(deck.sections.map(placeOf)).toEqual(["home", "office", "none", "kitchen", "kitchen", "service", "smart", "settings", "other"]);
    expect([s1, s2, s3, s4].map(kindOf)).toEqual(["design", "ux", "dev", "other"]);
  });

  it("reads and writes the filter in the address", () => {
    expect(parseFilter({})).toEqual({ status: "open" });
    expect(parseFilter({ status: "decided", kind: "ux", page: "kitchen" })).toEqual({ status: "decided", kind: "ux", place: "kitchen" });
    expect(parseFilter({ status: ["no", "open"], kind: "bug", page: "../x" })).toEqual({ status: "no" });
    expect(filterQuery({ status: "open" })).toBe("");
    expect(filterQuery({ status: "later", kind: "dev", place: "none" })).toBe("?status=later&kind=dev&page=none");
  });

  it("matches on every part of the filter", () => {
    expect(matches(s2, undefined, { status: "open" })).toBe(true);
    expect(matches(s2, p(2, "option"), { status: "open" })).toBe(false);
    expect(matches(s2, p(2, "option"), { status: "decided", kind: "ux", place: "office" })).toBe(true);
    expect(matches(s2, undefined, { status: "open", kind: "dev" })).toBe(false);
    expect(matches(s2, undefined, { status: "open", place: "kitchen" })).toBe(false);
  });

  it("offers only the types and pages there are", () => {
    const picks = { 1: p(1, "option"), 2: p(2, "no"), 3: p(3, "no") };
    const open = filterChoices(deck, picks, { status: "open" });
    expect(open.kinds).toEqual(["ux", "other"]);
    expect(open.places).toEqual(["kitchen", "service", "smart", "settings", "other"]);
    // A chosen value stays even when nothing matches it now.
    expect(filterChoices(deck, picks, { status: "open", kind: "design", place: "home" })).toMatchObject({
      kinds: ["design", "ux", "other"],
      places: ["home", "kitchen", "service", "smart", "settings", "other"],
    });
    // One value is no choice.
    expect(filterChoices(deck, picks, { status: "no" })).toEqual({ kinds: ["ux", "dev"], places: ["office", "none"] });
    expect(filterChoices(deck, picks, { status: "decided" })).toEqual({ kinds: [], places: [] });
    expect(filterChoices(deck, picks, { status: "later" })).toEqual({ kinds: [], places: [] });
    expect(s5.kind).toBe("ux");
  });
});

describe("decide", () => {
  const now = new Date("2026-12-13T08:00:00Z");
  const input = { deck: "2026-12-13", issue: 738, pick: "option", option: "A" };

  it("sends an option to the build queue and remembers it", async () => {
    const db = createMemoryDb();
    const fetchFn = server(files);
    expect(await decide(db, "e@x.com", input, env, fetchFn, now)).toEqual({ ok: true });
    const call = fetchFn.mock.calls.find(([u]) => u.startsWith("http://gh.test"))!;
    expect(call[0]).toBe("http://gh.test/repos/edoukr/home-app/actions/workflows/build-queue.yml/dispatches");
    const body = JSON.parse(String(call[1]!.body));
    expect(body.ref).toBe("main");
    expect(JSON.parse(body.inputs.decision)).toEqual({ issue: 738, pick: "option", option: "A. ביטול ל-5 שניות", rule: 2, deck: "2026-12-13" });
    const picks = await loadPicks(db, "2026-12-13");
    expect(picks[738]).toMatchObject({ pick: "option", option: "A", by: "e@x.com", at: now.toISOString() });
    expect(await loadPicks(db, "2026-12-14")).toEqual({});

    // The same tap again changes nothing.
    const dispatches = () => fetchFn.mock.calls.filter(([u]) => u.endsWith("/dispatches")).length;
    expect(await decide(db, "e@x.com", input, env, fetchFn, now)).toEqual({ ok: true });
    expect(dispatches()).toBe(1);
  });

  it("lets a decision change until the build starts", async () => {
    const db = createMemoryDb();
    const fetchFn = server(files);
    await decide(db, "e", input, env, fetchFn, now);
    expect(await decide(db, "e", { ...input, option: "B" }, env, fetchFn, now)).toEqual({ ok: true });
    expect(await decide(db, "e", { ...input, pick: "later" }, env, fetchFn, now)).toEqual({ ok: true });
    const sent = fetchFn.mock.calls
      .filter(([u]) => u.endsWith("/dispatches"))
      .map(([, init]) => JSON.parse(JSON.parse(String(init!.body)).inputs.decision).pick);
    expect(sent).toEqual(["option", "option", "later"]);
    expect((await loadPicks(db, "2026-12-13"))[738].pick).toBe("later");

    const started = createMemoryDb();
    await decide(started, "e", input, env, fetchFn, now);
    for (const labels of [[{ name: "agent:build" }], ["agent:build"]]) {
      expect(await decide(started, "e", { ...input, pick: "no" }, env, server(files, 204, { labels }), now)).toEqual({
        ok: false,
        error: DECIDE_ERRORS.started,
      });
    }
    for (const bad of [500, new Error("down")]) {
      expect(await decide(started, "e", { ...input, pick: "no" }, env, server(files, 204, bad), now)).toEqual({
        ok: false,
        error: DECIDE_ERRORS.failed,
      });
    }
    expect((await loadPicks(started, "2026-12-13"))[738]).toMatchObject({ pick: "option", option: "A" });
  });

  it("sends an answer in words like an option", async () => {
    const db = createMemoryDb();
    const fetchFn = server(files);
    const words = { ...input, pick: "text", option: "A", text: "  אפשרות א, אבל 5 שניות\r\nולא 10  " };
    expect(await decide(db, "e@x.com", words, env, fetchFn, now)).toEqual({ ok: true });
    const decisions = () =>
      fetchFn.mock.calls.filter(([u]) => u.endsWith("/dispatches")).map(([, init]) => JSON.parse(JSON.parse(String(init!.body)).inputs.decision));
    expect(decisions()).toEqual([{ issue: 738, pick: "text", text: "אפשרות א, אבל 5 שניות\nולא 10", rule: 2, deck: "2026-12-13" }]);
    expect((await loadPicks(db, "2026-12-13"))[738]).toMatchObject({ pick: "text", text: "אפשרות א, אבל 5 שניות\nולא 10" });
    expect((await loadPicks(db, "2026-12-13"))[738].option).toBeUndefined();

    // The same words again change nothing; new words are a new decision.
    await decide(db, "e@x.com", words, env, fetchFn, now);
    expect(decisions()).toHaveLength(1);
    await decide(db, "e@x.com", { ...words, text: "x".repeat(1500) }, env, fetchFn, now);
    expect(decisions()[1].text).toHaveLength(1000);

    for (const text of [undefined, "", "   "]) {
      expect(await decide(createMemoryDb(), "e", { ...input, pick: "text", text }, env, fetchFn, now)).toEqual({ ok: false, error: DECIDE_ERRORS.empty });
    }
  });

  it("reads the build state without a token too", async () => {
    const urls: string[] = [];
    const fetchFn = async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({}), { status: 200 });
    };
    expect(await buildStarted({}, fetchFn, 7)).toBe(false);
    expect(urls).toEqual(["https://api.github.com/repos/edoukr/home-app/issues/7"]);
  });


  it("closes on no; later stays here and can change", async () => {
    const db = createMemoryDb();
    const noRule = { "/latest.json": { id: "2026-12-13" }, "/decks/2026-12-13/deck.json": { id: "2026-12-13", sections: [section(9, { rule: undefined })] } };
    const fetchFn = server(noRule);
    expect(await decide(db, "e@x.com", { deck: "2026-12-13", issue: 9, pick: "later" }, env, fetchFn, now)).toEqual({ ok: true });
    expect(fetchFn.mock.calls.some(([u]) => u.startsWith("http://gh.test"))).toBe(false);
    expect(await decide(db, "e@x.com", { deck: "2026-12-13", issue: 9, pick: "no", option: "A" }, env, fetchFn, now)).toEqual({ ok: true });
    const call = fetchFn.mock.calls.find(([u]) => u.startsWith("http://gh.test"))!;
    expect(JSON.parse(JSON.parse(String(call[1]!.body)).inputs.decision)).toEqual({ issue: 9, pick: "no", deck: "2026-12-13" });
    expect((await loadPicks(db, "2026-12-13"))[9]).toMatchObject({ pick: "no" });
    expect((await loadPicks(db, "2026-12-13"))[9].option).toBeUndefined();
  });

  it("refuses what is not in the live deck", async () => {
    const db = createMemoryDb();
    const fetchFn = server(files);
    expect(await decide(db, "e", { ...input, deck: "2026-12-12" }, env, fetchFn)).toEqual({ ok: false, error: DECIDE_ERRORS.gone });
    expect(await decide(db, "e", { ...input, issue: 1 }, env, fetchFn)).toEqual({ ok: false, error: DECIDE_ERRORS.gone });
    expect(await decide(db, "e", { ...input, pick: "yes" }, env, fetchFn)).toEqual({ ok: false, error: DECIDE_ERRORS.failed });
    expect(await decide(db, "e", { ...input, option: "C" }, env, fetchFn)).toEqual({ ok: false, error: DECIDE_ERRORS.failed });
    expect(await decide(db, "e", input, env, server({}))).toEqual({ ok: false, error: DECIDE_ERRORS.failed });
  });

  it("keeps nothing when GitHub does not take it", async () => {
    for (const [e, f] of [
      [env, server(files, 500)],
      [{ ...env, GITHUB_DISPATCH_TOKEN: "unset" }, server(files)],
      [{ DECK_BASE_URL: BASE, GITHUB_DISPATCH_TOKEN: "t" }, vi.fn(async (url: string) => {
        if (url.startsWith("https://api.github.com")) throw new Error("down");
        return server(files)(url);
      })],
    ] as const) {
      const db = createMemoryDb();
      expect(await decide(db, "e", input, e, f)).toEqual({ ok: false, error: DECIDE_ERRORS.failed });
      expect(await loadPicks(db, "2026-12-13")).toEqual({});
    }
  });

  it("uses the real clock and fetch by default", async () => {
    const real = vi.spyOn(globalThis, "fetch").mockImplementation(server(files) as typeof fetch);
    const db = createMemoryDb();
    expect(await decide(db, "e", { ...input, pick: "later" }, env)).toEqual({ ok: true });
    expect((await loadDeck(env)).status).toBe("ok");
    real.mockRestore();
  });
});
