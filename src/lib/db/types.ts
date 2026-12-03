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
  update(id: string, patch: Partial<Omit<T, "id">>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface Db {
  repo<T extends Doc>(collection: string): Repo<T>;
}
