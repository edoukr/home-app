import { Storage } from "@google-cloud/storage";
import { createBucketPhotoStore, createMemoryPhotoStore, photosBucketName, selectPhotoBackend, type PhotoStore } from "@/lib/photo-store";

const globalForPhotos = globalThis as unknown as { __homePhotos?: PhotoStore };

/** One shared store per server process. Thin wiring, covered by e2e (memory) and production. */
export function getPhotoStore(env: Record<string, string | undefined> = process.env): PhotoStore {
  if (!globalForPhotos.__homePhotos) {
    globalForPhotos.__homePhotos =
      selectPhotoBackend(env) === "memory"
        ? createMemoryPhotoStore()
        : createBucketPhotoStore(new Storage().bucket(photosBucketName(env)));
  }
  return globalForPhotos.__homePhotos;
}
