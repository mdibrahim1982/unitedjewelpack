// Photos the admin picked for products that have none. They are kept in THIS browser so the
// admin sees them at once, and can be downloaded as "photo files" to put in the project
// (public/assets/folders/…) — exactly like every other product photo. Once those files are
// published, src/photoFiles.js lists them and everybody sees them.
import { PHOTO_FILES } from "./photoFiles.js";
import { makeZip } from "./zipStore.js";
import { bytesFromDataUrl } from "./imageHash.js";

const KEY = "ujp_pending_photos_v1";

export function readPending() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}
export function writePending(map) {
  try { localStorage.setItem(KEY, JSON.stringify(map)); return true; } catch { return false; }
}

const slug = (s) =>
  String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";

// File name that is safe in a URL and cannot clash with an older photo: <name>-<short id>.jpg
export function photoFileName(caption, itemId) {
  const tail = String(itemId).replace(/[^a-z0-9]/gi, "").slice(-5).toLowerCase();
  return `${slug(caption)}-${tail}.jpg`;
}

// Shrinks a picked picture to at most 1000 px and re-saves it as JPEG (keeps the site light).
export function shrinkImage(file, max = 1000, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not an image")); };
    img.src = url;
  });
}

// The new contents of src/photoFiles.js with the pending photos added to the shipped ones.
export function photoFilesSource(shipped, additions) {
  const all = { ...shipped, ...additions };
  const lines = Object.keys(all).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(all[k])},`);
  return `// Photos for products that were created without one (for example from a purchase bill).
// Same idea as the other photos in this project: the picture file lives in
// public/assets/folders/<folder>/ and is listed here, so every customer's device shows it.
//
// You normally do not edit this by hand: in the admin page press "Download photo files",
// unzip it into the project (it holds the pictures and an updated copy of this file),
// commit and push.
//
// key = "<folderId>:<photoId>"  →  value = path of the picture
export const PHOTO_FILES = {
${lines.join("\n")}
};
`;
}

// Everything still waiting to be published, as { key → { path, bytes } }.
export function pendingFiles(pending, shipped = PHOTO_FILES) {
  const out = {};
  for (const [key, p] of Object.entries(pending)) {
    if (!p || !p.dataUrl) continue;
    const path = `/assets/folders/${p.folderSlug}/${p.fileName}`;
    if (shipped[key] === path) continue; // this very file is already published
    const bytes = bytesFromDataUrl(p.dataUrl);
    if (!bytes) continue;
    out[key] = { path, bytes };
  }
  return out;
}

export function buildPhotoKit(pending, shipped = PHOTO_FILES) {
  const files = pendingFiles(pending, shipped);
  const keys = Object.keys(files);
  if (keys.length === 0) return null;
  const additions = {};
  const entries = [];
  for (const k of keys) {
    additions[k] = files[k].path;
    entries.push({ name: `public${files[k].path}`, bytes: files[k].bytes });
  }
  entries.push({ name: "src/photoFiles.js", bytes: new TextEncoder().encode(photoFilesSource(shipped, additions)) });
  return { zip: makeZip(entries), count: keys.length };
}
