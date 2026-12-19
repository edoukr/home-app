import { randomUUID } from "node:crypto";
import { applyQuery } from "./query";
import type { Db, Doc, Repo } from "./types";

/** In-memory backend for unit and e2e tests. Data lives for the process lifetime. */
export function createMemoryDb(): Db {
  const collections = new Map<string, Map<string, Doc>>();

  function store(name: string): Map<string, Doc> {
    let s = collections.get(name);
    if (!s) {
      s = new Map();
      collections.set(name, s);
    }
    return s;
  }

  return {
    repo<T extends Doc>(collection: string): Repo<T> {
      const s = store(collection) as Map<string, T>;
      return {
        async get(id) {
          const d = s.get(id);
          return d && { ...d };
        },
        async list(options) {
          return applyQuery([...s.values()], options).map((d) => ({ ...d }));
        },
        async create(data) {
          const doc = { ...data, id: randomUUID() } as T;
          s.set(doc.id, doc);
          return { ...doc };
        },
        async set(id, data) {
          s.set(id, { ...data, id } as T);
        },
        async insert(id, data) {
          if (s.has(id)) return false;
          s.set(id, { ...data, id } as T);
          return true;
        },
        async update(id, patch) {
          const d = s.get(id);
          if (!d) throw new Error(`Not found: ${collection}/${id}`);
          s.set(id, { ...d, ...patch, id });
        },
        async delete(id) {
          s.delete(id);
        },
        async mutate(id, change) {
          // No await between the read and the write, so this is atomic in one process.
          const d = s.get(id);
          if (!d) return undefined;
          const patch = change({ ...d });
          const next = patch ? ({ ...d, ...patch, id } as T) : d;
          s.set(id, next);
          return { ...next };
        },
      };
    },
  };
}
