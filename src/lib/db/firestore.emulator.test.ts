import { Firestore } from "@google-cloud/firestore";
import { describe, expect, it } from "vitest";
import { repoContract } from "./contract";
import { createFirestoreDb } from "./firestore";

// Runs only via `npm run test:emulator`, which starts the Firestore emulator.
const firestore = new Firestore({ projectId: "demo-home", ignoreUndefinedProperties: true });

repoContract("firestore", () => createFirestoreDb(firestore));

describe("firestore specifics", () => {
  it("insert passes on errors other than ALREADY_EXISTS", async () => {
    const broken = { collection: () => ({ doc: () => ({ create: () => Promise.reject(Object.assign(new Error("down"), { code: 14 })) }) }) };
    const db = createFirestoreDb(broken as unknown as Firestore);
    await expect(db.repo("x").insert("a", {})).rejects.toThrow("down");
  });

  it("default instance can be constructed", () => {
    expect(createFirestoreDb().repo("x")).toBeDefined();
  });
});
