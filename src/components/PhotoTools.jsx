import { useRef, useState } from "react";
import { useLanguage } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { buildPhotoKit } from "../pendingPhotos";
import { PHOTO_FILES } from "../photoFiles";

// "Add photo" for a product that has no picture (or whose picture is waiting to be published).
export function ItemPhotoButton({ folderId, photo, testId = "photo-add" }) {
  const { t } = useLanguage();
  const { setItemPhoto, discardPendingPhoto } = usePhotoStore();
  const ref = useRef(null);
  const [msg, setMsg] = useState("");
  if (!photo || !(photo.noPhoto || photo.photoPending)) return null;

  async function pick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const r = await setItemPhoto(folderId, photo.id, file);
    setMsg(!r.ok ? t("ph_notImage") : r.notSaved ? t("ph_notSaved") : "");
  }

  return (
    <span className="ph-tool" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="btn btn-ghost btn-sm" data-testid={testId} onClick={() => ref.current && ref.current.click()}>
        {photo.photoPending ? t("ph_change") : t("ph_add")}
      </button>
      {photo.photoPending && (
        <button type="button" className="link-btn" data-testid="photo-discard" onClick={() => discardPendingPhoto(folderId, photo.id)}>
          {t("ph_discard")}
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" hidden data-testid={`${testId}-input`} onChange={pick} />
      {msg && <span className="pb-bad ph-msg" role="status">{msg}</span>}
    </span>
  );
}

// Shows how many chosen pictures are not in the project yet, and downloads them as one zip.
export function PhotoKitBar() {
  const { t } = useLanguage();
  const { pendingPhotos } = usePhotoStore();
  const waiting = Object.keys(pendingPhotos).filter((k) => !PHOTO_FILES[k]);
  if (waiting.length === 0) return null;

  function download() {
    const kit = buildPhotoKit(pendingPhotos);
    if (!kit) return;
    const url = URL.createObjectURL(new Blob([kit.zip], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "photo-files.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <div className="ph-kit" data-testid="photo-kit">
      <p className="admin-note">{t("ph_kitHelp", { n: waiting.length })}</p>
      <button type="button" className="btn btn-solid btn-sm" data-testid="photo-kit-download" onClick={download}>
        {t("ph_kitBtn", { n: waiting.length })}
      </button>
    </div>
  );
}
