import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { claudeConnected, disconnectClaude } from "./mcp-connection";
import { TOKENS } from "./mcp-oauth";

const NOW = new Date("2026-12-18T00:00:00Z");
const token = (email: string, expiresAt: string, kind = "refresh") => ({ kind, clientId: "c", email, createdAt: "2026-12-17T00:00:00Z", expiresAt });

describe("claudeConnected", () => {
  it("is false with no tokens", async () => {
    expect(await claudeConnected(createMemoryDb(), "edo@x.com", NOW)).toBe(false);
  });

  it("is true while one of my tokens still works, matched without case", async () => {
    const db = createMemoryDb();
    await db.repo(TOKENS).set("a", token("edo@x.com", "2026-12-17T23:00:00Z", "access") as never);
    await db.repo(TOKENS).set("r", token("edo@x.com", "2027-01-10T00:00:00Z") as never);
    expect(await claudeConnected(db, " Edo@X.com ", NOW)).toBe(true);
  });

  it("is false when my tokens expired or only the other person's work", async () => {
    const db = createMemoryDb();
    await db.repo(TOKENS).set("old", token("edo@x.com", "2026-12-17T23:59:59Z") as never);
    await db.repo(TOKENS).set("hers", token("dafna@x.com", "2027-01-10T00:00:00Z") as never);
    expect(await claudeConnected(db, "edo@x.com", NOW)).toBe(false);
  });
});

describe("disconnectClaude", () => {
  it("deletes all my tokens and leaves the other person's", async () => {
    const db = createMemoryDb();
    await db.repo(TOKENS).set("a", token("edo@x.com", "2026-12-18T01:00:00Z", "access") as never);
    await db.repo(TOKENS).set("r", token("edo@x.com", "2027-01-10T00:00:00Z") as never);
    await db.repo(TOKENS).set("hers", token("dafna@x.com", "2027-01-10T00:00:00Z") as never);
    expect(await disconnectClaude(db, "edo@x.com")).toBe(2);
    expect(await claudeConnected(db, "edo@x.com", NOW)).toBe(false);
    expect(await claudeConnected(db, "dafna@x.com", NOW)).toBe(true);
    expect(await disconnectClaude(db, "edo@x.com")).toBe(0);
  });
});
