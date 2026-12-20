import { useLanguage } from "../i18n";

// Shown in the tab that an approve link opened, after another (signed-in) tab took over.
export default function HandedOver({ onStay }) {
  const { t } = useLanguage();
  return (
    <div className="handover" role="status">
      <h2>{t("handoverTitle")}</h2>
      <p>{t("handoverText")}</p>
      <button type="button" className="btn btn-ghost" onClick={onStay}>
        {t("handoverHere")}
      </button>
    </div>
  );
}
