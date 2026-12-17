import { describe, expect, it } from "vitest";
import {
  assemble,
  deckId,
  fields,
  FILL_PER_RUN,
  fresh,
  gains,
  heading,
  message,
  mockHtml,
  newSections,
  nextSeen,
  oldDecks,
  options,
  parseProposal,
  kind,
  plan,
  route,
  shotNames,
  sources,
  withShots,
} from "./decision-deck.mjs";

const FULL = `Chore delete asks a confirm; pantry and projects use an undo toast.

**Why:** Deleting a chore by mistake loses its history.
It is the only delete with a confirm.
**Who gains:** both
**Based on:**
- [Material undo snackbar](https://m3.material.io/components/snackbar) - undo instead of confirm
- https://www.nngroup.com/articles/confirmation-dialog/
- our pantry delete
**Options:**
- A: Undo toast for 5 seconds (recommended)
- B: Keep the confirm, but name the chore
- C. Leave as is
**Picture:**
Route: /chores/all
Mock target: main ul
\`\`\`html
<li>Toast <b>בוטל</b></li>
<script>alert(1)</script>
\`\`\`
**How to tell it worked:** no "I deleted it by mistake" feedback.`;

const issue = (number, labels, body = FULL, extra = {}) => ({
  number,
  title: `Issue ${number}`,
  body,
  labels: labels.map((name) => ({ name })),
  url: `https://github.com/x/y/issues/${number}`,
  author: { login: "app/claude" },
  ...extra,
});

describe("heading", () => {
  it.each([
    ["**Why:** text", ["why", "text"]],
    ["**Why**: text", ["why", "text"]],
    ["Why: text", ["why", "text"]],
    ["## Based on", ["basedOn", ""]],
    ["### **Options**", ["options", ""]],
    ["How to tell it worked: less taps", ["howToTell", "less taps"]],
    ["Route: /chores", ["route", "/chores"]],
    ["Note: something", null],
    ["- A: option", null],
    ["plain text", null],
  ])("%s", (line, want) => expect(heading(line)).toEqual(want));
});

describe("fields", () => {
  it("splits known fields and keeps fenced blocks whole", () => {
    const f = fields("intro\r\n**Why:** a\nb\n**Picture:**\n```html\nWhy: not a heading\n```\n## Rule\n2");
    expect(f.why).toBe("a\nb");
    expect(f.picture).toBe("```html\nWhy: not a heading\n```");
    expect(f.rule).toBe("2");
    expect(fields(undefined)).toEqual({});
  });
});

describe("options", () => {
  it("numbers them A, B, C and finds the recommendation", () => {
    expect(options("- A: one (recommended)\n- Option B) two\n1. **Three**: words\n* four - recommended\n- Recommended: five\ntext")).toEqual([
      { key: "A", text: "one", recommended: true },
      { key: "B", text: "two", recommended: false },
      { key: "C", text: "Three: words", recommended: false },
      { key: "D", text: "four", recommended: true },
      { key: "E", text: "five", recommended: true },
    ]);
    expect(options("- Add a toast **recommended**\n- A pinned row (מומלץ)")).toEqual([
      { key: "A", text: "Add a toast", recommended: true },
      { key: "B", text: "A pinned row", recommended: true },
    ]);
    expect(options(undefined)).toEqual([]);
  });
});

describe("sources", () => {
  it("keeps names and links", () => {
    expect(sources("- [Todoist](https://todoist.com/a) - quick add\n- [Bare](https://b.com)\n- see https://x.com/y here\n- https://z.com\n- our own app")).toEqual([
      { text: "Todoist: quick add", url: "https://todoist.com/a" },
      { text: "Bare", url: "https://b.com" },
      { text: "see  here", url: "https://x.com/y" },
      { text: "https://z.com", url: "https://z.com" },
      { text: "our own app" },
    ]);
  });
});

describe("gains", () => {
  it.each([
    ["both", "both"],
    ["Edo and Dafna", "both"],
    ["שניהם", "both"],
    ["Edo", "edo"],
    ["Dafna, who shops", "dafna"],
    ["edoardo", null],
    [undefined, null],
  ])("%s -> %s", (text, want) => expect(gains(text)).toBe(want));
});

describe("pictures", () => {
  it("takes the html mock without scripts", () => {
    expect(mockHtml("```html\n<p>a</p><script>x</script>\n```")).toBe("<p>a</p>");
    expect(mockHtml("no mock")).toBe("");
    expect(mockHtml(undefined)).toBe("");
  });

  it("finds the route in its own field or in the picture", () => {
    expect(route({ route: "/chores/all extra" })).toBe("/chores/all");
    expect(route({ route: "chores", picture: "route: /inventory" })).toBe("/inventory");
    expect(route({})).toBeNull();
  });
});

describe("parseProposal", () => {
  it("makes a full section", () => {
    const s = parseProposal(issue(738, ["ux", "proposal"]));
    expect(s).toMatchObject({
      issue: 738,
      title: "Issue 738",
      why: "Deleting a chore by mistake loses its history.\nIt is the only delete with a confirm.",
      gains: "both",
      route: "/chores/all",
      mock: { target: "main ul", html: "<li>Toast <b>בוטל</b></li>" },
      howToTell: 'no "I deleted it by mistake" feedback.',
      rule: undefined,
      kind: "ux",
    });
    expect(s.options.map((o) => o.key)).toEqual(["A", "B", "C"]);
    expect(s.basedOn).toHaveLength(3);
  });

  it("allows no picture for a change nobody sees, and reads the rule", () => {
    const body = FULL.replace(/\*\*Picture:\*\*[\s\S]*?```\n```\n|\*\*Picture:\*\*[\s\S]*```\n/, "**Picture:** none (no visible change)\n") + "\n**Rule:** rule 2";
    const s = parseProposal(issue(1, ["dev"], body));
    expect(s.route).toBeUndefined();
    expect(s.mock).toBeUndefined();
    expect(s.rule).toBe(2);
    expect(s.kind).toBe("dev");
  });

  it("takes its type from the labels", () => {
    expect(kind(issue(1, ["proposal", "dev", "design"]))).toBe("design");
    expect(kind(issue(1, ["proposal", "ux"]))).toBe("ux");
    expect(kind(issue(1, ["proposal"]))).toBe("other");
    expect(kind({ labels: ["dev"] })).toBe("dev");
    expect(kind({})).toBe("other");
  });

  it("takes the Hebrew deck title when there is one", () => {
    expect(parseProposal(issue(1, ["ux"], `**Title:** ביטול במקום אישור\n${FULL}`)).title).toBe("ביטול במקום אישור");
  });

  it("defaults the mock target to main", () => {
    const s = parseProposal(issue(1, ["ux"], FULL.replace("Mock target: main ul\n", "")));
    expect(s.mock.target).toBe("main");
  });

  it("names what is missing", () => {
    expect(parseProposal(issue(1, ["ux"], "just a title"))).toEqual({
      missing: ["why", "who gains", "based on (with links)", "options (2 or more)", "picture (route + mock)"],
    });
    expect(parseProposal(issue(1, ["ux"], FULL.replace(/ \(recommended\)/, "")))).toEqual({ missing: ["a recommended option"] });
    expect(parseProposal(issue(1, ["ux"], FULL.replace("**Who gains:** both", "")))).toEqual({ missing: ["who gains"] });
  });

  it("takes who gains from the why line when there is no field", () => {
    const body = FULL.replace("**Who gains:** both\n", "").replace("loses its history.", "loses its history for Dafna.");
    expect(parseProposal(issue(1, ["ux"], body)).gains).toBe("dafna");
  });
});

describe("deck", () => {
  const now = new Date("2026-12-12T23:30:00Z"); // already the 13th in Israel

  it("dates the deck in Israel", () => expect(deckId(now)).toBe("2026-12-13"));

  it("plans: something new, and what the agent fills (oldest first, capped)", () => {
    const many = Array.from({ length: FILL_PER_RUN + 2 }, (_, i) => issue(100 + i, ["ux"], "bare"));
    const p = plan([issue(5, ["ux"]), ...many, issue(9, ["qa"])], { 5: "2026-12-01" });
    expect(p.send).toBe(true);
    expect(p.needs).toEqual(many.slice(0, FILL_PER_RUN).map((i) => i.number));
    expect(plan([issue(5, ["ux"])], { 5: "2026-12-01" })).toEqual({ send: false, needs: [] });
    expect(fresh([issue(5, ["ux"]), issue(6, ["ux"])], { 5: "x" }).map((i) => i.number)).toEqual([6]);
  });

  it("assembles sections and shots; incomplete ones wait", () => {
    const noPic = FULL.replace(/\*\*Picture:\*\*[\s\S]*```\n/, "**Picture:** none\n");
    const { deck, shots } = assemble([issue(7, ["ux"]), issue(8, ["ux"], "bare"), issue(9, ["dev"], noPic), issue(10, ["qa"])], now);
    expect(deck).toMatchObject({ version: 1, id: "2026-12-13", createdAt: now.toISOString(), waiting: 1 });
    expect(deck.sections.map((s) => [s.issue, s.picture])).toEqual([[7, true], [9, false]]);
    expect(deck.sections[0].mock).toBeUndefined();
    expect(shots).toEqual([{ issue: 7, route: "/chores/all", target: "main ul", html: "<li>Toast <b>בוטל</b></li>" }]);
  });

  it("adds the screenshots that were taken", () => {
    const deck = { id: "d", sections: [{ issue: 7, picture: true }, { issue: 8, picture: true }, { issue: 9, picture: false }] };
    const has = (n) => n !== shotNames(8).mock;
    expect(withShots(deck, has).sections).toEqual([
      { issue: 7, today: "7-today.png", mock: "7-mock.png" },
      { issue: 8, today: "8-today.png" },
      { issue: 9 },
    ]);
  });

  it("keeps track of what earlier decks showed", () => {
    const deck = { id: "2026-12-13", sections: [{ issue: 7 }, { issue: 8 }] };
    expect(newSections(deck, { 7: "2026-12-10" }).map((s) => s.issue)).toEqual([8]);
    expect(nextSeen({ 7: "2026-12-10", 3: "2026-12-01" }, deck, [7, 8])).toEqual({ 7: "2026-12-10", 8: "2026-12-13" });
  });

  it("prunes decks older than 30 days", () => {
    expect(oldDecks(["2026-11-12", "2026-11-13", "2026-12-12", "seen.json"], now)).toEqual(["2026-11-12"]);
  });

  it("writes one short message with the link", () => {
    const deck = (n) => ({ sections: Array.from({ length: n }, (_, i) => ({ issue: i })) });
    expect(message(deck(1), 1, "https://app")).toBe("החלטה אחת על האפליקציה מחכה לך\nhttps://app/settings/decisions");
    expect(message(deck(5), 2, "https://app")).toBe("5 החלטות על האפליקציה מחכות לך (2 חדשות)\nhttps://app/settings/decisions");
  });
});
