import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "./db/memory";
import type { Db } from "./db";
import { createMemoryPhotoStore, type PhotoStore } from "./photo-store";
import {
  addProjectPhoto,
  deleteAllProjectPhotos,
  deleteProjectPhoto,
  fitWithin,
  getPhotoFile,
  listProjectPhotos,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_STAGE,
  MAX_THUMB_BYTES,
  thumbKey,
  thumbUrl,
  PHOTO_ERRORS,
  photoKey,
  photosForStage,
  photoStages,
  photoUrl,
} from "./project-photos";
import { addProject } from "./projects";

let db: Db;
let store: PhotoStore;
let pid: string;
const jpeg = (n = 3) => ({ stage: "רעיון", type: "image/jpeg", bytes: new Uint8Array(n).fill(1) });

beforeEach(async () => {
  db = createMemoryDb();
  store = createMemoryPhotoStore();
  const r = await addProject(db, { name: "מדף", status: "רעיון" });
  if (!r.ok) throw new Error("setup");
  pid = r.project.id;
});

describe("fitWithin", () => {
  it("shrinks the long side to the max", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
  });
  it("never scales up", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it("keeps at least one pixel", () => {
    expect(fitWithin(100000, 10)).toEqual({ width: 1600, height: 1 });
  });
});

describe("helpers", () => {
  it("lists stages up to the current", () => {
    expect(photoStages("רעיון")).toEqual(["רעיון"]);
    expect(photoStages("הושלם")).toEqual(["רעיון", "בעבודה", "הושלם"]);
  });
  it("builds keys and urls", () => {
    expect(photoKey("p", "i")).toBe("projects/p/i.jpg");
    expect(photoUrl("a b")).toBe("/api/photos/a%20b");
  });
});

describe("addProjectPhoto", () => {
  it("stores, lists oldest first, filters by stage and serves", async () => {
    const a = await addProjectPhoto(db, store, pid, jpeg(), new Date("2026-12-01T10:00:00Z"));
    const b = await addProjectPhoto(db, store, pid, { ...jpeg(), stage: "בעבודה" }, new Date("2026-12-02T10:00:00Z"));
    if (!a.ok || !b.ok) throw new Error("add");
    const all = await listProjectPhotos(db, pid);
    expect(all.map((p) => p.id)).toEqual([a.photo.id, b.photo.id]);
    expect(photosForStage(all, "בעבודה").map((p) => p.id)).toEqual([b.photo.id]);
    expect((await getPhotoFile(db, store, a.photo.id))?.contentType).toBe("image/jpeg");
  });
  it("rejects bad input", async () => {
    expect(await addProjectPhoto(db, store, pid, { ...jpeg(), stage: "x" })).toEqual({ ok: false, error: PHOTO_ERRORS.stage });
    expect(await addProjectPhoto(db, store, pid, { stage: "רעיון", missing: true })).toEqual({ ok: false, error: PHOTO_ERRORS.file });
    expect(await addProjectPhoto(db, store, pid, jpeg(0))).toEqual({ ok: false, error: PHOTO_ERRORS.file });
    expect(await addProjectPhoto(db, store, pid, { ...jpeg(), type: "image/png" })).toEqual({ ok: false, error: PHOTO_ERRORS.type });
    expect(await addProjectPhoto(db, store, pid, jpeg(MAX_PHOTO_BYTES + 1))).toEqual({ ok: false, error: PHOTO_ERRORS.size });
    expect(await addProjectPhoto(db, store, "nope", jpeg())).toEqual({ ok: false, error: PHOTO_ERRORS.notFound });
  });
  it("limits photos per stage", async () => {
    for (let i = 0; i < MAX_PHOTOS_PER_STAGE; i++) expect((await addProjectPhoto(db, store, pid, jpeg())).ok).toBe(true);
    expect(await addProjectPhoto(db, store, pid, jpeg())).toEqual({ ok: false, error: PHOTO_ERRORS.limit });
    expect((await addProjectPhoto(db, store, pid, { ...jpeg(), stage: "בעבודה" })).ok).toBe(true);
  });
});

describe("thumbnails", () => {
  const thumb = (n: number) => new Uint8Array(n).fill(2);
  it("builds the thumb key and url", () => {
    expect(thumbKey("p", "i")).toBe("projects/p/i.thumb.jpg");
    expect(thumbUrl("a b")).toBe("/api/photos/a%20b?size=thumb");
  });
  it("serves the thumb when asked, the full photo otherwise or when there is none", async () => {
    const a = await addProjectPhoto(db, store, pid, { ...jpeg(5), thumb: thumb(2) });
    const b = await addProjectPhoto(db, store, pid, jpeg(5));
    if (!a.ok || !b.ok) throw new Error("add");
    expect((await getPhotoFile(db, store, a.photo.id, true))?.bytes.length).toBe(2);
    expect((await getPhotoFile(db, store, a.photo.id))?.bytes.length).toBe(5);
    expect((await getPhotoFile(db, store, b.photo.id, true))?.bytes.length).toBe(5);
  });
  it("ignores an empty or too big thumb", async () => {
    const a = await addProjectPhoto(db, store, pid, { ...jpeg(5), thumb: thumb(0) });
    const b = await addProjectPhoto(db, store, pid, { ...jpeg(5), thumb: thumb(MAX_THUMB_BYTES + 1) });
    if (!a.ok || !b.ok) throw new Error("add");
    expect((await getPhotoFile(db, store, a.photo.id, true))?.bytes.length).toBe(5);
    expect((await getPhotoFile(db, store, b.photo.id, true))?.bytes.length).toBe(5);
  });
  it("deletes the thumb with the photo", async () => {
    const a = await addProjectPhoto(db, store, pid, { ...jpeg(5), thumb: thumb(2) });
    if (!a.ok) throw new Error("add");
    await deleteProjectPhoto(db, store, pid, a.photo.id);
    expect(await store.get(thumbKey(pid, a.photo.id))).toBeUndefined();
  });
});

describe("getPhotoFile / delete", () => {
  it("returns undefined for an unknown photo", async () => {
    expect(await getPhotoFile(db, store, "nope")).toBeUndefined();
  });
  it("deletes one photo only from its own project", async () => {
    const a = await addProjectPhoto(db, store, pid, jpeg());
    if (!a.ok) throw new Error("add");
    await deleteProjectPhoto(db, store, "other", a.photo.id);
    expect(await getPhotoFile(db, store, a.photo.id)).toBeDefined();
    await deleteProjectPhoto(db, store, pid, a.photo.id);
    expect(await getPhotoFile(db, store, a.photo.id)).toBeUndefined();
    await deleteProjectPhoto(db, store, pid, "missing");
  });
  it("deletes all of a project", async () => {
    await addProjectPhoto(db, store, pid, jpeg());
    await addProjectPhoto(db, store, pid, jpeg());
    await deleteAllProjectPhotos(db, store, pid);
    expect(await listProjectPhotos(db, pid)).toEqual([]);
  });
});
