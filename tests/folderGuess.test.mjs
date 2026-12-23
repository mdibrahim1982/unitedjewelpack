import test from "node:test";
import assert from "node:assert/strict";
import { guessFolder } from "../src/folderGuess.js";

const folders = ["ring-boxes", "kammal-boxes", "jimiki-boxes", "coin-boxes", "chain-boxes", "bangle-boxes", "mini-round-boxes", "no-5-boxes", "set-boxes", "zip-calcutta", "choker-boxes", "d-cut-shopper-bags", "surukku-pouches", "16x10-set"].map((s) => ({ id: s, slug: s }));
const g = (n, m) => guessFolder(n, folders, m);

test("the type word in the name picks the folder", () => {
  assert.equal(g("R15 Kamal Sandal"), "kammal-boxes");
  assert.equal(g("Jazz Kamal Pink"), "kammal-boxes");
  assert.equal(g("R15 Small Chain Sandal"), "chain-boxes");
  assert.equal(g("Tulsi Ring Red"), "ring-boxes");
  assert.equal(g("Tulsi Jimiki Green"), "jimiki-boxes");
  assert.equal(g("N. Inox 1X4 Red"), "set-boxes");
  assert.equal(g("Inox 1X4 Fitting"), "set-boxes");
  assert.equal(g("Arya Bangle(Jimiki)(Beet)"), "bangle-boxes");
  assert.equal(g("7X6 Kalka Choker"), "choker-boxes");
  assert.equal(g("9X12 D-Cut Ivory"), "d-cut-shopper-bags");
  assert.equal(g("Star Pouch"), "surukku-pouches");
  assert.equal(g("Flower Zero Blue"), "mini-round-boxes");
  assert.equal(g("Zero Fitting"), "mini-round-boxes");
  assert.equal(g("N. Inox No.1 Sandal"), "mini-round-boxes");
  assert.equal(g("N. Inox No.1 Fitting"), "mini-round-boxes");
  assert.equal(g("N. Inox 1X4 Red"), "set-boxes");
  assert.equal(g("Nasia Red"), "coin-boxes");
  assert.equal(g("Nazia Gold"), "coin-boxes");
  assert.equal(g("N. Nasia 3X3"), "coin-boxes");
});
test("an unknown name goes to the first folder, and a remembered choice wins", () => {
  assert.equal(g("Plain Thing"), "ring-boxes");
  assert.equal(g("N. Inox No.1 Sandal", { "n inox no 1 sandal": "coin-boxes" }), "coin-boxes");
  assert.equal(g("Tulsi Ring Red", { "tulsi ring red": "chain-boxes" }), "chain-boxes");
});
