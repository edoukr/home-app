import { Firestore } from "@google-cloud/firestore";
import { describe, expect, it } from "vitest";
import { repoContract } from "./contract";
import { createFirestoreDb } from "./firestore";

// Runs only via `npm run test:emulator`, which starts the Firestore emulator.
const firestore = new Firestore({ projectId: "demo-home", ignoreUndefinedProperties: true });

repoContract("firestore", () => createFirestoreDb(firestore));

describe("firestore specifics", () => {
  it("default instance can be constructed", () => {
    expect(createFirestoreDb().repo("x")).toBeDefined();
  });
});
