// A product created from a purchase bill has no photo. Everything that shows a product picture
// needs *something* to show, so it gets a plain card with the item's name on it.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function wrap(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > 16 && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

export function noPhotoImage(name) {
  const lines = wrap(name);
  const y0 = 150 - ((lines.length - 1) * 17);
  const text = lines.map((l, i) => `<text x="200" y="${y0 + i * 34}" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" font-weight="700" fill="#7a1219">${esc(l)}</text>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#fbe9e9"/><rect x="12" y="12" width="376" height="276" rx="14" fill="none" stroke="#e3b4b4" stroke-width="2" stroke-dasharray="8 6"/>${text}<text x="200" y="272" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="#a05a5a">No photo</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
