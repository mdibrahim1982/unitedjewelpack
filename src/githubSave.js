// Saves picked photos straight into the GitHub repo (one commit), so nothing has to be unzipped
// and committed by hand. It uses a personal access token that the admin pastes on their own
// device: the token is kept only in that browser (localStorage) and is never part of the code.
import { PHOTO_FILES } from "./photoFiles.js";
import { photoFilesSource } from "./pendingPhotos.js";

export const GH_REPO = "mdibrahim1982/unitedjewelpack";
export const GH_BRANCH = "main";
const TOKEN_KEY = "ujp_github_token_v1";

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
export const setToken = (v) => { try { v ? localStorage.setItem(TOKEN_KEY, v.trim()) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } };

// text of src/photoFiles.js → { "folder:id": "/assets/…" }
export function parsePhotoFiles(text) {
  const out = {};
  const re = /^\s*"([^"]+)":\s*"([^"]+)",?\s*$/gm;
  let m;
  while ((m = re.exec(String(text || "")))) out[m[1]] = m[2];
  return out;
}

const b64ToUtf8 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const utf8ToB64 = (s) => { let bin = ""; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };

// pending: { key: { folderSlug, fileName, dataUrl } } → { ok, count } or { ok:false, code }
export async function saveToGitHub(pending, { token, fetchImpl = fetch, repo = GH_REPO, branch = GH_BRANCH, shipped = PHOTO_FILES } = {}) {
  const items = Object.entries(pending).filter(([k, p]) => p && p.dataUrl && shipped[k] !== `/assets/folders/${p.folderSlug}/${p.fileName}`);
  if (items.length === 0) return { ok: false, code: "nothing" };
  if (!token) return { ok: false, code: "no_token" };
  const base = `https://api.github.com/repos/${repo}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" };
  async function api(path, method = "GET", body) {
    const r = await fetchImpl(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) {
      const e = new Error("github " + r.status);
      e.status = r.status;
      throw e;
    }
    return r.json();
  }
  try {
    const ref = await api(`/git/ref/heads/${branch}`);
    const headSha = ref.object.sha;
    const head = await api(`/git/commits/${headSha}`);
    // the list as it is on GitHub right now (the live site may be a deploy behind)
    let current = {};
    try {
      const f = await api(`/contents/src/photoFiles.js?ref=${branch}`);
      current = parsePhotoFiles(b64ToUtf8(f.content));
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    const tree = [];
    const additions = {};
    for (const [key, p] of items) {
      const path = `public/assets/folders/${p.folderSlug}/${p.fileName}`;
      const blob = await api("/git/blobs", "POST", { content: p.dataUrl.split(",")[1], encoding: "base64" });
      tree.push({ path, mode: "100644", type: "blob", sha: blob.sha });
      additions[key] = `/assets/folders/${p.folderSlug}/${p.fileName}`;
    }
    const listBlob = await api("/git/blobs", "POST", { content: utf8ToB64(photoFilesSource(current, additions)), encoding: "base64" });
    tree.push({ path: "src/photoFiles.js", mode: "100644", type: "blob", sha: listBlob.sha });
    const newTree = await api("/git/trees", "POST", { base_tree: head.tree.sha, tree });
    const commit = await api("/git/commits", "POST", {
      message: `Add ${items.length} product photo(s) from the admin page`,
      tree: newTree.sha,
      parents: [headSha],
    });
    await api(`/git/refs/heads/${branch}`, "PATCH", { sha: commit.sha });
    return { ok: true, count: items.length, keys: items.map(([k]) => k) };
  } catch (e) {
    const s = e && e.status;
    return { ok: false, code: s === 401 ? "bad_token" : s === 403 || s === 404 ? "no_access" : s === 422 || s === 409 ? "conflict" : "network" };
  }
}
