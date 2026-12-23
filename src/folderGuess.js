// Which folder a NEW product from a purchase bill belongs in, worked out from its name.
//   1. a folder the admin chose for exactly this name before (remembered on this device)
//   2. a word in the name that says the type (ring, kammal, chain, 1x4 …)
//   3. otherwise the first folder
// The admin can always change it in the row.
const MEMORY_KEY = "ujp_bill_folder_memory_v1";

// order matters: the first matching rule wins ("Arya Bangle(Jimiki)" is a bangle box)
export const FOLDER_RULES = [
  [/\bbangle/, "bangle-boxes"],
  [/\bchain\b/, "chain-boxes"],
  [/choker/, "choker-boxes"],
  [/\bkam+al\b|\bkamal\b/, "kammal-boxes"],
  [/jimiki|jimikki|jhumka|jumka/, "jimiki-boxes"],
  [/\bring\b/, "ring-boxes"],
  [/\bcoin\b|nazia|nasia|naziya|nasiya/, "coin-boxes"],
  [/\bmini\b|\bzero\b|\bno ?1\b/, "mini-round-boxes"], // Zero and No.1 items live with the mini boxes
  [/\bno 5\b|\bno5\b/, "no-5-boxes"],
  [/\b1 ?x ?[24]\b|\bset\b/, "set-boxes"],
  [/\bzip\b|calcutta|velvet/, "zip-calcutta"],
  [/\bd ?cut\b|shopper|\bbag\b/, "d-cut-shopper-bags"],
  [/pouch/, "surukku-pouches"],
  [/\b16 ?x ?10\b/, "16x10-set"],
];

const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function readFolderMemory() {
  try { const v = JSON.parse(localStorage.getItem(MEMORY_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export function rememberFolder(name, folderId) {
  const k = plain(name);
  if (!k || !folderId) return;
  try { localStorage.setItem(MEMORY_KEY, JSON.stringify({ ...readFolderMemory(), [k]: folderId })); } catch { /* ignore */ }
}

// folders: [{ id, slug }]  → folder id
export function guessFolder(name, folders, memory = {}) {
  if (!folders || folders.length === 0) return "";
  const n = plain(name);
  const remembered = memory[n];
  if (remembered && folders.some((f) => f.id === remembered)) return remembered;
  for (const [re, slug] of FOLDER_RULES) {
    if (re.test(n)) {
      const f = folders.find((x) => x.slug === slug || x.id === slug);
      if (f) return f.id;
    }
  }
  return folders[0].id;
}
