// Catalogue changes that must be the same on every device: which photos are
// hidden / moved to Backup, renamed captions, and photos restored from Backup.
//
// Firestore layout (one document per folder, id = folder id):
//   catalog/{folderId}              public folders   — anyone may read, admin writes
//   catalogBackup/backup-{folderId} backup folders   — ONLY an admin may read or write
//   each doc: { deletedIds: [...], edits: { [photoId]: caption },
//               added: [ { id, img, caption, price, stock, hash, fileName, fromFolderId, noPhoto } ],
//               updatedAt }
//
// Prices and stock are NOT here (they live in `inventory`). Photos uploaded in
// a browser are base64 `data:` images; those can't be stored (no Firebase
// Storage, 1 MiB document limit), so they stay in that browser only — commit
// such pictures to public/assets/folders/ instead.

export const isDataImg = (img) => typeof img === "string" && img.startsWith("data:");
export const isBackupFolderId = (folderId) => String(folderId).startsWith("backup-");
export const catalogCollection = (folderId) => (isBackupFolderId(folderId) ? "catalogBackup" : "catalog");
export const catalogPath = (folderId) => `${catalogCollection(folderId)}/${folderId}`;

const ENTRY_FIELDS = ["id", "img", "caption", "price", "stock", "hash", "fileName", "fromFolderId", "noPhoto"];

export function normalizeCatalog(d) {
  return {
    deletedIds: Array.isArray(d && d.deletedIds) ? d.deletedIds : [],
    edits: (d && d.edits) || {},
    added: Array.isArray(d && d.added) ? d.added : [],
    folderDef: cleanFolderDef(d && d.folderDef),
  };
}

// A folder the admin created in the app (id "cf-…"): its name is kept on that folder's own catalogue document.
export const isCustomFolderId = (folderId) => String(folderId).startsWith("cf-");
export function cleanFolderDef(d) {
  if (!d || typeof d !== "object" || typeof d.name !== "string" || !d.name.trim() || typeof d.slug !== "string") return null;
  return { name: d.name.trim().slice(0, 60), slug: d.slug.slice(0, 60) };
}

// What is allowed to be written to Firestore (no data: images, no undefined).
export function sanitizeForRemote(patch, now = new Date()) {
  const p = normalizeCatalog(patch);
  const added = p.added
    .filter((e) => e && !isDataImg(e.img))
    .map((e) => {
      const out = {};
      for (const k of ENTRY_FIELDS) out[k] = e[k] === undefined ? null : e[k];
      return out;
    });
  const out = {
    deletedIds: [...new Set(p.deletedIds)],
    edits: JSON.parse(JSON.stringify(p.edits)),
    added,
    updatedAt: (now instanceof Date ? now : new Date()).toISOString(),
  };
  if (p.folderDef) out.folderDef = p.folderDef;
  return out;
}

const sameContent = (a, b) => {
  const strip = (x) => JSON.stringify({ d: x.deletedIds, e: x.edits, a: x.added, f: x.folderDef || null });
  return strip(a) === strip(b);
};

// Applies `updater` (the same patch→patch functions the app always used) to
// the stored document, inside a transaction. Skips the write when nothing
// that can be shared actually changed.
export function updateCatalog(store, folderId, updater, now = new Date()) {
  return store.runTransaction(async (tx) => {
    const path = catalogPath(folderId);
    const curRaw = await tx.get(path);
    const cur = sanitizeForRemote(curRaw, now);
    const next = sanitizeForRemote(updater({ ...normalizeCatalog(curRaw), prices: {}, stock: {} }), now);
    if (curRaw && sameContent(cur, next)) return { ok: true, changed: false };
    if (!curRaw && sameContent(cur, next)) return { ok: true, changed: false }; // nothing shareable
    tx.set(path, next);
    return { ok: true, changed: true };
  });
}

// Union of two catalogue patches; `remote` wins where both changed a caption.
export function mergeCatalog(remote, local) {
  const r = normalizeCatalog(remote);
  const l = normalizeCatalog(local);
  const seen = new Set(r.added.map((e) => e.id));
  return {
    deletedIds: [...new Set([...r.deletedIds, ...l.deletedIds])],
    edits: { ...l.edits, ...r.edits },
    added: [...r.added, ...l.added.filter((e) => e && !isDataImg(e.img) && !seen.has(e.id))],
    folderDef: r.folderDef || l.folderDef || null,
  };
}

// Does this browser hold catalogue changes that could be shared?
export function localCatalogSummary(localPatches) {
  const out = { folders: [], hidden: 0, renamed: 0, backedUp: 0 };
  for (const [folderId, raw] of Object.entries(localPatches || {})) {
    const p = normalizeCatalog(raw);
    const shareable = p.added.filter((e) => e && !isDataImg(e.img));
    const n = p.deletedIds.length + Object.keys(p.edits).length + shareable.length + (p.folderDef ? 1 : 0);
    if (n === 0) continue;
    out.folders.push(folderId);
    if (isBackupFolderId(folderId)) out.backedUp += shareable.length;
    else out.hidden += p.deletedIds.length;
    out.renamed += Object.keys(p.edits).length;
  }
  return out;
}

// The patch the app should display for one folder.
//   remote       the shared document (or null)
//   local        this browser's old patch (or undefined)
//   mergeLocal   true for an admin who hasn't published this browser's changes yet,
//                so their own screen doesn't change before they press Publish
// Locally uploaded (data:) photos are always shown in the browser that holds them.
export function effectivePatch(remote, local, mergeLocal) {
  const base = mergeLocal ? mergeCatalog(remote, local) : normalizeCatalog(remote);
  const localData = normalizeCatalog(local).added.filter((e) => e && isDataImg(e.img));
  return { deletedIds: base.deletedIds, edits: base.edits, prices: {}, stock: {}, added: [...localData, ...base.added], folderDef: base.folderDef || null };
}
