import { describe, expect, it, vi } from "vitest";
import {
  createBucketPhotoStore,
  createMemoryPhotoStore,
  DEFAULT_PHOTOS_BUCKET,
  photosBucketName,
  selectPhotoBackend,
  type BucketLike,
} from "./photo-store";

describe("memory store", () => {
  it("puts, gets and deletes", async () => {
    const s = createMemoryPhotoStore();
    expect(await s.get("a")).toBeUndefined();
    await s.put("a", new Uint8Array([1]), "image/jpeg");
    expect(await s.get("a")).toEqual({ bytes: new Uint8Array([1]), contentType: "image/jpeg" });
    await s.delete("a");
    expect(await s.get("a")).toBeUndefined();
  });
});

type FakeFile = ReturnType<BucketLike["file"]>;

function fakeBucket(over: Partial<FakeFile> = {}) {
  const file: FakeFile = {
    save: vi.fn(async () => {}),
    download: vi.fn(async () => [Buffer.from([1, 2])] as [Buffer]),
    getMetadata: vi.fn(async () => [{ contentType: "image/jpeg" }] as [{ contentType?: string }]),
    // (a 1-tuple is assignable to the wider return type)
    delete: vi.fn(async () => {}),
    ...over,
  };
  const fileFn = vi.fn(() => file);
  return { file, fileFn, bucket: { file: fileFn } as BucketLike };
}

describe("bucket store", () => {
  it("saves with content type", async () => {
    const { file, fileFn, bucket } = fakeBucket();
    await createBucketPhotoStore(bucket).put("k", new Uint8Array([9]), "image/jpeg");
    expect(fileFn).toHaveBeenCalledWith("k");
    expect(file.save).toHaveBeenCalledWith(new Uint8Array([9]), { contentType: "image/jpeg" });
  });
  it("reads bytes and type", async () => {
    const { bucket } = fakeBucket();
    expect(await createBucketPhotoStore(bucket).get("k")).toEqual({ bytes: Buffer.from([1, 2]), contentType: "image/jpeg" });
  });
  it("defaults the type to jpeg", async () => {
    const { bucket } = fakeBucket({ getMetadata: vi.fn(async () => [{}] as [{ contentType?: string }]) });
    expect((await createBucketPhotoStore(bucket).get("k"))?.contentType).toBe("image/jpeg");
  });
  it("returns undefined on 404", async () => {
    const { bucket } = fakeBucket({
      download: vi.fn(async () => {
        throw Object.assign(new Error("x"), { code: 404 });
      }),
    });
    expect(await createBucketPhotoStore(bucket).get("k")).toBeUndefined();
  });
  it("rethrows other errors", async () => {
    const { bucket } = fakeBucket({
      download: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    await expect(createBucketPhotoStore(bucket).get("k")).rejects.toThrow("boom");
  });
  it("deletes, ignoring a missing file", async () => {
    const { file, bucket } = fakeBucket();
    await createBucketPhotoStore(bucket).delete("k");
    expect(file.delete).toHaveBeenCalledWith({ ignoreNotFound: true });
  });
});

describe("env", () => {
  it("picks the backend", () => {
    expect(selectPhotoBackend({ DATA_BACKEND: "memory" })).toBe("memory");
    expect(selectPhotoBackend({})).toBe("bucket");
  });
  it("picks the bucket name", () => {
    expect(photosBucketName({})).toBe(DEFAULT_PHOTOS_BUCKET);
    expect(photosBucketName({ PHOTOS_BUCKET: "x" })).toBe("x");
  });
});
