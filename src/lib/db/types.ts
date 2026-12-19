/** A stored document always has a string id. */
export type Doc = { id: string };

export type Where = {
  field: string;
  op: "==" | "<" | "<=" | ">" | ">=";
  value: string | number | boolean;
};

export type ListOptions = {
  where?: Where[];
  orderBy?: { field: string; direction?: "asc" | "desc" };
  limit?: number;
};

/** Minimal repository. Same behaviour for the memory and Firestore backends. */
export interface Repo<T extends Doc> {
  get(id: string): Promise<T | undefined>;
  list(options?: ListOptions): Promise<T[]>;
  create(data: Omit<T, "id">): Promise<T>;
  /** Create or replace the document with this id. */
  set(id: string, data: Omit<T, "id">): Promise<void>;
  /** Create the document with this id only if it does not exist. Returns false when it already does. */
  insert(id: string, data: Omit<T, "id">): Promise<boolean>;
  update(id: string, patch: Partial<Omit<T, "id">>): Promise<void>;
  delete(id: string): Promise<void>;
  /**
   * Atomic read-modify-write. `change` gets the current doc and returns the patch to apply
   * (or undefined for no change). It may run more than once, so keep it free of side effects.
   * Returns the doc after the change, or undefined when it does not exist.
   */
  mutate(id: string, change: (doc: T) => Partial<Omit<T, "id">> | undefined): Promise<T | undefined>;
}

export interface Db {
  repo<T extends Doc>(collection: string): Repo<T>;
}
