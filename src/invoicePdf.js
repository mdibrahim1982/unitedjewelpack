// ===================== Invoice (bill) PDF =====================
// A small, dependency-free PDF writer that lays out a bill like the shop's
// "Khata Book" invoice: header, "Bill and Ship To" box with the total and an
// UNPAID stamp, an items table, totals, terms, signature line.
//
// It uses the PDF's built-in Helvetica fonts (no font files to load), so the
// bill is plain Latin text: ₹ is written as "Rs", other characters the fonts
// don't have become "?". Everything is laid out in a 662 × 937 "pixel" page
// (A4 proportions) and scaled to A4 points, so the numbers below read like CSS.

// Helvetica character widths (1/1000 em) for ASCII 32–126 — regular and bold.
const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

const PAGE_W = 662;
const PAGE_H = 937;
const A4_W = 595.28;
const S = A4_W / PAGE_W;
const RED = "#C8102E";

export function formatIndian(n) {
  const v = Math.round(Number(n) || 0);
  const neg = v < 0 ? "-" : "";
  let s = String(Math.abs(v));
  if (s.length > 3) {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    s = `${rest},${last3}`;
  }
  return neg + s;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n) {
  const out = [];
  if (n >= 100) {
    out.push(ONES[Math.floor(n / 100)], "Hundred");
    n %= 100;
  }
  if (n >= 20) {
    out.push(TENS[Math.floor(n / 10)]);
    n %= 10;
  }
  if (n > 0) out.push(ONES[n]);
  return out.join(" ");
}

// 6094 → "Six Thousand Ninety Four rupees only" (Indian system: lakh, crore).
export function amountInWords(amount) {
  let n = Math.round(Math.abs(Number(amount) || 0));
  if (n === 0) return "Zero rupees only";
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below1000(lakh)} Lakh`);
  if (thousand) parts.push(`${below1000(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return `${parts.join(" ")} rupees only`;
}

// Keep only what the built-in fonts can draw.
function clean(text) {
  return String(text ?? "")
    .replace(/₹/g, "Rs ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\x20-\x7e]/g, "?");
}

function textWidth(text, size, bold) {
  const table = bold ? W_BOLD : W_REG;
  let w = 0;
  for (const ch of clean(text)) w += table[ch.charCodeAt(0) - 32] ?? 556;
  return (w * size) / 1000;
}

function esc(text) {
  return clean(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

const num = (v) => (Math.round(v * 100) / 100).toString();
function rgb(hex) {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => num(parseInt(h.slice(i, i + 2), 16) / 255)).join(" ");
}

class Page {
  constructor() {
    this.ops = [];
    this.cmds = []; // the same drawing, as plain commands, for the picture version of the bill
  }
  px(x) { return x * S; }
  py(y) { return (PAGE_H - y) * S; }
  rect(x, y, w, h, { fill, stroke, lw = 1, r = 0 } = {}) {
    this.cmds.push({ t: "rect", x, y, w, h, fill, stroke, lw, r });
    const X = this.px(x), Y = this.py(y + h), W = w * S, H = h * S, R = Math.min(r * S, W / 2, H / 2);
    const o = this.ops;
    if (fill) o.push(`${rgb(fill)} rg`);
    if (stroke) o.push(`${rgb(stroke)} RG ${num(lw * S)} w`);
    if (R > 0) {
      const k = 0.5523 * R;
      o.push(
        `${num(X + R)} ${num(Y)} m ${num(X + W - R)} ${num(Y)} l ` +
          `${num(X + W - R + k)} ${num(Y)} ${num(X + W)} ${num(Y + R - k)} ${num(X + W)} ${num(Y + R)} c ` +
          `${num(X + W)} ${num(Y + H - R)} l ` +
          `${num(X + W)} ${num(Y + H - R + k)} ${num(X + W - R + k)} ${num(Y + H)} ${num(X + W - R)} ${num(Y + H)} c ` +
          `${num(X + R)} ${num(Y + H)} l ` +
          `${num(X + R - k)} ${num(Y + H)} ${num(X)} ${num(Y + H - R + k)} ${num(X)} ${num(Y + H - R)} c ` +
          `${num(X)} ${num(Y + R)} l ` +
          `${num(X)} ${num(Y + R - k)} ${num(X + R - k)} ${num(Y)} ${num(X + R)} ${num(Y)} c h`
      );
    } else {
      o.push(`${num(X)} ${num(Y)} ${num(W)} ${num(H)} re`);
    }
    o.push(fill && stroke ? "B" : fill ? "f" : "S");
  }
  line(x1, y1, x2, y2, color = "#000000", lw = 1) {
    this.cmds.push({ t: "line", x1, y1, x2, y2, color, lw });
    this.ops.push(`${rgb(color)} RG ${num(lw * S)} w ${num(this.px(x1))} ${num(this.py(y1))} m ${num(this.px(x2))} ${num(this.py(y2))} l S`);
  }
  circle(cx, cy, r, color, lw) {
    this.cmds.push({ t: "circle", cx, cy, r, color, lw });
    const X = this.px(cx), Y = this.py(cy), R = r * S, k = 0.5523 * R;
    this.ops.push(
      `${rgb(color)} RG ${num(lw * S)} w ${num(X + R)} ${num(Y)} m ` +
        `${num(X + R)} ${num(Y + k)} ${num(X + k)} ${num(Y + R)} ${num(X)} ${num(Y + R)} c ` +
        `${num(X - k)} ${num(Y + R)} ${num(X - R)} ${num(Y + k)} ${num(X - R)} ${num(Y)} c ` +
        `${num(X - R)} ${num(Y - k)} ${num(X - k)} ${num(Y - R)} ${num(X)} ${num(Y - R)} c ` +
        `${num(X + k)} ${num(Y - R)} ${num(X + R)} ${num(Y - k)} ${num(X + R)} ${num(Y)} c S`
    );
  }
  // (x, y) = left / right / centre of the text and its BASELINE.
  text(str, x, y, { size = 13, bold = false, italic = false, color = "#222222", align = "left", angle = 0 } = {}) {
    this.cmds.push({ t: "text", str: clean(str), x, y, size, bold, italic, color, align, angle });
    const w = textWidth(str, size, bold);
    const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    const font = bold ? "F2" : italic ? "F3" : "F1";
    const X = this.px(left), Y = this.py(y);
    const a = (angle * Math.PI) / 180;
    const c = num(Math.cos(a)), s = num(Math.sin(a));
    if (angle) {
      // rotate about the text's own centre
      const cx = this.px(x), cy = Y;
      this.ops.push(`q ${c} ${s} ${-s} ${c} ${num(cx)} ${num(cy)} cm BT /${font} ${num(size * S)} Tf ${rgb(color)} rg ${num(-(w * S) / 2)} 0 Td (${esc(str)}) Tj ET Q`);
    } else {
      this.ops.push(`BT /${font} ${num(size * S)} Tf ${rgb(color)} rg ${num(X)} ${num(Y)} Td (${esc(str)}) Tj ET`);
    }
  }
  alpha(on) {
    this.cmds.push({ t: "alpha", on });
    this.ops.push(on ? "q /GS1 gs" : "Q");
  }
}

// Shrink a long product name to fit its column.
function fitText(page, str, x, y, maxW, opts) {
  let size = opts.size;
  while (size > 9 && textWidth(str, size, opts.bold) > maxW) size -= 0.5;
  let s = clean(str);
  if (textWidth(s, size, opts.bold) > maxW) {
    while (s.length > 1 && textWidth(`${s}..`, size, opts.bold) > maxW) s = s.slice(0, -1);
    s += "..";
  }
  page.text(s, x, y, { ...opts, size });
}

const ROW_H = 36.5;
const HEAD_H = 47;
const COL = { no: 35, item: 92, price: 335, qty: 418, rate: 502, total: 627 };
const BOTTOM = PAGE_H - 62; // keep clear of the red footer bar

export function buildInvoicePdf(inv) {
  return assemble(layoutInvoice(inv));
}

function layoutInvoice(inv) {
  const biz = {
    name: "United Jewel Pack",
    line1: "Melapalayam , Tirunelveli",
    line2: "Tirunelveli 627005",
    phone: "9444492852",
    ...(inv.business || {}),
  };
  const rows = inv.rows || [];
  const hasBalance = Number.isFinite(inv.oldBalance);
  const extraRows = [];
  if (Number(inv.extra) > 0) extraRows.push(["Extra charge", Number(inv.extra)]);
  if (Number(inv.roundOff) !== 0 && Number.isFinite(inv.roundOff))
    extraRows.push(["Round off", Number(inv.roundOff)]);
  const tailCount = 1 + extraRows.length; // sub-total + extras

  const pages = [];
  const newPage = () => {
    const p = new Page();
    pages.push(p);
    p.rect(10, 8, 640, 4, { fill: RED });
    p.rect(10, 909, 640, 10, { fill: RED });
    return p;
  };

  // ---------- first page header + bill-to box ----------
  let page = newPage();
  page.rect(10, 26, 20, 20, { fill: RED, r: 4 });
  page.text("U", 20, 41, { size: 14, bold: true, color: "#FFFFFF", align: "center" });
  page.text(biz.name, 34, 46, { size: 20 });
  page.text(biz.line1, 34, 70, { size: 14, color: "#333333" });
  page.text(biz.line2, 34, 89, { size: 14, color: "#333333" });
  page.text(`Phone: ${biz.phone}`, 34, 107, { size: 13, italic: true, color: "#6B7280" });
  page.text(`Invoice No.${inv.invoiceNo}`, 648, 68, { size: 22, align: "right", color: "#111111" });
  page.text(`Invoice Date: ${inv.dateText}`, 648, 96, { size: 12, align: "right", color: "#333333" });

  page.rect(10, 125, 640, 160, { fill: "#FFFAF9", stroke: RED, lw: 1, r: 8 });
  page.text("Bill and Ship To", 21, 146, { size: 14, color: "#6B7280" });
  fitText(page, inv.shopName || "-", 21, 174, 360, { size: 16, color: "#111111" });
  page.text(`Phone: ${inv.mobile || "-"}`, 21, 198, { size: 12.5, color: "#111111" });
  if (inv.location) page.text(`Location: ${inv.location}`, 21, 218, { size: 12, italic: true, color: "#6B7280" });
  // UNPAID stamp
  page.alpha(true);
  page.circle(515, 157, 38, RED, 2.2);
  page.circle(515, 157, 31, RED, 1);
  page.text("UNPAID", 515, 165, { size: 16, bold: true, color: RED, align: "center", angle: 20 });
  page.alpha(false);
  page.text("Total amount", 638, 168, { size: 13, align: "right", color: "#444444" });
  page.text(formatIndian(inv.total), 638, 203, { size: 34, bold: true, align: "right", color: "#111111" });
  page.text(amountInWords(inv.total), 638, 236, { size: 12, italic: true, align: "right", color: "#6B7280" });
  page.text("Invoice: Unpaid", 638, 262, { size: 12, align: "right", color: RED });

  // ---------- items table (paginated) ----------
  let tableTop = 295;
  let i = 0;
  const drawHeader = (p, top) => {
    p.text("#", COL.no, top + 31, { size: 12.5, color: "#111111" });
    p.text("Item Details", COL.item, top + 31, { size: 12.5, color: "#111111" });
    p.text("Price/Unit", COL.price, top + 31, { size: 12.5, align: "right", color: "#111111" });
    p.text("Qty", COL.qty, top + 31, { size: 12.5, align: "right", color: "#111111" });
    p.text("Rate", COL.rate, top + 31, { size: 12.5, align: "right", color: "#111111" });
    p.text("Total", COL.total, top + 31, { size: 12.5, align: "right", color: "#111111" });
    p.line(21, top + HEAD_H, 640, top + HEAD_H, "#111111", 1.2);
  };

  let lastRowsEnd = 0;
  let totalAfterRows = 0;
  while (true) {
    const startY = tableTop + HEAD_H;
    const capacity = Math.max(1, Math.floor((BOTTOM - startY - 14) / ROW_H));
    const remaining = rows.length - i;
    const isLast = remaining <= capacity;
    const take = isLast ? remaining : capacity;
    const tail = isLast ? tailCount : 0;
    const bodyH = (take + tail) * ROW_H;
    const boxH = HEAD_H + bodyH + 12;
    page.rect(10, tableTop, 640, boxH, { stroke: "#C9CFE0", lw: 1, r: 10 });
    // shaded "Total" column behind the item rows
    if (take > 0) page.rect(516, startY, 124, take * ROW_H, { fill: "#EEF2FA" });
    drawHeader(page, tableTop);
    for (let k = 0; k < take; k++, i++) {
      const row = rows[i];
      const top = startY + k * ROW_H;
      if (k % 2 === 1) {
        page.rect(21, top, 495, ROW_H, { fill: "#F7F9FC" });
        page.rect(516, top, 124, ROW_H, { fill: "#E9EEF8" });
      }
      const base = top + 23;
      page.text(String(i + 1).padStart(2, "0"), COL.no, base, { size: 12.5 });
      fitText(page, row.caption || "-", COL.item, base, 175, { size: 12.5 });
      page.text(`${num(row.unitPrice)}/PCS`, COL.price, base, { size: 12.5, align: "right" });
      page.text(String(row.pieces), COL.qty, base, { size: 12.5, align: "right" });
      page.text(String(num(row.amount)), COL.rate, base, { size: 12.5, align: "right" });
      page.text(String(num(row.amount)), COL.total, base, { size: 12.5, bold: true, align: "right" });
      page.line(21, top + ROW_H, 640, top + ROW_H, "#C9CFE0", 0.8);
    }
    if (isLast) {
      let y = startY + take * ROW_H;
      const totalPieces = rows.reduce((s, r) => s + r.pieces, 0);
      page.rect(21, y, 619, ROW_H, { fill: "#EEF2FA" });
      page.text("Sub-total Amount", 30, y + 22, { size: 11.5 });
      page.text(String(totalPieces), COL.qty, y + 22, { size: 11.5, align: "right" });
      page.text(String(num(inv.itemsTotal)), COL.rate, y + 22, { size: 11.5, align: "right" });
      page.text(String(num(inv.itemsTotal)), COL.total, y + 22, { size: 11.5, align: "right" });
      y += ROW_H;
      for (const [label, value] of extraRows) {
        page.text(label, 30, y + 22, { size: 11.5 });
        page.text(`${value > 0 && label === "Round off" ? "+" : ""}${num(value)}`, COL.total, y + 22, { size: 11.5, align: "right" });
        y += ROW_H;
      }
      lastRowsEnd = y;
      totalAfterRows = tableTop + boxH;
      break;
    }
    page = newPage();
    tableTop = 40;
  }

  // ---------- totals block, terms, signature ----------
  const SUMMARY_H = 150 + (hasBalance ? 52 : 0);
  const FOOTER_H = 115;
  let top = totalAfterRows + 22;
  if (top + SUMMARY_H + FOOTER_H > BOTTOM + 10) {
    page = newPage();
    top = 40;
  }
  page.rect(10, top, 640, SUMMARY_H, { fill: "#F9FBFD", r: 4 });
  page.text("Terms & conditions", 32, top + 74, { size: 12, bold: true, color: "#111111" });
  page.text("1. Items once sold can't be returned", 32, top + 96, { size: 12, color: "#222222" });
  page.text("Total amount", 635, top + 40, { size: 19, align: "right", color: "#222222" });
  page.text(formatIndian(inv.total), 635, top + 76, { size: 28, bold: true, align: "right", color: "#111111" });
  let by = top + 100;
  if (hasBalance) {
    page.text(`Old Balance: ${formatIndian(inv.oldBalance)}`, 635, by + 2, { size: 12.5, align: "right", color: "#333333" });
    page.text(`Total Balance: ${formatIndian(inv.totalBalance)}`, 635, by + 22, { size: 14, bold: true, align: "right", color: RED });
    by += 46;
  }
  page.text(amountInWords(inv.total), 635, by + 8, { size: 12, italic: true, align: "right", color: "#6B7280" });
  page.text("Invoice: Unpaid", 635, by + 34, { size: 12, align: "right", color: RED });
  let fy = top + SUMMARY_H + 28;
  page.text("~ THIS IS A DIGITALLY CREATED INVOICE ~", PAGE_W / 2, fy, { size: 15, align: "center", color: "#4A5A7A" });
  page.text("AUTHORISED SIGNATURE", 629, fy + 46, { size: 11, align: "right", color: "#111111" });
  page.text("Thank you for the business.", 26, fy + 88, { size: 12, color: "#111111" });
  void lastRowsEnd;

  return pages;
}

// ---- The same bill as pictures (one per page), for showing on screen and for
// sending into the WhatsApp chat, where a picture is visible without opening a file.
function paintPage(ctx, cmds) {
  const FONT = 'Helvetica, Arial, "Liberation Sans", sans-serif';
  const path = (x, y, w, h, r) => {
    ctx.beginPath();
    if (r > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    else ctx.rect(x, y, w, h);
  };
  for (const c of cmds) {
    if (c.t === "rect") {
      path(c.x, c.y, c.w, c.h, c.r);
      if (c.fill) { ctx.fillStyle = c.fill; ctx.fill(); }
      if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lw; ctx.stroke(); }
    } else if (c.t === "line") {
      ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2);
      ctx.strokeStyle = c.color; ctx.lineWidth = c.lw; ctx.stroke();
    } else if (c.t === "circle") {
      ctx.beginPath(); ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      ctx.strokeStyle = c.color; ctx.lineWidth = c.lw; ctx.stroke();
    } else if (c.t === "text") {
      ctx.save();
      ctx.font = `${c.italic ? "italic " : ""}${c.bold ? "bold " : ""}${c.size}px ${FONT}`;
      ctx.fillStyle = c.color;
      ctx.textAlign = c.align;
      ctx.textBaseline = "alphabetic";
      if (c.angle) {
        ctx.translate(c.x, c.y);
        ctx.rotate((-c.angle * Math.PI) / 180); // PDF angles run anticlockwise, the canvas clockwise
        ctx.textAlign = "center";
        ctx.fillText(c.str, 0, 0);
      } else {
        ctx.fillText(c.str, c.x, c.y);
      }
      ctx.restore();
    } else if (c.t === "alpha") {
      if (c.on) { ctx.save(); ctx.globalAlpha = 0.55; } else ctx.restore();
    }
  }
}

// → [Blob, …] one JPEG per page. Needs a browser (canvas).
export async function buildInvoiceImages(inv, { scale = 2, quality = 0.92 } = {}) {
  const pages = layoutInvoice(inv);
  const out = [];
  for (const pg of pages) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(PAGE_W * scale);
    canvas.height = Math.round(PAGE_H * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    paintPage(ctx, pg.cmds);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob) out.push(blob);
  }
  return out;
}

// ---- PDF file assembly ----
function assemble(pages) {
  const objs = []; // index = object number - 1; each is a string (stream objects pre-built)
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(""); // 1 – filled below
  const pagesObj = add(""); // 2
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const f3 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>");
  const gs = add("<< /Type /ExtGState /CA 0.55 /ca 0.55 >>");
  const kids = [];
  for (const p of pages) {
    const content = p.ops.join("\n");
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pg = add(
      `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${A4_W} 841.89] ` +
        `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >> /ExtGState << /GS1 ${gs} 0 R >> >> ` +
        `/Contents ${c} 0 R >>`
    );
    kids.push(pg);
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((body, idx) => {
    offsets.push(out.length);
    out += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (Invoice ${esc(inv_title(pages))}) >> >>\nstartxref\n${xref}\n%%EOF`;
  // Everything is ASCII, so one char = one byte.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
function inv_title() {
  return "";
}
