import test from "node:test";
import assert from "node:assert/strict";
import { saveToGitHub, parsePhotoFiles } from "../src/githubSave.js";
import { photoFilesSource } from "../src/pendingPhotos.js";

function fakeGitHub(existingList) {
  const calls = [];
  const blobs = {};
  let n = 0;
  const impl = async (url, opt = {}) => {
    const path = url.replace("https://api.github.com/repos/o/r", "");
    const method = opt.method || "GET";
    const body = opt.body ? JSON.parse(opt.body) : null;
    calls.push({ method, path, body, auth: opt.headers.Authorization });
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (path === "/git/ref/heads/main") return ok({ object: { sha: "head1" } });
    if (path === "/git/commits/head1") return ok({ tree: { sha: "tree1" } });
    if (path.startsWith("/contents/src/photoFiles.js")) return ok({ content: Buffer.from(existingList).toString("base64") });
    if (path === "/git/blobs") { const sha = "b" + ++n; blobs[sha] = body; return ok({ sha }); }
    if (path === "/git/trees") return ok({ sha: "tree2" });
    if (path === "/git/commits") return ok({ sha: "commit2" });
    if (path === "/git/refs/heads/main") return ok({});
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { impl, calls, blobs };
}

test("one commit holds the pictures and the merged photo list", async () => {
  const old = photoFilesSource({ "a:new-1": "/assets/folders/a/one.jpg" }, {});
  const gh = fakeGitHub(old);
  const pending = { "b:new-2": { folderSlug: "b", fileName: "two-x.jpg", dataUrl: "data:image/jpeg;base64,AQID" } };
  const r = await saveToGitHub(pending, { token: "T", fetchImpl: gh.impl, repo: "o/r", shipped: {} });
  assert.equal(r.ok, true);
  assert.ok(gh.calls.every((c) => c.auth === "Bearer T"));
  const tree = gh.calls.find((c) => c.path === "/git/trees").body;
  assert.deepEqual(tree.tree.map((t) => t.path), ["public/assets/folders/b/two-x.jpg", "src/photoFiles.js"]);
  assert.equal(tree.base_tree, "tree1");
  assert.equal(gh.blobs.b1.content, "AQID");
  const list = Buffer.from(gh.blobs.b2.content, "base64").toString();
  assert.deepEqual(parsePhotoFiles(list), { "a:new-1": "/assets/folders/a/one.jpg", "b:new-2": "/assets/folders/b/two-x.jpg" });
  assert.equal(gh.calls.filter((c) => c.method === "PATCH").length, 1);
});

test("no token, nothing to save, and a rejected token are reported", async () => {
  const p = { "b:new-2": { folderSlug: "b", fileName: "t.jpg", dataUrl: "data:image/jpeg;base64,AQID" } };
  assert.equal((await saveToGitHub(p, { token: "", shipped: {} })).code, "no_token");
  assert.equal((await saveToGitHub({}, { token: "T" })).code, "nothing");
  const r = await saveToGitHub(p, { token: "bad", shipped: {}, repo: "o/r", fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  assert.equal(r.code, "bad_token");
});
