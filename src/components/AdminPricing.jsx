import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { usePricing, parsePrice, formatMoney } from "../pricingStore";
import { useWholesale } from "../wholesaleStore";
import { FORMULA_DEFAULTS, computePrices } from "../priceFormula";
import { formulaWithCounts, chargeCountsFor, chargeKey } from "../chargeCounts";
import { useItemCharges } from "../itemChargesStore";
import { ItemPhotoButton } from "./PhotoTools";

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
  const { saved: savedCharges, saveCharges, resetCharges } = useItemCharges(); // re-renders this page when a charge is saved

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
  // true once retail / wholesale were typed or filled from a saved product: they are then applied as they are.
  // Otherwise (a base was typed) each ticked item gets its OWN retail and wholesale from the formula.
  const [manualPrices, setManualPrices] = useState(false);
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
    const all = picked.map((r) => chargeCountsFor(r.photo.caption, r.folderId));
    if (all.length === 0 || all.some((c) => !c)) return null;
    return all.every((c) => c.print === all[0].print && c.fit === all[0].fit && c.printRate === all[0].printRate && c.fittingRate === all[0].fittingRate) ? all[0] : null;
  })();
  // Retail and wholesale come from the base (rate + velvet) by the formula, with the printing and fitting
  // counts of the ticked items when they all share the same ones.
  const result = useMemo(() => {
    if (!sharedCounts) return { ok: false, code: "charges" }; // no (or different) printing & fitting charges for the ticked items
    return computePrices({ ...formulaWithCounts(formula, "", "", sharedCounts), cost: base });
  }, [formula, base, sharedCounts && sharedCounts.print, sharedCounts && sharedCounts.fit, sharedCounts && sharedCounts.printRate]);

  // whenever the base price (or the formula) changes, the two price boxes are filled in
  useEffect(() => {
    if (skipCalc.current !== null && skipCalc.current === base) { skipCalc.current = null; return; }
    skipCalc.current = null;
    if (!result.ok) {
      // a base is typed but there is no price to show (no / different charges for the ticked products): do not leave old figures there
      if (String(base).trim() !== "") { setRetail(""); setWholesale(""); }
      return;
    }
    const fmt = (rounded, exact) => String(roundIt ? rounded : Math.round(exact * 100) / 100);
    setRetail(fmt(result.retailRounded, result.retail));
    setWholesale(fmt(result.wholesaleRounded, result.wholesale));
  }, [base, formula, roundIt]); // eslint-disable-line react-hooks/exhaustive-deps

  // the printing / fitting counts of the ticked products changed (e.g. counts typed): refresh the preview
  const countsKey = sharedCounts ? [sharedCounts.print, sharedCounts.fit, sharedCounts.printRate, sharedCounts.fittingRate].join("/") : "";
  useEffect(() => {
    if (manualPrices || String(base).trim() === "" || !result.ok) return;
    const fmt = (rounded, exact) => String(roundIt ? rounded : Math.round(exact * 100) / 100);
    setRetail(fmt(result.retailRounded, result.retail));
    setWholesale(fmt(result.wholesaleRounded, result.wholesale));
  }, [countsKey]); // eslint-disable-line react-hooks/exhaustive-deps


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
    if (!on) {
      // un-ticking empties the boxes at the bottom too
      skipCalc.current = null;
      setBase("");
      setRetail("");
      setWholesale("");
      setManualPrices(false);
      setMessage(null);
      return;
    }
    const b = baseOf(r.folderId, r.photo.id);
    const w = wholesaleOf(r.folderId, r.photo.id);
    const rt = hasOwnPrice(r.photo) ? unitPriceOf(r.photo) : null;
    if (b === null && w === null && rt === null) return;
    const bs = b === null ? "" : String(b);
    if (bs !== base) skipCalc.current = bs;
    setBase(bs);
    setRetail(rt === null ? "" : String(rt));
    setWholesale(w === null ? "" : String(w));
    setManualPrices(true); // saved prices are applied as they are
    setMessage(null);
  }
  // Clear: un-tick every product AND empty the boxes at the bottom
  const clearSelection = () => {
    setSelected({});
    skipCalc.current = null;
    setBase("");
    setRetail("");
    setWholesale("");
    setManualPrices(false);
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
  const addFit = baseText !== "" && !manualPrices; // base typed: per-item calculation
  const wholesaleAboveRetail = retailNum !== null && wholesaleNum !== null && wholesaleNum > retailNum;

  // ---- printing & fitting charges per item (edited here, saved in Firestore) ----
  const [chEdit, setChEdit] = useState({}); // key → { pq, pr, fq, fr } typed but not saved yet
  const [chMsg, setChMsg] = useState(null);
  const [chOpen, setChOpen] = useState({}); // key → true: the charges form of a ticked product that already has charges was opened with "Change"
  const [chDone, setChDone] = useState({}); // key → "ok" | "error": shown next to that item's Save button
  const chValues = (r) => {
    const k = chargeKey(r.photo.caption);
    if (chEdit[k]) return chEdit[k];
    const c = chargeCountsFor(r.photo.caption, r.folderId);
    const f = (v) => (v === undefined || v === null ? "" : String(v));
    if (!c) return { pq: "", pr: "", fq: "", fr: "" };
    const rate = c.print > 0 || !c.fit ? c.printRate : c.fittingRate; // one shared ₹ each for printing and fitting
    return { pq: f(c.print), pr: f(rate), fq: f(c.fit), fr: f(rate) };
  };
  const chSet = (r, field, v) => {
    setChDone((m) => { const n = { ...m }; delete n[chargeKey(r.photo.caption)]; return n; });
    chSetValue(r, field, v);
  };
  const chSetValue = (r, field, v) => setChEdit((m) => ({ ...m, [chargeKey(r.photo.caption)]: { ...chValues(r), [field]: v, ...(field === "pr" ? { fr: v } : {}) } }));
  async function chSave(r) {
    const vals = chValues(r);
    const res = await saveCharges(r.photo.caption, String(vals.fq).trim() === "" ? { ...vals, fq: "0" } : vals); // blank fitting quantity = 0
    setChDone((m) => ({ ...m, [chargeKey(r.photo.caption)]: res.ok ? "ok" : "error" }));
    if (res.ok) {
      setChEdit((m) => { const n = { ...m }; delete n[chargeKey(r.photo.caption)]; return n; });
      setChMsg({ type: "ok", text: t("pr_chSaved", { name: r.photo.caption }) });
    } else setChMsg({ type: "error", text: res.code === "invalid" ? t("pr_chInvalid") : t("pr_errSave") });
  }
  function chCancel(r) { // drop what was typed, close the form of an item that already has charges
    const k = chargeKey(r.photo.caption);
    const drop = (m) => { const n = { ...m }; delete n[k]; return n; };
    setChEdit(drop); setChDone(drop); setChOpen(drop);
    if (!chargeCountsFor(r.photo.caption, r.folderId)) toggleRow(r, false); // nothing saved to go back to: un-tick the product
  }
  async function chReset(r) {
    const res = await resetCharges(r.photo.caption);
    setChDone((m) => { const n = { ...m }; delete n[chargeKey(r.photo.caption)]; return n; });
    setChEdit((m) => { const n = { ...m }; delete n[chargeKey(r.photo.caption)]; return n; });
    setChMsg(res.ok ? { type: "ok", text: t("pr_chResetDone", { name: r.photo.caption }) } : { type: "error", text: t("pr_errSave") });
  }

  // ---- recalculate retail and wholesale of the SHOWN products from their already saved base ----
  const [recalc, setRecalc] = useState(null); // { plan, noBase, noCounts }
  function prepareRecalc() {
    const plan = [];
    const noBase = [];
    const noCounts = [];
    for (const r of rows) {
      const b = baseOf(r.folderId, r.photo.id);
      if (!(b > 0)) { noBase.push(r.photo.caption); continue; }
      const f = formulaWithCounts(formula, r.photo.caption, r.folderId);
      if (!f) { noCounts.push(r.photo.caption); continue; }
      const c = computePrices({ ...f, cost: b });
      if (c.ok) plan.push({ r, b, c });
    }
    setRecalc({ plan, noBase, noCounts });
    setMessage(null);
  }
  // the plan belongs to the list it was made from: a new folder or search makes it out of date
  useEffect(() => { setRecalc(null); }, [folderId, search]);
  async function confirmRecalc() {
    if (!recalc || busy) return;
    setBusy(true);
    try {
      recalc.plan.forEach((x) => updatePrice(x.r.folderId, x.r.photo.id, x.c.retailRounded));
      const res = await setWholesaleMany(recalc.plan.map((x) => ({ folderId: x.r.folderId, photoId: x.r.photo.id, price: x.c.wholesaleRounded })));
      setMessage(res && res.ok ? { type: "ok", text: t("pr_recalcDone", { n: recalc.plan.length }) } : { type: "error", text: t("pr_errSave") });
      setRecalc(null);
    } finally {
      setBusy(false);
    }
  }

  async function apply(e) {
    e.preventDefault();
    if (busy) return;
    if (addFit && (baseText === "" || baseNum === null)) return setMessage({ type: "error", text: t("pr_errFitBase") });
    if (!addFit && baseText === "" && retailText === "" && wholesaleText === "") {
      if (picked.length > 0) {
        // something is ticked but nothing typed: say what is missing for it
        const names = picked.slice(0, 3).map((r) => r.photo.caption).join(", ");
        const noBase = picked.some((r) => !(baseOf(r.folderId, r.photo.id) > 0));
        const noCharges = picked.some((r) => !chargeCountsFor(r.photo.caption, r.folderId));
        return setMessage({ type: "error", text: t("pr_errTickedEmpty", { names }) + (noBase ? " " + t("pr_needBase") : "") + (noCharges ? " " + t("pr_needCharges") : "") });
      }
      return setMessage({ type: "error", text: t("pr_errEmpty") });
    }
    if (!addFit && ((baseText !== "" && baseNum === null) || (retailText !== "" && retailNum === null) || (wholesaleText !== "" && wholesaleNum === null))) {
      return setMessage({ type: "error", text: t("pr_errPrice") });
    }
    if (picked.length === 0) return setMessage({ type: "error", text: t("pr_errNone") });
    setRecalc(null);
    setBusy(true);
    try {
      if (addFit) {
        // each item: base as typed, retail and wholesale from the formula with the item's own printing / fitting counts
        const missing = picked.filter((r) => !chargeCountsFor(r.photo.caption, r.folderId));
        if (missing.length) return setMessage({ type: "error", text: t("pr_errNoCharges") + " " + missing.slice(0, 5).map((r) => r.photo.caption).join(", ") });
        const plan = picked.map((r) => {
          const counts = chargeCountsFor(r.photo.caption, r.folderId);
          const cost = baseNum; // the typed base, as it is
          const c = computePrices({ ...formulaWithCounts(formula, r.photo.caption, r.folderId, counts), cost });
          return { r, b: cost, c }; // base saved as typed; printing and fitting only go into retail / wholesale
        });
        if (plan.some((x) => !x.c.ok)) return setMessage({ type: "error", text: t("pr_errPrice") });
        const pick = (c, k) => (roundIt ? c[k + "Rounded"] : Math.round(c[k] * 100) / 100);
        plan.forEach((x) => updatePrice(x.r.folderId, x.r.photo.id, pick(x.c, "retail")));
        const res = await setWholesaleMany(plan.map((x) => ({ folderId: x.r.folderId, photoId: x.r.photo.id, price: pick(x.c, "wholesale"), base: x.b })));
        if (res && res.ok) { clearSelection(); setMessage({ type: "ok", text: t("pr_appliedFit", { n: plan.length }) }); } // done: un-tick and hide the bottom panel
        else setMessage({ type: "error", text: t("pr_errSave") });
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
      if (ok) clearSelection(); // done: un-tick and hide the bottom panel (the message below stays)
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
          <input className="field-input pr-search" data-testid="pr-search" type="search" placeholder={t("pr_search")} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>

        <p className="pr-hint pr-legend" data-testid="pr-legend"><span className="pr-legend-box" />{t("pr_missingLegend")}</p>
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
                const missing = bs === null || !chargeCountsFor(r.photo.caption, r.folderId); // base price or printing & fitting charges not set yet
                return (
                  <tr key={k} className={(selected[k] ? "pr-row-on" : "") + (missing ? " pr-row-missing" : "")} data-missing={missing ? "true" : undefined} title={missing ? t("pr_missingTip") : undefined} data-testid="pr-item">
                    <td>
                      <input type="checkbox" checked={!!selected[k]} onChange={(e) => toggleRow(r, e.target.checked)} aria-label={r.photo.caption || ""} />
                    </td>
                    <td>{r.photo.img && <img className="pr-thumb" src={r.photo.img} alt="" loading="lazy" />}{!r.backup && <ItemPhotoButton folderId={r.folderId} photo={r.photo} testId="pr-photo-add" />}</td>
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
        <div className="pr-recalcwrap">
            <div className="pr-recalc" data-testid="pr-recalc-box">
              {!recalc ? (
                <button type="button" className="btn btn-ghost" onClick={prepareRecalc} data-testid="pr-recalc">
                  {t("pr_recalc")}
                </button>
              ) : (
                <div className="pr-hint" data-testid="pr-recalc-plan">
                  <p>{t("pr_recalcPlan", { n: recalc.plan.length })}</p>
                  {recalc.noBase.length > 0 && <p>{t("pr_recalcNoBase", { n: recalc.noBase.length })}</p>}
                  {recalc.noCounts.length > 0 && <p>{t("pr_recalcNoCounts", { n: recalc.noCounts.length, names: recalc.noCounts.slice(0, 6).join(", ") })}</p>}
                  <button type="button" className="btn btn-solid" disabled={busy || recalc.plan.length === 0} onClick={confirmRecalc} data-testid="pr-recalc-confirm">
                    {t("pr_recalcConfirm", { n: recalc.plan.length })}
                  </button>{" "}
                  <button type="button" className="btn btn-ghost" onClick={() => setRecalc(null)}>
                    {t("cancel")}
                  </button>
                </div>
              )}
            </div>
          {picked.length === 0 && message && (
              <p className={"pr-msg " + (message.type === "ok" ? "pr-msg-ok" : "pr-msg-err")} role="status" data-testid="pr-msg">
                {message.text}
              </p>
            )}
        </div>
        {picked.length > 0 && (
        <div className="pr-dock" data-testid="pr-dock">
          <div className="pr-dock-inputs">
            <label className="pr-field">
              <span>{t("pr_base")}</span>
              <input className={"field-input" + (baseText === "" && picked.some((r) => !(baseOf(r.folderId, r.photo.id) > 0)) ? " field-bad" : "")} placeholder="0" inputMode="decimal" value={base} onChange={(e) => { setBase(e.target.value); setManualPrices(false); }} data-testid="pr-base" />
            </label>
            <label className="pr-field">
              <span>{t("pr_retail")}</span>
              <input className="field-input" placeholder="0" inputMode="decimal" value={retail} onChange={(e) => { setRetail(e.target.value); setManualPrices(true); }} data-testid="pr-retail" />
            </label>
            <label className="pr-field">
              <span>{t("pr_wholesale")}</span>
              <input className="field-input" placeholder="0" inputMode="decimal" value={wholesale} onChange={(e) => { setWholesale(e.target.value); setManualPrices(true); }} data-testid="pr-wholesale" />
            </label>
          </div>
          {picked.length > 0 && (() => {
            // what the ticked products still need, with the charges form right here (no scrolling up)
            const need = picked.filter((r) => !chargeCountsFor(r.photo.caption, r.folderId) || chDone[chargeKey(r.photo.caption)] || chOpen[chargeKey(r.photo.caption)]);
            const haveClosed = picked.filter((r) => !need.includes(r));
            const noBase = picked.filter((r) => !(baseOf(r.folderId, r.photo.id) > 0));
            return (
              <div className="pr-status" data-testid="pr-status">
                {baseText === "" && noBase.length > 0 && (
                  <p className="pr-warn" data-testid="pr-need-base">{t("pr_needBaseFor", { names: noBase.slice(0, 3).map((r) => r.photo.caption).join(", ") + (noBase.length > 3 ? " +" + (noBase.length - 3) : "") })}</p>
                )}
                {need.slice(0, 2).map((r) => {
                  const k = chargeKey(r.photo.caption);
                  const v = chValues(r);
                  const box = (field, label) => (
                    <label className="pr-calc-field">
                      <span>{label}</span>
                      <input className={"field-input" + (field !== "fq" && String(v[field]).trim() === "" ? " field-bad" : "")} aria-invalid={field !== "fq" && String(v[field]).trim() === ""} inputMode="decimal" value={v[field]} data-testid={"pr-in-" + field} onChange={(e) => chSet(r, field, e.target.value)} />
                    </label>
                  );
                  return (
                    <div className="pr-inline-ch" key={k} data-testid="pr-inline-ch">
                      <strong>{r.photo.caption}</strong>
                      {!chargeCountsFor(r.photo.caption, r.folderId) && <small className="pr-warn" data-testid="pr-nocharges"> · {t("pr_needChargesFor")}</small>}
                      <div className="pr-calc-grid">
                        {box("pq", t("pr_printQty"))}
                        {box("fq", t("pr_fitQty"))}
                        {box("pr", t("pr_eachRate"))}
                      </div>
                      <div className="pr-ch-btns">
                        <button type="button" className="btn btn-solid btn-sm" onClick={() => chSave(r)} data-testid="pr-in-save">{t("pr_chSave")}</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => chCancel(r)} data-testid="pr-in-cancel">{t("cancel")}</button>
                        {chDone[k] === "ok" && <span className="pr-ch-ok" role="status" data-testid="pr-in-ok">✓ {t("pr_chSavedShort")}</span>}
                        {chDone[k] === "error" && <span className="pr-warn" role="status">✗ {t("pr_errSave")}</span>}
                        {savedCharges[k] && <button type="button" className="btn btn-ghost btn-sm" onClick={() => chReset(r)} data-testid="pr-in-reset">{t("pr_chReset")}</button>}
                      </div>
                    </div>
                  );
                })}
                {haveClosed.slice(0, 3).map((r) => {
                  const c = chargeCountsFor(r.photo.caption, r.folderId);
                  const rate = c.print > 0 || !c.fit ? c.printRate : c.fittingRate;
                  return (
                    <div className="pr-inline-ch" key={chargeKey(r.photo.caption)} data-testid="pr-inline-have">
                      <strong>{r.photo.caption}</strong>
                      <small> · {t("pr_haveCharges", { p: c.print, f: c.fit, r: rate })}</small>{" "}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChOpen((m) => ({ ...m, [chargeKey(r.photo.caption)]: true }))} data-testid="pr-in-change">{t("pr_chChange")}</button>
                    </div>
                  );
                })}
                {chMsg && <p className={"pr-msg " + (chMsg.type === "ok" ? "pr-msg-ok" : "pr-msg-err")} role="status" data-testid="pr-ch-msg">{chMsg.text}</p>}
                {need.length > 2 && <p className="pr-hint">{t("pr_moreNeed", { n: need.length - 2 })}</p>}
              </div>
            );
          })()}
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
        )}
      </form>
    </div>
  );
}
