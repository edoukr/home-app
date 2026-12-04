import { afterEach, describe, expect, it, vi } from "vitest";

const bucket = vi.fn((name: string) => ({
  file: () => ({
    save: async () => {},
    download: async () => [Buffer.from([1])],
    getMetadata: async () => [{}],
    delete: async () => {},
  }),
  name,
}));
vi.mock("@google-cloud/storage", () => ({
  Storage: class {
    bucket = bucket;
  },
}));

import { getPhotoStore } from "./photo-store-server";

afterEach(() => {
  delete (globalThis as { __homePhotos?: unknown }).__homePhotos;
  bucket.mockClear();
});

describe("getPhotoStore", () => {
  it("uses memory for tests and keeps one store", async () => {
    const a = getPhotoStore({ DATA_BACKEND: "memory" });
    await a.put("k", new Uint8Array([1]), "image/jpeg");
    expect(await getPhotoStore({ DATA_BACKEND: "memory" }).get("k")).toBeDefined();
    expect(bucket).not.toHaveBeenCalled();
  });
  it("uses the bucket otherwise", async () => {
    const store = getPhotoStore({ PHOTOS_BUCKET: "b1" });
    expect(bucket).toHaveBeenCalledWith("b1");
    expect((await store.get("k"))?.bytes).toEqual(Buffer.from([1]));
  });
});
