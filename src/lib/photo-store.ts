/** Where photo bytes live. Memory for tests, Cloud Storage in production. */
export interface PhotoStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined>;
  delete(key: string): Promise<void>;
}

export function createMemoryPhotoStore(): PhotoStore {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    put: async (key, bytes, contentType) => {
      files.set(key, { bytes, contentType });
    },
    get: async (key) => files.get(key),
    delete: async (key) => {
      files.delete(key);
    },
  };
}

/** The small part of a Cloud Storage bucket we use. */
export type BucketLike = {
  file(key: string): {
    save(bytes: Uint8Array, options: { contentType: string }): Promise<unknown>;
    download(): Promise<[Buffer]>;
    getMetadata(): Promise<[{ contentType?: string }, ...unknown[]]>;
    delete(options: { ignoreNotFound: boolean }): Promise<unknown>;
  };
};

export function createBucketPhotoStore(bucket: BucketLike): PhotoStore {
  return {
    put: async (key, bytes, contentType) => {
      await bucket.file(key).save(bytes, { contentType });
    },
    get: async (key) => {
      const file = bucket.file(key);
      try {
        const [[bytes], [meta]] = await Promise.all([file.download(), file.getMetadata()]);
        return { bytes, contentType: meta.contentType ?? "image/jpeg" };
      } catch (error) {
        if ((error as { code?: number }).code === 404) return undefined;
        throw error;
      }
    },
    delete: async (key) => {
      await bucket.file(key).delete({ ignoreNotFound: true });
    },
  };
}

type Env = Record<string, string | undefined>;

/** Same bucket as `infra/photos.tf`. */
export const DEFAULT_PHOTOS_BUCKET = "home-management-516617-photos";

export function selectPhotoBackend(env: Env): "memory" | "bucket" {
  return env.DATA_BACKEND === "memory" ? "memory" : "bucket";
}

export function photosBucketName(env: Env): string {
  return env.PHOTOS_BUCKET || DEFAULT_PHOTOS_BUCKET;
}
