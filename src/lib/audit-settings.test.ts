import { describe, expect, it, vi } from "vitest";
import { COLLECTION, loadHistory, type AuditEvent } from "@/lib/audit";
import { logBudgets, logDays, logGmail, logRiseupAccount, logSetting, logStoreEdited, storeChanges } from "@/lib/audit-settings";
import { loadBudgets, saveBudgets } from "@/lib/budgets";
import { createMemoryDb } from "@/lib/db/memory";
import { disconnectAccount, saveAccount } from "@/lib/gmail-accounts";
import { saveDisplayName } from "@/lib/people";
import { saveRiseupOwner } from "@/lib/riseup-run";
import { DEFAULT_SETTINGS, resetSettings, saveSettings } from "@/lib/settings";
import { addStore, deleteStore, updateStore } from "@/lib/stores";

const A = "a@x.com";
const NOW = new Date("2026-12-05T10:00:00Z");
const events = async (db: ReturnType<typeof createMemoryDb>) => {
  const all = await db.repo<AuditEvent>(COLLECTION).list();
  return all.sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id));
};
const env = { AUTH_SECRET: "test-secret", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" };
const at = (s: number) => new Date(NOW.getTime() + s * 1000);

describe("logSetting", () => {
  it("writes a settings event", async () => {
    const db = createMemoryDb();
    await logSetting(db, A, "edit", "x", "תקציב", undefined, NOW);
    const [e] = await events(db);
    expect(e).toMatchObject({ section: "settings", action: "edit", actor: A, source: "ידני", changes: [] });
  });
  it("skips when nobody is known", async () => {
    const db = createMemoryDb();
    await logSetting(db, "", "edit", "x", "y");
    expect(await events(db)).toEqual([]);
  });
});

describe("budgets", () => {
  it("logs one event per changed category", async () => {
    const db = createMemoryDb();
    await logBudgets(db, A, { בית: 100000, רכב: 5000, אוכל: 3000 }, { בית: 120000, אוכל: 3000, בילויים: 2050 }, NOW);
    const list = await events(db);
    const by = (label: string) => list.find((e) => e.label === label)!;
    expect(list).toHaveLength(3);
    expect(by("תקציב · בית")).toMatchObject({ action: "edit", changes: [{ field: "budget", from: "₪1,000", to: "₪1,200" }] });
    expect(by("תקציב · רכב")).toMatchObject({ action: "delete", changes: [{ from: "₪50", to: "—" }] });
    expect(by("תקציב · בילויים")).toMatchObject({ action: "add", changes: [{ from: "—", to: "₪20.50" }] });
  });
  it("saveBudgets logs only with an actor, and nothing when unchanged", async () => {
    const db = createMemoryDb();
    await saveBudgets(db, { בית: "1000" });
    expect(await events(db)).toEqual([]);
    await saveBudgets(db, { בית: "1000" }, A, NOW);
    expect(await events(db)).toEqual([]);
    await saveBudgets(db, { בית: "1500" }, A, NOW);
    expect((await events(db)).map((e) => e.changes[0].to)).toEqual(["₪1,500"]);
    expect(await loadBudgets(db)).toEqual({ בית: 150000 });
  });
});

describe("stores", () => {
  const before = { name: "סופר", kind: "חנות", website: "", note: "", categories: ["אפייה"], isProjectDefault: false, senders: [] as string[] };
  it("lists only what changed", () => {
    expect(storeChanges(before, before)).toEqual([]);
    const changes = storeChanges(before, { name: "סופר 2", kind: "אונליין", website: "https://a.com/", note: "ח", categories: [], isProjectDefault: true, senders: ["@a.com"] });
    expect(changes.map((c) => c.field)).toEqual(["name", "kind", "website", "note", "categories", "projectDefault", "senders"]);
    expect(changes[4]).toEqual({ field: "categories", from: "אפייה", to: "—" });
    expect(changes[5]).toEqual({ field: "projectDefault", from: "לא", to: "כן" });
    expect(storeChanges({ ...before, isProjectDefault: true }, before)).toEqual([{ field: "projectDefault", from: "כן", to: "לא" }]);
    expect(storeChanges({ ...before, website: "https://a.com/", note: "ח" }, before).slice(0, 2).map((c) => c.to)).toEqual(["—", "—"]);
  });
  it("logEdited skips when nothing changed", async () => {
    const db = createMemoryDb();
    await logStoreEdited(db, A, "s1", before, before, NOW);
    expect(await events(db)).toEqual([]);
  });
  it("add, edit and delete are logged for the person who did it", async () => {
    const db = createMemoryDb();
    const added = await addStore(db, { name: "רמי", kind: "חנות", senders: "a@rami.com" }, NOW, A);
    if (!added.ok) throw new Error("add failed");
    await updateStore(db, added.store.id, { name: "רמי", kind: "חנות", senders: "a@rami.com, @rami.com" }, A, NOW);
    await updateStore(db, added.store.id, { name: "רמי", kind: "חנות", senders: "a@rami.com, @rami.com" }, A, NOW);
    await updateStore(db, "missing", { name: "x", kind: "חנות" }, A, NOW);
    await deleteStore(db, added.store.id, A, NOW);
    const list = await events(db);
    expect(list.map((e) => e.action).sort()).toEqual(["add", "delete", "edit"]);
    expect(list.every((e) => e.label === "חנות · רמי" && e.section === "settings")).toBe(true);
    expect(list.find((e) => e.action === "edit")!.changes).toEqual([{ field: "senders", from: "a@rami.com", to: "a@rami.com, @rami.com" }]);
  });
  it("no events without an actor", async () => {
    const db = createMemoryDb();
    const added = await addStore(db, { name: "רמי", kind: "חנות" }, NOW);
    if (!added.ok) throw new Error("add failed");
    await updateStore(db, added.store.id, { name: "רמי 2", kind: "חנות" });
    await deleteStore(db, added.store.id);
    expect(await events(db)).toEqual([]);
  });
});

describe("inventory days", () => {
  it("logs the numbers that changed", async () => {
    const db = createMemoryDb();
    await saveSettings(db, { soonDays: "5", windowDays: "60" }, A, at(1));
    await saveSettings(db, { soonDays: "5", windowDays: "90" }, A, at(2));
    await saveSettings(db, { soonDays: "5", windowDays: "90" }, A, at(3));
    await saveSettings(db, { soonDays: "x", windowDays: "90" }, A, at(4));
    await resetSettings(db, A, at(5));
    await resetSettings(db, "", at(6));
    await saveSettings(db, { soonDays: "4", windowDays: "60" });
    const list = await events(db);
    expect(list.map((e) => e.changes.map((c) => `${c.field}:${c.from}>${c.to}`))).toEqual([
      ["soonDays:3>5"],
      ["windowDays:60>90"],
      ["soonDays:5>3", "windowDays:90>60"],
    ]);
    await logDays(db, A, DEFAULT_SETTINGS, DEFAULT_SETTINGS);
    expect(await events(db)).toHaveLength(3);
  });
});

describe("RiseUp account", () => {
  it("logs a changed owner, never a token", async () => {
    const db = createMemoryDb();
    await db.repo("users").set(A, { name: "Edo", displayName: "עידו" });
    await db.repo("users").set("b@x.com", { name: "Dana K" });
    const e = { ADMIN_EMAILS: A };
    await saveRiseupOwner(db, "b@x.com", A, NOW, e);
    await saveRiseupOwner(db, "b@x.com", A, NOW, e);
    await saveRiseupOwner(db, "nobody@x.com", A, NOW, e);
    await saveRiseupOwner(db, A, "", NOW, e);
    await logRiseupAccount(db, A, "a", "a");
    const list = await events(db);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ label: "רייזאפ", changes: [{ field: "account", from: "עידו", to: "Dana" }] });
  });
});

describe("display name", () => {
  it("logs a changed name, once", async () => {
    const db = createMemoryDb();
    await db.repo("users").set("b@x.com", { name: "Dana K" });
    await saveDisplayName(db, "b@x.com", "דנה", A, NOW);
    await saveDisplayName(db, "b@x.com", "דנה", A, NOW);
    const list = await events(db);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ label: "שם באפליקציה", changes: [{ field: "displayName", from: "Dana", to: "דנה" }] });
  });
});

describe("Gmail", () => {
  it("logs connected and disconnected, with no address or token", async () => {
    const db = createMemoryDb();
    await logGmail(db, A, true, NOW);
    await logGmail(db, A, false, new Date(NOW.getTime() + 1000));
    const list = await events(db);
    expect(list.map((e) => [e.action, e.changes[0].to])).toEqual([["connect", "מחובר"], ["disconnect", "מנותק"]]);
    expect(JSON.stringify(list)).not.toContain("@gmail");
  });
  it("disconnecting a real account is logged, a missing one is not", async () => {
    const db = createMemoryDb();
    const fetchFn = vi.fn(async () => new Response("{}"));
    await disconnectAccount(db, A, env, fetchFn, NOW);
    expect(await events(db)).toEqual([]);
    await saveAccount(db, A, "refresh-secret", "me@gmail.com", env, NOW);
    await disconnectAccount(db, A, env, fetchFn, NOW);
    const list = await events(db);
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain("refresh-secret");
    expect(JSON.stringify(list)).not.toContain("me@gmail.com");
  });
});

describe("history", () => {
  it("shows settings events under the הגדרות section", async () => {
    const db = createMemoryDb();
    await logGmail(db, A, true, NOW);
    const view = await loadHistory(db, { section: "settings" }, "", NOW);
    expect(view.filter.section).toBe("settings");
    expect(view.days[0].rows[0]).toMatchObject({ what: "חיבר", section: "הגדרות", label: "Gmail", changes: ["חיבור: מנותק ← מחובר"] });
  });
});
