import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeZip } from "../src/zipStore.js";
import { photoFilesSource, photoFileName } from "../src/pendingPhotos.js";

test("zip written by makeZip is readable by unzip", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zk-"));
  const z = path.join(dir, "a.zip");
  fs.writeFileSync(z, makeZip([
    { name: "public/assets/folders/x/a-b12.jpg", bytes: Uint8Array.from([1, 2, 3, 255, 0]) },
    { name: "src/photoFiles.js", bytes: new TextEncoder().encode("export const PHOTO_FILES = {};\n") },
  ]));
  const out = path.join(dir, "o");
  execFileSync("python3", ["-c", `import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;z.extractall(sys.argv[2])`, z, out]);
  assert.deepEqual([...fs.readFileSync(path.join(out, "public/assets/folders/x/a-b12.jpg"))], [1, 2, 3, 255, 0]);
  assert.match(fs.readFileSync(path.join(out, "src/photoFiles.js"), "utf8"), /PHOTO_FILES/);
});

test("photoFiles.js source keeps old entries and adds new ones, and is valid JS", async () => {
  const src = photoFilesSource({ "a:new-1": "/assets/folders/a/one.jpg" }, { "b:new-2": "/assets/folders/b/two.jpg" });
  const f = path.join(os.tmpdir(), `pf-${Date.now()}.mjs`);
  fs.writeFileSync(f, src);
  const m = await import(f);
  assert.deepEqual(m.PHOTO_FILES, { "a:new-1": "/assets/folders/a/one.jpg", "b:new-2": "/assets/folders/b/two.jpg" });
});

test("photo file name is url-safe and ends with the item's short id", () => {
  assert.equal(photoFileName("N. Inox 1X4 Red", "new-1766400000-ab3x9"), "n-inox-1x4-red-ab3x9.jpg");
});
