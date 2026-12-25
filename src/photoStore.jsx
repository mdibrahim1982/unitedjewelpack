import { createContext, useContext, useEffect, useState } from "react";
import { ALL_FOLDERS as BASE_FOLDERS } from "./data";
import { USE_REMOTE } from "./backend";
import { getBackend } from "./firebase/backendFactory";
import { useRemoteInventory } from "./firebase/RemoteInventory";
import { setPhysical, setPrice, seedIfMissing, receivePurchaseBill as receiveBillRemote, rollbackPurchaseBill as rollbackBillRemote } from "./firebase/ordersRemote";
import { readLocalBills, saveLocalBill, deleteLocalBill } from "./purchaseBillStore";
import { reservedMap } from "./inventoryLedger";
import { noPhotoImage } from "./noPhoto";
import { PHOTO_FILES } from "./photoFiles";
import { readPending, writePending, shrinkImage, photoFileName } from "./pendingPhotos";
import { useRemoteCatalog } from "./firebase/RemoteCatalog";
import { useAuth } from "./auth";
import { copyWholesale } from "./wholesaleBridge";
import { updateCatalog, mergeCatalog, effectivePatch, localCatalogSummary, isCustomFolderId, cleanFolderDef } from "./catalogSync";

// Local copy (not imported from pricingStore, which depends on this file).
function parseStock(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

// ===================== photo store =====================
// This app has no backend, so admin edits (renaming captions, setting a
// unit price, deleting photos, adding new ones) are stored as a set of
// "patches" on top of the read-only FOLDERS list from data.js, persisted
// to localStorage:
//
//   { [folderId]: { deletedIds: [...], edits: { [photoId]: caption },
//                    prices: { [photoId]: number },
//                    added: [ { id, img, caption, price }, ... ] } }
//
// Uploaded photos are stored as base64 data URLs directly in the patch,
// so they live only in this browser. For a real multi-admin / multi-device
// deployment, replace this with calls to a real backend (upload endpoint +
// database) instead of localStorage.
//
// BASE_FOLDERS (from data.js) includes both the public folders and one
// admin-only "backup-<folderId>" folder per public folder (see
// BACKUP_FOLDERS in data.js). Backing up a photo doesn't destroy it — it's
// moved into its folder's backup (as an `added` entry there, tagged with
// `fromFolderId`) so it can be restored later, with its unit price intact.
// Public-facing components should use `publicFolders` / `getFolder`; the
// Admin Dashboard uses `folders` (everything, including backups).

const STORAGE_KEY = "ujp_photo_patches";

// One-time reset: every unit price ever saved from the Admin Dashboard is
// zeroed out (back to "no price set") the first time this runs in a given
// browser. Flagged so it only happens once, not on every load.
const PRICE_RESET_FLAG = "ujp_photo_prices_reset_v1";

function resetAllPrices(patches) {
  const reset = {};
  for (const [folderId, patch] of Object.entries(patches)) {
    reset[folderId] = {
      ...patch,
      prices: {},
      added: (patch.added || []).map((p) => ({ ...p, price: null })),
    };
  }
  return reset;
}

function loadPatches() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    let patches = raw ? JSON.parse(raw) : {};
    if (!localStorage.getItem(PRICE_RESET_FLAG)) {
      patches = resetAllPrices(patches);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(patches));
      localStorage.setItem(PRICE_RESET_FLAG, "1");
    }
    return patches;
  } catch {
    return {};
  }
}

function savePatches(patches) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patches));
  } catch {
    /* ignore (e.g. storage full/disabled) */
  }
}

function emptyPatch() {
  return { deletedIds: [], edits: {}, prices: {}, stock: {}, added: [] };
}

// Patches saved by older versions of the app may not have every field.
function normalizePatch(patch) {
  if (!patch) return emptyPatch();
  return {
    deletedIds: patch.deletedIds || [],
    edits: patch.edits || {},
    prices: patch.prices || {},
    stock: patch.stock || {},
    added: patch.added || [],
    ...(cleanFolderDef(patch.folderDef) ? { folderDef: cleanFolderDef(patch.folderDef) } : {}),
  };
}

function applyPatch(folder, rawPatch) {
  if (!rawPatch) return folder;
  const patch = normalizePatch(rawPatch);
  const kept = folder.photos
    .filter((p) => !patch.deletedIds.includes(p.id))
    .map((p) => {
      let next = p;
      if (patch.edits[p.id] !== undefined) {
        next = { ...next, caption: patch.edits[p.id] };
      }
      if (patch.prices[p.id] !== undefined) {
        next = { ...next, price: patch.prices[p.id] };
      }
      if (patch.stock[p.id] !== undefined) {
        next = { ...next, stock: patch.stock[p.id] };
      }
      return next;
    });
  // Newly uploaded photos are shown first, so the most recent upload is
  // the first thing an admin or customer sees in the folder.
  return { ...folder, photos: [...patch.added, ...kept] };
}

const PhotoStoreContext = createContext(null);

const PUBLISHED_FLAG = "ujp_catalog_published_v1";
const readPublished = () => {
  try { return localStorage.getItem(PUBLISHED_FLAG) === "1"; } catch { return false; }
};

export function PhotoStoreProvider({ children }) {
  const [patches, setPatches] = useState(loadPatches);
  const { isAdmin } = useAuth();
  const { docs: catalogDocs, known: catalogKnown, error: catalogError } = useRemoteCatalog();
  const [published, setPublished] = useState(readPublished);

  useEffect(() => {
    savePatches(patches);
  }, [patches]);

  // Photo ids repeat across folders (each folder numbers from 1), so every
  // photo is tagged with its folderId at read time. This is what lets
  // reservations and orders refer to one unambiguous product. The tag is
  // in-memory only — it is never written into the saved patches.
  const { inventory: remoteInventory } = useRemoteInventory();
  const [remoteError, setRemoteError] = useState(null);
  // pictures picked for products that have none, waiting to be added to the project files
  const [pendingPhotos, setPendingPhotos] = useState(readPending);

  // Firebase mode: hidden / backed-up / renamed photos come from Firestore, so
  // every device shows the same catalogue. An admin whose browser still holds
  // changes that were never published keeps seeing them (merged in) until they
  // press "Publish". If the shared catalogue can't be read (rules not deployed
  // yet), fall back to this browser's own patches, exactly as before.
  const localSummary = localCatalogSummary(patches);
  const unpublished = USE_REMOTE && isAdmin && !published && localSummary.folders.length > 0;
  const sharedCatalog = USE_REMOTE && !catalogError;

  // Folders the admin created in the app ("cf-…"): their names live on the folder's own catalogue document
  // (every device) — plus, for an admin, this browser's not-yet-published ones. Each also gets a Backup folder.
  const customDefs = {};
  if (!USE_REMOTE || isAdmin) {
    for (const [id, raw] of Object.entries(patches)) {
      const fd = isCustomFolderId(id) && cleanFolderDef(raw && raw.folderDef);
      if (fd) customDefs[id] = fd;
    }
  }
  if (sharedCatalog && catalogKnown) {
    for (const [id, d] of Object.entries(catalogDocs || {})) {
      const fd = isCustomFolderId(id) && cleanFolderDef(d && d.folderDef);
      if (fd) customDefs[id] = fd;
    }
  }
  const customBase = Object.entries(customDefs).flatMap(([id, d]) => [
    { id, slug: d.slug, name: d.name, cover: "", photos: [], custom: true },
    { id: `backup-${id}`, slug: `backup-${d.slug}`, name: `Backup-${d.name}`, cover: "", photos: [], adminOnly: true, restoreTargetId: id, custom: true },
  ]);
  const allBase = [...BASE_FOLDERS, ...customBase];

  const folders = allBase.map((f) => {
    const merged = !sharedCatalog
      ? applyPatch(f, patches[f.id])
      : catalogKnown
      ? applyPatch(f, effectivePatch(catalogDocs[f.id], patches[f.id], unpublished))
      : { ...f, photos: [] }; // first visit, still loading: show nothing rather than the unfiltered catalogue
    return {
      ...merged,
      photos: merged.photos.map((raw) => {
        // a product made from a purchase bill has no picture: show a plain name card instead
        // …unless its picture file has been added to the project (src/photoFiles.js) or the admin
        // picked one on this device that is not published yet.
        const key = `${f.id}:${raw.id}`;
        // a picture file added to the project (src/photoFiles.js), or one picked on this device that is
        // not published yet, wins over the item's original picture (this is how a photo is replaced)
        const shipped = PHOTO_FILES[key] || null;
        const pend = pendingPhotos[key] || null;
        // a picture picked here counts as "waiting" until its file is the one the site serves
        const waiting = pend && shipped !== `/assets/folders/${pend.folderSlug}/${pend.fileName}` ? pend : null;
        const p = waiting
          ? { ...raw, img: waiting.dataUrl, photoPending: true }
          : shipped
          ? { ...raw, img: shipped, noPhoto: false }
          : raw.noPhoto && !raw.img
          ? { ...raw, img: noPhotoImage(raw.caption) }
          : raw;
        if (!USE_REMOTE) return { ...p, folderId: f.id };
        // Firebase mode: Firestore is the source of truth for stock and price.
        // Values left in this browser's old local data are ignored here (and
        // never deleted — the admin "Copy to Firebase" tool migrates them).
        const doc = remoteInventory[`${f.id}:${p.id}`];
        // A photo sitting in a Backup folder has no inventory document; it
        // carries the price/stock it had so a restore can bring them back.
        const keepOwn = !doc && f.adminOnly;
        return {
          ...p,
          folderId: f.id,
          stock: doc ? doc.physical : keepOwn ? p.stock ?? null : null,
          price: doc && Number.isFinite(doc.price) ? doc.price : keepOwn ? p.price ?? null : null,
        };
      }),
    };
  });

  // Runs a Firestore write and surfaces a failure (permission denied, offline,
  // "below reserved"…) instead of silently losing it.
  async function remoteCall(fn) {
    try {
      const { store } = await getBackend();
      const r = await fn(store);
      setRemoteError(r && r.ok === false ? { code: r.code, reserved: r.reserved } : null);
      return r;
    } catch (e) {
      setRemoteError({ code: (e && e.code) || "error" });
      return { ok: false, code: "error" };
    }
  }

  // Creates a new (empty) folder. Its pictures go under public/assets/folders/<slug>/ like the others.
  async function addFolder(rawName) {
    const name = String(rawName || "").trim().replace(/\s+/g, " ");
    if (!name) return { ok: false, code: "empty" };
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!slug) return { ok: false, code: "bad_name" };
    if (folders.some((f) => !f.adminOnly && (f.slug === slug || f.name.toLowerCase() === name.toLowerCase()))) return { ok: false, code: "exists" };
    const id = `cf-${slug}`;
    const r = await updatePatch(id, (patch) => ({ ...patch, folderDef: { name, slug } }));
    if (r && r.ok === false) {
      setPatches((prev) => { const n = { ...prev }; delete n[id]; return n; });
      return r;
    }
    return { ok: true, id, slug, name };
  }

  function getFolder(slug) {
    return folders.find((f) => f.slug === slug) || null;
  }

  function updatePatch(folderId, updater) {
    setPatches((prev) => {
      const current = normalizePatch(prev[folderId]);
      const next = updater(current);
      return { ...prev, [folderId]: next };
    });
    // Firebase mode: the same change is also saved to Firestore so every
    // device sees it (the local copy above stays as a backup).
    if (USE_REMOTE) return remoteCall((store) => updateCatalog(store, folderId, updater));
    return Promise.resolve({ ok: true });
  }

  // Shares this browser's old, never-published catalogue changes (hidden /
  // backed-up / renamed photos) with all devices. Merges — never overwrites —
  // what is already in Firestore, and only runs when an admin presses the button.
  async function publishCatalog() {
    const summary = localCatalogSummary(patches);
    const r = await remoteCall(async (store) => {
      for (const folderId of summary.folders) {
        const local = patches[folderId];
        await updateCatalog(store, folderId, (remote) => mergeCatalog(remote, local));
      }
      return { ok: true };
    });
    if (r && r.ok) {
      try { localStorage.setItem(PUBLISHED_FLAG, "1"); } catch { /* ignore */ }
      setPublished(true);
    }
    return { ok: !!(r && r.ok), summary };
  }

  function addPhoto(folderId, photo) {
    addPhotos(folderId, [photo]);
  }

  // Accepts a list so the admin can upload several images at once. New
  // uploads are prepended, so the most recently uploaded batch is always
  // first — both within `added` and (via applyPatch) in the folder.
  function addPhotos(folderId, photos) {
    if (!photos || photos.length === 0) return;
    const stamp = Date.now();
    updatePatch(folderId, (patch) => ({
      ...patch,
      added: [
        ...photos.map(({ img, caption, price, hash, fileName }, i) => ({
          id: `new-${stamp}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          img,
          caption: caption || "",
          price: price ?? null,
          // kept so a re-upload of the same picture can be recognised
          hash: hash ?? null,
          fileName: fileName ?? null,
        })),
        ...patch.added,
      ],
    }));
  }

  // A product with a name but no picture (created from a purchase bill). It is a normal product
  // in every way — stock, price, orders — it just shows a plain "name card" instead of a photo.
  // Resolves to the new photo id.
  async function addNewItem(folderId, caption) {
    const id = `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await updatePatch(folderId, (patch) => ({
      ...patch,
      added: [{ id, img: "", noPhoto: true, caption: String(caption || "").trim(), price: null, hash: null, fileName: null }, ...patch.added],
    }));
    return id;
  }

  // Picks a picture for a product that has none. It shows here at once; "Download photo files"
  // then gives the file to add under public/assets/folders/ so that customers see it too.
  async function setItemPhoto(folderId, photoId, file) {
    const folder = allBase.find((f) => f.id === folderId);
    const photo = folders.find((f) => f.id === folderId)?.photos.find((x) => x.id === photoId);
    if (!folder || !photo) return { ok: false, code: "not_found" };
    let dataUrl;
    try { dataUrl = await shrinkImage(file); } catch { return { ok: false, code: "not_image" }; }
    const next = {
      ...readPending(),
      [`${folderId}:${photoId}`]: {
        folderId,
        photoId,
        folderSlug: folder.slug,
        caption: photo.caption || "",
        fileName: photoFileName(photo.caption, photo.noPhoto ? photoId : photoId + Date.now().toString(36)), // a replacement gets a new file name, so no old copy is shown from the cache
        dataUrl,
      },
    };
    const saved = writePending(next);
    setPendingPhotos(next);
    return saved ? { ok: true } : { ok: true, notSaved: true };
  }

  // After they were committed to GitHub: keep showing them here until the new site is live.
  function markPhotosSaved(keys) {
    const next = { ...readPending() };
    for (const k of keys) if (next[k]) next[k] = { ...next[k], saved: true };
    writePending(next);
    setPendingPhotos(next);
  }

  function discardPendingPhoto(folderId, photoId) {
    const next = { ...readPending() };
    delete next[`${folderId}:${photoId}`];
    writePending(next);
    setPendingPhotos(next);
  }

  function updateCaption(folderId, photoId, caption) {
    updatePatch(folderId, (patch) => {
      // If this photo was added locally, edit it in place in `added`.
      const addedIndex = patch.added.findIndex((p) => p.id === photoId);
      if (addedIndex !== -1) {
        const added = [...patch.added];
        added[addedIndex] = { ...added[addedIndex], caption };
        return { ...patch, added };
      }
      return { ...patch, edits: { ...patch.edits, [photoId]: caption } };
    });
  }

  // `price` is a number (₹ per pc) or null to fall back to the default rate.
  function updatePrice(folderId, photoId, price) {
    if (USE_REMOTE) {
      return remoteCall((store) =>
        setPrice(store, `${folderId}:${photoId}`, Number.isFinite(price) ? price : null)
      );
    }
    return updatePatch(folderId, (patch) => {
      const addedIndex = patch.added.findIndex((p) => p.id === photoId);
      if (addedIndex !== -1) {
        const added = [...patch.added];
        added[addedIndex] = { ...added[addedIndex], price };
        return { ...patch, added };
      }
      if (price === null) {
        const prices = { ...patch.prices };
        delete prices[photoId];
        return { ...patch, prices };
      }
      return { ...patch, prices: { ...patch.prices, [photoId]: price } };
    });
  }

  // `stock` is the number of pieces (pc) an admin has on hand for a photo,
  // or null to clear it (no inventory limit for that item).
  function updateStock(folderId, photoId, stock) {
    if (USE_REMOTE) {
      const n = parseStock(stock);
      remoteCall((store) => setPhysical(store, `${folderId}:${photoId}`, n ?? 0));
      return;
    }
    updatePatch(folderId, (patch) => {
      const addedIndex = patch.added.findIndex((p) => p.id === photoId);
      if (addedIndex !== -1) {
        const added = [...patch.added];
        added[addedIndex] = { ...added[addedIndex], stock };
        return { ...patch, added };
      }
      if (stock === null) {
        const stockMap = { ...patch.stock };
        delete stockMap[photoId];
        return { ...patch, stock: stockMap };
      }
      return { ...patch, stock: { ...patch.stock, [photoId]: stock } };
    });
  }

  // Applies several relative stock changes in ONE state update, so a
  // dispatch touching many products either lands completely or not at all.
  // Never lets a product go below 0. deltas: [{ folderId, photoId, delta }]
  function adjustStockBatch(deltas) {
    // Firebase mode: stock only ever changes inside a Firestore transaction
    // (confirm dispatch / manual edit), never through this local helper.
    if (USE_REMOTE) return;
    setPatches((prev) => {
      const next = { ...prev };
      for (const { folderId, photoId, delta } of deltas) {
        const patch = normalizePatch(next[folderId]);
        const addedIndex = patch.added.findIndex((p) => p.id === photoId);
        if (addedIndex !== -1) {
          const added = [...patch.added];
          const current = parseStock(added[addedIndex].stock) ?? 0;
          added[addedIndex] = {
            ...added[addedIndex],
            stock: Math.max(0, current + delta),
          };
          next[folderId] = { ...patch, added };
        } else {
          const base = allBase.find((f) => f.id === folderId)?.photos.find(
            (p) => p.id === photoId
          );
          const current = parseStock(patch.stock[photoId] ?? base?.stock) ?? 0;
          next[folderId] = {
            ...patch,
            stock: { ...patch.stock, [photoId]: Math.max(0, current + delta) },
          };
        }
      }
      return next;
    });
  }

  // Adds a supplier purchase bill's pieces to stock and records the bill, once.
  // bill: { id, billNo, billDate, total, rows:[{ key, name, pieces, rate, amount }] }
  // → { ok:true } | { ok:false, code: "duplicate" | "invalid_bill" | "too_much" | "error" }
  async function receivePurchaseBill(bill) {
    if (USE_REMOTE) {
      try {
        const { store } = await getBackend();
        return await receiveBillRemote(store, bill);
      } catch {
        return { ok: false, code: "error" };
      }
    }
    const rows = (bill.rows || []).filter((r) => r && r.key && Number.isInteger(r.pieces) && r.pieces > 0);
    if (!bill.id || rows.length === 0) return { ok: false, code: "invalid_bill" };
    if (readLocalBills()[bill.id]) return { ok: false, code: "duplicate" };
    adjustStockBatch(
      rows.map((r) => {
        const i = r.key.indexOf(":");
        return { folderId: r.key.slice(0, i), photoId: r.key.slice(i + 1), delta: r.pieces };
      })
    );
    saveLocalBill(bill.id, {
      billNo: String(bill.billNo),
      billDate: bill.billDate,
      total: bill.total,
      rows,
      createdAt: new Date().toISOString(),
    });
    return { ok: true };
  }

  // Delete an applied bill and take its pieces out of stock again.
  // → { ok:true } | { ok:false, code:"not_found" | "cannot_rollback" | "error", name?, short? }
  async function rollbackPurchaseBill(billId) {
    if (USE_REMOTE) {
      try {
        const { store } = await getBackend();
        return await rollbackBillRemote(store, billId);
      } catch {
        return { ok: false, code: "error" };
      }
    }
    const bill = readLocalBills()[billId];
    if (!bill) return { ok: false, code: "not_found" };
    let reserved = {};
    try { reserved = reservedMap(JSON.parse(localStorage.getItem("ujp_orders") || "[]")); } catch { /* none */ }
    const take = new Map();
    for (const r of bill.rows || []) take.set(r.key, (take.get(r.key) || 0) + r.pieces);
    for (const [key, pieces] of take) {
      const i = key.indexOf(":");
      const photo = folders.find((f) => f.id === key.slice(0, i))?.photos.find((x) => String(x.id) === key.slice(i + 1));
      const have = parseStock(photo?.stock) ?? 0;
      if (have - pieces < (reserved[key] || 0)) {
        const name = ((bill.rows || []).find((r) => r.key === key) || {}).name || key;
        return { ok: false, code: "cannot_rollback", name, short: (reserved[key] || 0) - (have - pieces) };
      }
    }
    adjustStockBatch([...take].map(([key, pieces]) => { const i = key.indexOf(":"); return { folderId: key.slice(0, i), photoId: key.slice(i + 1), delta: -pieces }; }));
    deleteLocalBill(billId);
    return { ok: true };
  }

  function deletePhoto(folderId, photoId) {
    deletePhotos(folderId, [photoId]);
  }

  function deletePhotos(folderId, photoIds) {
    // Grab the photos' current data before they're removed, so we can copy
    // them into the folder's backup (unless it's already a backup folder).
    const folder = folders.find((f) => f.id === folderId);
    const idSet = new Set(photoIds);
    const photosToBackup =
      folder && !folder.adminOnly
        ? folder.photos.filter((p) => idSet.has(p.id))
        : [];

    updatePatch(folderId, (patch) => {
      const prices = { ...patch.prices };
      const stock = { ...patch.stock };
      photoIds.forEach((id) => {
        delete prices[id];
        delete stock[id];
      });
      return {
        ...patch,
        prices,
        stock,
        added: patch.added.filter((p) => !idSet.has(p.id)),
        deletedIds: [
          ...patch.deletedIds,
          ...photoIds.filter((id) => !patch.added.some((p) => p.id === id)),
        ],
      };
    });

    if (photosToBackup.length > 0) {
      const backupId = `backup-${folderId}`;
      // ids are made once, outside the updater, because the same change is
      // applied to this browser's copy AND to Firestore and must match.
      const stamp = Date.now();
      const bakIds = photosToBackup.map(
        (_, i) => `bak-${stamp}-${i}-${Math.random().toString(36).slice(2, 7)}`
      );
      // the wholesale price (admin-only) goes with the product into the backup
      copyWholesale(photosToBackup.map((photo, i) => ({ from: `${folderId}:${photo.id}`, to: `${backupId}:${bakIds[i]}` })));
      updatePatch(backupId, (patch) => ({
        ...patch,
        added: [
          ...patch.added,
          ...photosToBackup.map((photo, i) => ({
            id: bakIds[i],
            // a product that never had a photo stays "no photo" in Backup (its name card is drawn, not stored)
            img: photo.noPhoto ? "" : photo.img,
            ...(photo.noPhoto ? { noPhoto: true } : {}),
            caption: photo.caption,
            price: photo.price ?? null,
            hash: photo.hash ?? null,
            fileName: photo.fileName ?? null,
            stock: photo.stock ?? null,
            fromFolderId: folderId,
          })),
        ],
      }));
    }
  }

  function permanentlyDeleteBackupPhoto(backupFolderId, photoId) {
    updatePatch(backupFolderId, (patch) => ({
      ...patch,
      added: patch.added.filter((p) => p.id !== photoId),
    }));
  }

  function permanentlyDeleteBackupPhotos(backupFolderId, photoIds) {
    const idSet = new Set(photoIds);
    updatePatch(backupFolderId, (patch) => ({
      ...patch,
      added: patch.added.filter((p) => !idSet.has(p.id)),
    }));
  }

  function restorePhoto(backupFolderId, photoId) {
    restorePhotos(backupFolderId, [photoId]);
  }

  function restorePhotos(backupFolderId, photoIds) {
    const backupFolder = folders.find((f) => f.id === backupFolderId);
    if (!backupFolder) return;
    const idSet = new Set(photoIds);
    const photosToRestore = backupFolder.photos.filter((p) => idSet.has(p.id));
    if (photosToRestore.length === 0) return;

    // Remove them from the backup folder.
    updatePatch(backupFolderId, (patch) => ({
      ...patch,
      added: patch.added.filter((p) => !idSet.has(p.id)),
    }));

    // Group by the folder they should return to (normally they all share
    // the same target, since one backup folder maps to one source folder).
    const byTarget = new Map();
    photosToRestore.forEach((photo) => {
      const targetFolderId =
        photo.fromFolderId ||
        backupFolder.restoreTargetId ||
        backupFolderId.replace(/^backup-/, "");
      if (!byTarget.has(targetFolderId)) byTarget.set(targetFolderId, []);
      byTarget.get(targetFolderId).push(photo);
    });

    byTarget.forEach((photos, targetFolderId) => {
      const stamp = Date.now();
      const ids = photos.map(
        (_, i) => `restored-${stamp}-${i}-${Math.random().toString(36).slice(2, 7)}`
      );
      // A restored product gets a NEW id, so in Firebase mode its inventory
      // document is created from the stock/price it had when it was backed up
      // (never overwriting an existing one).
      copyWholesale(photos.map((photo, i) => ({ from: `${backupFolderId}:${photo.id}`, to: `${targetFolderId}:${ids[i]}` })));
      if (USE_REMOTE) {
        const seeds = photos.map((photo, i) => ({
          key: `${targetFolderId}:${ids[i]}`,
          physical: photo.stock ?? 0,
          price: photo.price ?? null,
        }));
        remoteCall((store) => seedIfMissing(store, seeds));
      }
      updatePatch(targetFolderId, (patch) => ({
        ...patch,
        added: [
          ...patch.added,
          ...photos.map((photo, i) => ({
            id: ids[i],
            img: photo.noPhoto ? "" : photo.img,
            ...(photo.noPhoto ? { noPhoto: true } : {}),
            caption: photo.caption,
            price: photo.price ?? null,
            hash: photo.hash ?? null,
            fileName: photo.fileName ?? null,
            stock: photo.stock ?? null,
          })),
        ],
      }));
    });
  }

  function resetFolder(folderId) {
    setPatches((prev) => {
      const next = { ...prev };
      delete next[folderId];
      return next;
    });
  }

  const publicFolders = folders.filter((f) => !f.adminOnly);

  return (
    <PhotoStoreContext.Provider
      value={{
        folders,
        publicFolders,
        addFolder,
        getFolder,
        addPhoto,
        addPhotos,
        updateCaption,
        updatePrice,
        updateStock,
        adjustStockBatch,
        receivePurchaseBill,
        rollbackPurchaseBill,
        addNewItem,
        setItemPhoto,
        discardPendingPhoto,
        markPhotosSaved,
        pendingPhotos,
        deletePhoto,
        deletePhotos,
        restorePhoto,
        restorePhotos,
        permanentlyDeleteBackupPhoto,
        permanentlyDeleteBackupPhotos,
        resetFolder,
        remoteError,
        unpublishedCatalog: unpublished ? localSummary : null,
        publishCatalog,
        clearRemoteError: () => setRemoteError(null),
      }}
    >
      {children}
    </PhotoStoreContext.Provider>
  );
}

export function usePhotoStore() {
  const ctx = useContext(PhotoStoreContext);
  if (!ctx) {
    throw new Error("usePhotoStore must be used inside a PhotoStoreProvider");
  }
  return ctx;
}
