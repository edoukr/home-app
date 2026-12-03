import { createFirestoreDb } from "./firestore";
import { createMemoryDb } from "./memory";
import type { Db } from "./types";

export type { Db, Doc, ListOptions, Repo, Where } from "./types";

type Env = Record<string, string | undefined>;

/** DATA_BACKEND=memory for tests; anything else uses Firestore. */
export function selectBackend(env: Env): "memory" | "firestore" {
  return env.DATA_BACKEND === "memory" ? "memory" : "firestore";
}

const globalForDb = globalThis as unknown as { __homeDb?: Db };

/** One shared Db per server process. */
export function getDb(env: Env = process.env): Db {
  if (!globalForDb.__homeDb) {
    globalForDb.__homeDb = selectBackend(env) === "memory" ? createMemoryDb() : createFirestoreDb();
  }
  return globalForDb.__homeDb;
}

/** Test helper: forget the shared Db. */
export function resetDb(): void {
  delete globalForDb.__homeDb;
}
