import { Firestore, type Query } from "@google-cloud/firestore";
import type { Db, Doc, ListOptions, Repo } from "./types";

/** Firestore backend. Uses ADC on Cloud Run, FIRESTORE_EMULATOR_HOST in tests. */
export function createFirestoreDb(
  firestore: Firestore = new Firestore({ ignoreUndefinedProperties: true }),
): Db {
  return {
    repo<T extends Doc>(collection: string): Repo<T> {
      const col = firestore.collection(collection);
      return {
        async get(id) {
          const snap = await col.doc(id).get();
          return snap.exists ? ({ ...snap.data(), id: snap.id } as T) : undefined;
        },
        async list(options: ListOptions = {}) {
          let q: Query = col;
          for (const w of options.where ?? []) q = q.where(w.field, w.op, w.value);
          if (options.orderBy) q = q.orderBy(options.orderBy.field, options.orderBy.direction ?? "asc");
          if (options.limit !== undefined) q = q.limit(options.limit);
          const snap = await q.get();
          return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
        },
        async create(data) {
          const ref = await col.add(data);
          return { ...data, id: ref.id } as T;
        },
        async set(id, data) {
          await col.doc(id).set(data);
        },
        async insert(id, data) {
          try {
            await col.doc(id).create(data);
            return true;
          } catch (e) {
            if ((e as { code?: number }).code === 6) return false; // ALREADY_EXISTS
            throw e;
          }
        },
        async update(id, patch) {
          await col.doc(id).update(patch);
        },
        async delete(id) {
          await col.doc(id).delete();
        },
        async mutate(id, change) {
          const ref = col.doc(id);
          return firestore.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) return undefined;
            const doc = { ...snap.data(), id: snap.id } as T;
            const patch = change(doc);
            if (!patch) return doc;
            tx.update(ref, patch);
            return { ...doc, ...patch } as T;
          });
        },
      };
    },
  };
}
