import { logProject, photoLabel } from "@/lib/audit-projects";
import type { Db } from "@/lib/db";
import { getProject, isStatus, STATUSES, touchProject, type Status } from "@/lib/projects";
import type { PhotoStore } from "@/lib/photo-store";

export const PHOTOS = "project-photos";
/** The phone resizes to 1600px JPEG (~300 KB). This is the hard cap on the server. */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
export const MAX_PHOTO_SIDE = 1600;
export const JPEG_QUALITY = 0.85;
/** The strip shows small thumbnails; the full photo loads only when opened. */
export const THUMB_SIDE = 360;
export const MAX_THUMB_BYTES = 200 * 1024;
export const MAX_PHOTOS_PER_STAGE = 30;

export type ProjectPhoto = {
  id: string;
  projectId: string;
  stage: Status;
  createdAt: string;
};

export const PHOTO_ERRORS = {
  stage: "משהו השתבש, נסו שוב",
  file: "צריך לבחור תמונה",
  type: "אפשר להעלות רק תמונות",
  size: "התמונה גדולה מדי",
  limit: `אפשר עד ${MAX_PHOTOS_PER_STAGE} תמונות בכל שלב`,
  notFound: "הפרויקט לא נמצא",
} as const;

/** Scale to fit inside max x max, never up. Whole pixels, at least 1. */
export function fitWithin(width: number, height: number, max: number = MAX_PHOTO_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Stages that can hold photos: the current one and the ones before it. */
export function photoStages(status: Status): Status[] {
  return STATUSES.slice(0, STATUSES.indexOf(status) + 1);
}

export function photoKey(projectId: string, id: string): string {
  return `projects/${projectId}/${id}.jpg`;
}

export function thumbKey(projectId: string, id: string): string {
  return `projects/${projectId}/${id}.thumb.jpg`;
}

export function photoUrl(id: string): string {
  return `/api/photos/${encodeURIComponent(id)}`;
}

export function thumbUrl(id: string): string {
  return `${photoUrl(id)}?size=thumb`;
}

export function photosForStage(photos: readonly ProjectPhoto[], stage: Status): ProjectPhoto[] {
  return photos.filter((p) => p.stage === stage);
}

export async function listProjectPhotos(db: Db, projectId: string): Promise<ProjectPhoto[]> {
  const all = await db.repo<ProjectPhoto>(PHOTOS).list({ where: [{ field: "projectId", op: "==", value: projectId }] });
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export type AddPhotoResult = { ok: true; photo: ProjectPhoto } | { ok: false; error: string };

export type PhotoUpload = { stage: string; type: string; bytes: Uint8Array; thumb?: Uint8Array } | { stage: string; missing: true };

export async function addProjectPhoto(
  db: Db,
  store: PhotoStore,
  projectId: string,
  upload: PhotoUpload,
  now: Date = new Date(),
  actor = "",
): Promise<AddPhotoResult> {
  if (!isStatus(upload.stage)) return { ok: false, error: PHOTO_ERRORS.stage };
  if ("missing" in upload || upload.bytes.length === 0) return { ok: false, error: PHOTO_ERRORS.file };
  if (upload.type !== "image/jpeg") return { ok: false, error: PHOTO_ERRORS.type };
  if (upload.bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: PHOTO_ERRORS.size };
  const project = await getProject(db, projectId);
  if (!project) return { ok: false, error: PHOTO_ERRORS.notFound };
  const existing = photosForStage(await listProjectPhotos(db, projectId), upload.stage);
  if (existing.length >= MAX_PHOTOS_PER_STAGE) return { ok: false, error: PHOTO_ERRORS.limit };
  const photo = await db
    .repo<ProjectPhoto>(PHOTOS)
    .create({ projectId, stage: upload.stage, createdAt: now.toISOString() });
  await store.put(photoKey(projectId, photo.id), upload.bytes, "image/jpeg");
  // The thumbnail is optional: empty or too big means the strip falls back to the full photo.
  if (upload.thumb && upload.thumb.length > 0 && upload.thumb.length <= MAX_THUMB_BYTES) {
    await store.put(thumbKey(projectId, photo.id), upload.thumb, "image/jpeg");
  }
  await touchProject(db, projectId, now);
  await logProject(db, actor, "add", project, photoLabel(project, upload.stage), [], now);
  return { ok: true, photo };
}

/** `thumb`: the small copy when there is one (older photos have none), else the full photo. */
export async function getPhotoFile(db: Db, store: PhotoStore, id: string, thumb = false) {
  const photo = await db.repo<ProjectPhoto>(PHOTOS).get(id);
  if (!photo) return undefined;
  return (thumb ? await store.get(thumbKey(photo.projectId, id)) : undefined) ?? store.get(photoKey(photo.projectId, id));
}

/** Logs the removal only when `actor` is given: deleting a whole project does not log each photo. */
export async function deleteProjectPhoto(db: Db, store: PhotoStore, projectId: string, id: string, actor = ""): Promise<void> {
  const repo = db.repo<ProjectPhoto>(PHOTOS);
  const photo = await repo.get(id);
  if (photo?.projectId !== projectId) return;
  await store.delete(photoKey(projectId, id));
  await store.delete(thumbKey(projectId, id));
  await repo.delete(id);
  const project = await getProject(db, projectId);
  if (project) {
    await touchProject(db, projectId);
    await logProject(db, actor, "delete", project, photoLabel(project, photo.stage));
  }
}

export async function deleteAllProjectPhotos(db: Db, store: PhotoStore, projectId: string): Promise<void> {
  const all = await listProjectPhotos(db, projectId);
  await Promise.all(all.map((p) => deleteProjectPhoto(db, store, projectId, p.id)));
}
