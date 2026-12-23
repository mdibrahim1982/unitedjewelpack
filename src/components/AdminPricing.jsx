import { readFittingTable, fittingFor, baseWithFitting } from "../fittingCharges";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { usePricing, parsePrice, formatMoney } from "../pricingStore";
import { useWholesale } from "../wholesaleStore";
import { FORMULA_DEFAULTS, computePrices } from "../priceFormula";
import { formulaWithCounts, chargeCountsFor, typedCounts } from "../chargeCounts";

// One form to price many products at once. The admin types only the BASE (cost) price per
// piece; the form works out both prices with the margin formula (priceFormula.js):
//   Retail    → the product's normal price (what customers / sales reps see and order at)
//   Wholesale → a private price, picked on the Dispatch tab when the bill is made
// The two worked-out boxes can still be changed by hand before saving. Pick a folder, tick the
// products (the folder's backup copies are listed too) and apply. An empty box means "leave that
// price as it is".
const FORMULA_KEY = "ujp_price_formula_v1";
export function readFormula() {
  try {
    const saved = JSON.parse(localStorage.getItem(FORMULA_KEY) || "null");
    if (saved && typeof saved === "object") return { ...FORMULA_DEFAULTS, ...saved };
  } catch {
    /* ignore */
  }
  return { ...FORMULA_DEFAULTS };
}

export default function AdminPricing() {
  const { t, lang } = useLanguage();
  const { folders, publicFolders, updatePrice } = usePhotoStore();
  const { unitPriceOf, hasOwnPrice } = usePricing();
  const { wholesaleOf, baseOf, setWholesaleMany } = useWholesale();

  const [folderId, setFolderId] = useState(""); // "" = All folders
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState({});
  const [retail, setRetail] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  // base price → both prices, by the formula
  const [base, setBase] = useState("");
  const [formula, setFormula] = useState(readFormula);
  const roundIt = true; // prices always go UP to the next 5 paise
  const [typed, setTyped] = useState({}); // item key → { p, f } counts typed for items not in the printing/fitting list
  const [addFit, setAddFit] = useState(false); // typed base is the bill rate: add each item's own fitting
  const skipCalc = useRef(null); // base text just filled in from a product: leave its saved prices alone

  // "" = All folders: every product of every folder, otherwise just the chosen folder
  const rows = useMemo(() => {
    const list = [];
    for (const pf of publicFolders) {
      if (folderId && pf.id !== folderId) continue;
      const bk = folders.find((f) => f.id === `backup-${pf.id}`);
      const fname = translateFolderName(lang, pf.slug, pf.name);
      for (const p of pf.photos) list.push({ folderId: pf.id, photo: p, backup: false, folderName: fname });
      if (bk) for (const p of bk.photos) list.push({ folderId: bk.id, photo: p, backup: true, folderName: fname });
    }
    const q = search.trim().toLowerCase();
    return q ? list.filter((r) => String(r.photo.caption || "").toLowerCase().includes(q)) : list;
  }, [folders, publicFolders, folderId, search, lang]);

  const keyOf = (r) => `${r.folderId}:${r.photo.id}`;
  const picked = rows.filter((r) => selected[keyOf(r)]);
  // the counts of the ticked items, when they all share the same ones (list or typed)
  const sharedCounts = (() => {
    const all = picked.map((r) => chargeCountsFor(r.photo.caption, r.folderId) || typedCounts(typed[keyOf(r)]?.p, typed[keyOf(r)]?.f));
    if (all.length === 0 || all.some((c) => !c)) return null;
    return all.every((c) => c.print === all[0].print && c.fit === all[0].fit) ? all[0] : null;
  })();
  // Retail and wholesale come from the base (rate + velvet) by the formula, with the printing and fitting
  // counts of the ticked items when they all share the same ones.
  const result = useMemo(() => {
    const f = sharedCounts ? { ...formula, printQty: sharedCounts.print, fittingQty: sharedCounts.fit } : formula;
    return computePrices({ ...f, cost: base });
  }, [formula, base, sharedCounts && sharedCounts.print, sharedCounts && sharedCounts.fit]);

  // whenever the base price (or the formula) changes, the two price boxes are filled in
  useEffect(() => {
    if (skipCalc.current !== null && skipCalc.current === base) { skipCalc.current = null; return; }
    skipCalc.current = null;
    if (!result.ok) return;
    const fmt = (rounded, exact) => String(roundIt ? rounded : Math.round(exact * 100) / 100);
    setRetail(fmt(result.retailRounded, result.retail));
    setWholesale(fmt(result.wholesaleRounded, result.wholesale));
  }, [base, formula, roundIt, addFit]); // eslint-disable-line react-hooks/exhaustive-deps


  function changeFolder(id) {
    setFolderId(id);
    setSelected({});
    setSearch("");
    setMessage(null);
  }
  // ticking one product fills the boxes at the bottom with the prices it already has
  function toggleRow(r, on) {
    const k = keyOf(r);
    setSelected((sel) => ({ ...sel, [k]: on }));
    if (!on) return;
    const b = baseOf(r.folderId, r.photo.id);
    const w = wholesaleOf(r.folderId, r.photo.id);
    const rt = hasOwnPrice(r.photo) ? unitPriceOf(r.photo) : null;
    if (b === null && w === null && rt === null) return;
    const bs = b === null ? "" : String(b);
    if (bs !== base) skipCalc.current = bs;
    setBase(bs);
    setRetail(rt === null ? "" : String(rt));
    setWholesale(w === null ? "" : String(w));
    setAddFit(false);
    setMessage(null);
  }
  // Clear: un-tick every product AND empty the boxes at the bottom
  const clearSelection = () => {
    setSelected({});
    skipCalc.current = null;
    setBase("");
    setRetail("");
    setWholesale("");
    setAddFit(false);
    setTyped({});
    setMessage(null);
  };

  function setFormulaField(name, value) {
    setFormula((f) => {
      const next = { ...f, [name]: value };
      try {
        localStorage.setItem(FORMULA_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const retailText = retail.trim();
  const wholesaleText = wholesale.trim();
  const retailNum = retailText === "" ? null : parsePrice(retailText);
  const wholesaleNum = wholesaleText === "" ? null : parsePrice(wholesaleText);
  const baseText = base.trim();
  const baseNum = baseText === "" ? null : parsePrice(baseText);
  const wholesaleAboveRetail = retailNum !== null && wholesaleNum !== null && wholesaleNum > retailNum;

  // The typed number is a bill rate: velvet & paper is added to it ONCE. If it is the item's own saved base
  // (filled in by ticking the item), the velvet is already in it, so it is not added again.
  function costFor(r, table) {
    const saved = baseOf(r.folderId, r.photo.id);
    if (saved !== null && baseNum !== null && Math.abs(saved - baseNum) < 0.005) return baseNum;
    return baseWithFitting(baseNum, r.photo.caption, table);
  }

  async function apply(e) {
    e.preventDefault();
    if (busy) return;
    if (addFit && (baseText === "" || baseNum === null)) return setMessage({ type: "error", text: t("pr_errFitBase") });
    if (!addFit && baseText === "" && retailText === "" && wholesaleText === "") return setMessage({ type: "error", text: t("pr_errEmpty") });
    if (!addFit && ((baseText !== "" && baseNum === null) || (retailText !== "" && retailNum === null) || (wholesaleText !== "" && wholesaleNum === null))) {
      return setMessage({ type: "error", text: t("pr_errPrice") });
    }
    if (picked.length === 0) return setMessage({ type: "error", text: t("pr_errNone") });
    setBusy(true);
    try {
      if (addFit) {
        // each item: base = typed rate + its own fitting, retail and wholesale from the formula
        const table = readFittingTable();
        const missing = picked.filter((r) => !chargeCountsFor(r.photo.caption, r.folderId) && !typedCounts(typed[keyOf(r)]?.p, typed[keyOf(r)]?.f));
        if (missing.length) return setMessage({ type: "error", text: t("pr_errCounts") + " " + missing.slice(0, 5).map((r) => r.photo.caption).join(", ") });
        const plan = picked.map((r) => {
          const tc = typed[keyOf(r)];
          const counts = chargeCountsFor(r.photo.caption, r.folderId) || typedCounts(tc?.p, tc?.f);
          const cost = costFor(r, table); // rate + velvet & paper (added once)
          const c = computePrices({ ...formulaWithCounts(formula, r.photo.caption, r.folderId, counts), cost });
          return { r, b: cost, c }; // the saved base is rate + velvet & paper; printing and fitting only go into retail / wholesale
        });
        if (plan.some((x) => !x.c.ok)) return setMessage({ type: "error", text: t("pr_errPrice") });
        const pick = (c, k) => (roundIt ? c[k + "Rounded"] : Math.round(c[k] * 100) / 100);
        plan.forEach((x) => updatePrice(x.r.folderId, x.r.photo.id, pick(x.c, "retail")));
        const res = await setWholesaleMany(plan.map((x) => ({ folderId: x.r.folderId, photoId: x.r.photo.id, price: pick(x.c, "wholesale"), base: x.b })));
        setMessage(res && res.ok ? { type: "ok", text: t("pr_appliedFit", { n: plan.length }) } : { type: "error", text: t("pr_errSave") });
        return;
      }
      if (retailNum !== null) picked.forEach((r) => updatePrice(r.folderId, r.photo.id, retailNum));
      let ok = true;
      if (wholesaleNum !== null || baseNum !== null) {
        const res = await setWholesaleMany(
          picked.map((r) => ({
            folderId: r.folderId,
            photoId: r.photo.id,
            ...(wholesaleNum !== null ? { price: wholesaleNum } : {}),
            ...(baseNum !== null ? { base: baseNum } : {}),
          }))
        );
        ok = !!(res && res.ok);
      }
      setMessage(
        ok
          ? {
              type: "ok",
              text: t("pr_applied", {
                n: picked.length,
                retail: retailNum !== null ? formatMoney(retailNum) : "—",
                wholesale: wholesaleNum !== null ? formatMoney(wholesaleNum) : "—",
              }),
            }
          : { type: "error", text: t("pr_errSave") }
      );
    } finally {
      setBusy(false);
    }
  }

  const formulaInput = (name, label) => (
    <label className="pr-calc-field">
      <span>{label}</span>
      <input className="field-input" inputMode="decimal" value={formula[name]} onChange={(e) => setFormulaField(name, e.target.value)} />
    </label>
  );

  return (
    <div className="admin-pricing" data-testid="admin-pricing">
      <h2 className="serif admin-pricing-title">{t("pr_title")}</h2>
      <p className="admin-pricing-intro">{t("pr_intro")}</p>

      <form className="admin-pricing-form" onSubmit={apply}>
        <label className="pr-field">
          <span>{t("pr_folder")}</span>
          <select className="field-input" value={folderId} onChange={(e) => changeFolder(e.target.value)} data-testid="pr-folder">
            <option value="">{t("pr_allFolders")} ({publicFolders.reduce((n, f) => n + f.photos.length + (folders.find((x) => x.id === `backup-${f.id}`)?.photos.length || 0), 0)})</option>
            {publicFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {translateFolderName(lang, f.slug, f.name)} ({f.photos.length + (folders.find((x) => x.id === `backup-${f.id}`)?.photos.length || 0)})
              </option>
            ))}
          </select>
        </label>

        <details className="pr-calc">
          <summary>{t("pr_formulaTitle")}</summary>
          <p className="pr-hint">{t("pr_formulaHint")}</p>
          <p className="pr-hint">{t("pr_countsHint")}</p>
          <div className="pr-calc-grid">
            {formulaInput("pcsPerSet", t("pr_pcs"))}
            {formulaInput("taxPct", t("pr_tax"))}
            {formulaInput("printQty", t("pr_printQty"))}
            {formulaInput("printRate", t("pr_printRate"))}
            {formulaInput("fittingQty", t("pr_fitQty"))}
            {formulaInput("fittingRate", t("pr_fitRate"))}
            {formulaInput("retailMarginPct", t("pr_retailMargin"))}
            {formulaInput("wholesaleMarginPct", t("pr_wholesaleMargin"))}
          </div>
          {result.ok && (
            <p className="pr-hint" data-testid="pr-calc-exact">
              {t("pr_exact", { retail: result.retail, wholesale: result.wholesale })}
            </p>
          )}
        </details>

        <div className="pr-row pr-tools">
          <input className="field-input pr-search" type="search" placeholder={t("pr_search")} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>

        <div className="pr-table-wrap">
          <table className="pr-table">
            <thead>
              <tr>
                <th />
                <th />
                <th>{t("pr_colProduct")}</th>
                <th>{t("pr_colBase")}</th>
                <th>{t("pr_colRetail")}</th>
                <th>{t("pr_colWholesale")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const k = keyOf(r);
                const w = wholesaleOf(r.folderId, r.photo.id);
                const bs = baseOf(r.folderId, r.photo.id);
                return (
                  <tr key={k} className={selected[k] ? "pr-row-on" : ""} data-testid="pr-item">
                    <td>
                      <input type="checkbox" checked={!!selected[k]} onChange={(e) => toggleRow(r, e.target.checked)} aria-label={r.photo.caption || ""} />
                    </td>
                    <td>{r.photo.img && <img className="pr-thumb" src={r.photo.img} alt="" loading="lazy" />}</td>
                    <td>
                      {r.photo.caption || "—"}
                      {!folderId && <small className="pr-folder-tag"> · {r.folderName}</small>}
                    </td>
                    <td data-testid="pr-base-cell">{bs !== null ? formatMoney(bs) : <span className="pr-none">—</span>}</td>
                    <td>{hasOwnPrice(r.photo) ? formatMoney(unitPriceOf(r.photo)) : <span className="pr-none">{t("pr_notSet")}</span>}</td>
                    <td>{w !== null ? formatMoney(w) : <span className="pr-none">{t("pr_notSet")}</span>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="pr-none">{t("pr_noProducts")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* stays at the bottom of the screen while the product list is scrolled */}
        <div className="pr-dock" data-testid="pr-dock">
          <div className="pr-dock-inputs">
            <label className="pr-field">
              <span>{t("pr_base")}</span>
              <input className="field-input" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} placeholder="3.75" data-testid="pr-base" />
            </label>
            <label className="pr-field">
              <span>{t("pr_retail")}</span>
              <input className="field-input" inputMode="decimal" value={retail} onChange={(e) => setRetail(e.target.value)} placeholder="0" data-testid="pr-retail" disabled={addFit} />
            </label>
            <label className="pr-field">
              <span>{t("pr_wholesale")}</span>
              <input className="field-input" inputMode="decimal" value={wholesale} onChange={(e) => setWholesale(e.target.value)} placeholder="0" data-testid="pr-wholesale" disabled={addFit} />
            </label>
          </div>
          <label className="pr-check pr-fit" data-testid="pr-fit">
            <input type="checkbox" checked={addFit} data-testid="pr-addfit" onChange={(e) => setAddFit(e.target.checked)} />
            <span>{t("pr_addFit")}</span>
          </label>
          {addFit && (
            <p className="pr-hint" data-testid="pr-fit-hint">
              {picked.length === 0
                ? t("pr_fitPickFirst")
                : picked.slice(0, 6).map((r) => {
                    const f = fittingFor(r.photo.caption, readFittingTable());
                    const b = baseNum === null ? null : costFor(r, readFittingTable());
                    return `${r.photo.caption}: ${f ? "+₹" + f.perPiece.toFixed(2) : t("pr_noFit")}${b === null ? "" : " → ₹" + b.toFixed(2)}`;
                  }).join(" · ") + (picked.length > 6 ? ` · +${picked.length - 6}` : "")}
            </p>
          )}
          {addFit && picked.filter((r) => !chargeCountsFor(r.photo.caption, r.folderId)).slice(0, 12).map((r) => (
            <div className="pr-hint" key={keyOf(r)} data-testid="pr-counts-row">
              <span>{r.photo.caption}: </span>
              <input className="field-input" inputMode="numeric" placeholder={t("pr_printCount")} value={typed[keyOf(r)]?.p ?? ""} data-testid="pr-printcount" onChange={(e) => setTyped({ ...typed, [keyOf(r)]: { ...typed[keyOf(r)], p: e.target.value } })} />
              <input className="field-input" inputMode="numeric" placeholder={t("pr_fitCount")} value={typed[keyOf(r)]?.f ?? ""} data-testid="pr-fitcount" onChange={(e) => setTyped({ ...typed, [keyOf(r)]: { ...typed[keyOf(r)], f: e.target.value } })} />
            </div>
          ))}
          {wholesaleAboveRetail && !addFit && <p className="pr-warn" data-testid="pr-warn">{t("pr_warnWhole")}</p>}
          {message && (
            <p className={"pr-msg " + (message.type === "ok" ? "pr-msg-ok" : "pr-msg-err")} role="status" data-testid="pr-msg">
              {message.text}
            </p>
          )}
          <div className="pr-actions">
            <span className="pr-count">{t("pr_selected", { n: picked.length })}</span>
            <button type="button" className="btn btn-ghost" onClick={clearSelection} data-testid="pr-clear">
              {t("pr_clearSel")}
            </button>
            <button type="submit" className="btn btn-solid" disabled={busy} data-testid="pr-apply">
              {t("pr_apply", { n: picked.length })}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
