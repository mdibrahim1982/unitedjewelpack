import assert from "node:assert/strict";
import { createMemoryStore } from "../src/firebase/memoryStore.js";
import {
  isDataImg, catalogPath, sanitizeForRemote, updateCatalog, mergeCatalog, localCatalogSummary, effectivePatch,
} from "../src/catalogSync.js";

let passes = 0;
async function test(name, fn) { await fn(); passes++; console.log(`  ✓ ${name}`); }

await test("backup folders live in the admin-only collection, public ones in the public one", () => {
  assert.equal(catalogPath("ring-boxes"), "catalog/ring-boxes");
  assert.equal(catalogPath("backup-ring-boxes"), "catalogBackup/backup-ring-boxes");
});

await test("uploaded (data:) photos are never sent to Firestore; undefined becomes null", () => {
  const out = sanitizeForRemote({
    deletedIds: [1, 1, 2], edits: { 3: "x" },
    added: [{ id: "a", img: "data:image/png;base64,AAA", caption: "up" }, { id: "b", img: "/assets/a.jpg", caption: "ok" }],
  });
  assert.deepEqual(out.deletedIds, [1, 2]);
  assert.equal(out.added.length, 1);
  assert.equal(out.added[0].id, "b");
  assert.equal(out.added[0].price, null);
  assert.ok(isDataImg("data:image/png;base64,AAA") && !isDataImg("/assets/a.jpg"));
});

await test("updateCatalog applies the same updater to the stored document, and skips no-op writes", async () => {
  const store = createMemoryStore();
  await updateCatalog(store, "ring-boxes", (p) => ({ ...p, deletedIds: [...p.deletedIds, 5] }));
  assert.deepEqual((await store.get("catalog/ring-boxes")).deletedIds, [5]);
  await updateCatalog(store, "ring-boxes", (p) => ({ ...p, deletedIds: [...p.deletedIds, 6] }));
  assert.deepEqual((await store.get("catalog/ring-boxes")).deletedIds, [5, 6]);
  // an upload (data: image) changes nothing shareable → no document is created
  await updateCatalog(store, "kammal-boxes", (p) => ({ ...p, added: [{ id: "n", img: "data:image/png;base64,A", caption: "" }] }));
  assert.equal(await store.get("catalog/kammal-boxes"), null);
  const r = await updateCatalog(store, "ring-boxes", (p) => p);
  assert.equal(r.changed, false);
});

await test("backing a photo up writes the removal and the backup copy to the right collections", async () => {
  const store = createMemoryStore();
  await updateCatalog(store, "ring-boxes", (p) => ({ ...p, deletedIds: [...p.deletedIds, 2] }));
  await updateCatalog(store, "backup-ring-boxes", (p) => ({ ...p, added: [...p.added, { id: "bak-1", img: "/a.jpg", caption: "C", price: 8, stock: 300, fromFolderId: "ring-boxes" }] }));
  assert.deepEqual((await store.get("catalog/ring-boxes")).deletedIds, [2]);
  const b = await store.get("catalogBackup/backup-ring-boxes");
  assert.equal(b.added[0].stock, 300);
  assert.equal(b.added[0].fromFolderId, "ring-boxes");
  assert.equal(await store.get("catalog/backup-ring-boxes"), null);
});

await test("mergeCatalog unions both sides, keeps the remote caption on conflict, never duplicates", () => {
  const m = mergeCatalog(
    { deletedIds: [1], edits: { 2: "remote" }, added: [{ id: "a", img: "/x.jpg" }] },
    { deletedIds: [1, 3], edits: { 2: "local", 4: "four" }, added: [{ id: "a", img: "/x.jpg" }, { id: "b", img: "/y.jpg" }, { id: "c", img: "data:x" }] }
  );
  assert.deepEqual(m.deletedIds, [1, 3]);
  assert.deepEqual(m.edits, { 2: "remote", 4: "four" });
  assert.deepEqual(m.added.map((e) => e.id), ["a", "b"]);
});

await test("localCatalogSummary counts hidden / backed-up / renamed, ignoring uploads", () => {
  const s = localCatalogSummary({
    "ring-boxes": { deletedIds: [1, 2], edits: { 3: "n" }, added: [{ id: "u", img: "data:z" }] },
    "backup-ring-boxes": { deletedIds: [], edits: {}, added: [{ id: "bak", img: "/a.jpg" }] },
    "kammal-boxes": { deletedIds: [], edits: {}, added: [{ id: "u2", img: "data:z" }] },
  });
  assert.deepEqual(s, { folders: ["ring-boxes", "backup-ring-boxes"], hidden: 2, renamed: 1, backedUp: 1 });
});

await test("effectivePatch: customers get only the shared document; an unpublished admin sees both; uploads always show", () => {
  const remote = { deletedIds: [9], edits: {}, added: [] };
  const local = { deletedIds: [1], edits: {}, added: [{ id: "u", img: "data:z" }] };
  assert.deepEqual(effectivePatch(remote, local, false).deletedIds, [9]);
  assert.deepEqual(effectivePatch(remote, local, true).deletedIds.sort(), [1, 9]);
  assert.equal(effectivePatch(null, local, false).added[0].id, "u");
  assert.deepEqual(effectivePatch(undefined, undefined, false).deletedIds, []);
});

console.log(`${passes} passed`);
