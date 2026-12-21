import { useRef, useState } from "react";
import { limitMobile } from "../customerDetails";
import { useLanguage } from "../i18n";
import { useCustomer } from "../customerStore";
import { consumeLockNotice } from "../firebase/sessionLock";
import { lookupCustomer, rememberCustomer } from "../customerDirectory";

// The default landing page for anyone who isn't signed in as staff. No
// password — it just records who is ordering, saves it on this device, and
// attaches it to every order they place.
export default function CustomerLogin({ onSalesRep, onAdmin }) {
  const { t } = useLanguage();
  const { login, lastCustomer, forgetLastCustomer } = useCustomer();
  // Pre-fill with whoever used this device last, so a returning shop only has
  // to press Continue.
  const [fields, setFields] = useState({
    shopName: lastCustomer?.shopName || "",
    location: lastCustomer?.location || "",
    mobile: lastCustomer?.mobile || "",
  });
  const [prefilled, setPrefilled] = useState(!!lastCustomer);

  function clearRemembered() {
    forgetLastCustomer();
    setFields({ shopName: "", location: "", mobile: "" });
    setErrors({});
    setPrefilled(false);
  }
  const [errors, setErrors] = useState({});
  const [blocked, setBlocked] = useState(null);
  const [busy, setBusy] = useState(false);
  // signed out here because the number was used on another device, or login refused for that reason
  const [locked, setLocked] = useState(() => consumeLockNotice());

  // fields the customer typed themselves — a lookup never overwrites those
  const typed = useRef(new Set());
  const lookupSeq = useRef(0);
  const [found, setFound] = useState(false);

  function setField(name, value) {
    if (name !== "mobile") typed.current.add(name);
    setFields((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }));
    if (name === "mobile") fillFromMobile(value);
  }

  // When a full 10-digit number is typed, fetch the shop name + location saved for it.
  async function fillFromMobile(mobile) {
    const seq = ++lookupSeq.current;
    if (mobile.length !== 10) {
      setFound(false);
      return;
    }
    const hit = await lookupCustomer(mobile);
    if (seq !== lookupSeq.current || !hit) {
      if (seq === lookupSeq.current) setFound(false);
      return;
    }
    setFields((prev) => ({
      ...prev,
      shopName: typed.current.has("shopName") && prev.shopName.trim() ? prev.shopName : hit.shopName,
      location: typed.current.has("location") && prev.location.trim() ? prev.location : hit.location,
    }));
    setErrors((prev) => ({ ...prev, shopName: undefined, location: undefined }));
    setFound(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    let result;
    try {
      result = await login(fields);
    } finally {
      setBusy(false);
    }
    setBlocked(result.blocked || null);
    setLocked(!!result.locked);
    if (!result.ok) setErrors(result.errors);
    else rememberCustomer(result.values);
  }

  const rows = [
    ["mobile", "mobileLabel", "mobilePlaceholder", "tel", "tel-national"],
    ["shopName", "shopNameLabel", "shopNamePlaceholder", "text", "organization"],
    ["location", "locationLabel", "locationPlaceholder", "text", "address-level2"],
  ];

  return (
    <section className="wrap page-section customer-login-section">
      <form className="customer-login-card" onSubmit={handleSubmit} noValidate>
        <div className="customer-login-icon" aria-hidden="true">🛍️</div>
        <h1 className="page-title serif customer-login-title">
          {t("customerLoginTitle")}
        </h1>
        <p className="page-sub">{t("customerLoginSubtitle")}</p>

        {prefilled && (
          <p className="customer-login-prefill">
            {t("autofillNote")}{" "}
            <button type="button" className="link-btn" onClick={clearRemembered}>
              {t("autofillClear")}
            </button>
          </p>
        )}

        {locked && (
          <p className="cart-notice cart-notice-error" role="alert">
            {t("loginError_session_active")}
          </p>
        )}

        {blocked && (
          <p className="cart-notice cart-notice-error" role="alert">
            {t("sessionBlockedText", {
              who: `${t(`role_${blocked.role}`)} — ${blocked.name}`,
              requested: t("role_customer"),
            })}
          </p>
        )}

        {rows.map(([name, label, placeholder, type, autoComplete]) => (
          <div className="customer-login-field" key={name}>
            <label className="field-label" htmlFor={`cust-${name}`}>
              {t(label)} <span className="required-mark">*</span>
            </label>
            <input
              id={`cust-${name}`}
              name={name}
              className={"field-input" + (errors[name] ? " field-input-error" : "")}
              type={type}
              inputMode={type === "tel" ? "numeric" : undefined}
              autoComplete={autoComplete}
              placeholder={t(placeholder)}
              value={fields[name]}
              aria-invalid={!!errors[name]}
              onChange={(e) =>
                setField(name, name === "mobile" ? limitMobile(e.target.value) : e.target.value)
              }
            />
            {name === "mobile" && found && !errors.mobile && (
              <span className="field-hint-ok" data-testid="mobile-found">{t("mobileFound")}</span>
            )}
            {errors[name] && (
              <span className="field-error-text">
                {t(errors[name] === "mobile_invalid" ? "mobileInvalid" : "fieldRequired")}
              </span>
            )}
          </div>
        ))}

        <button className="btn btn-solid customer-login-submit" type="submit" disabled={busy}>
          {t("customerLoginContinue")}
        </button>
        <p className="customer-login-note">{t("customerLoginNote")}</p>

        <div className="customer-login-staff">
          <span>{t("customerLoginStaff")}</span>
          <button type="button" className="link-btn" onClick={onSalesRep}>
            {t("salesRepLink")}
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" className="link-btn" onClick={onAdmin}>
            {t("adminLink")}
          </button>
        </div>
      </form>
    </section>
  );
}
