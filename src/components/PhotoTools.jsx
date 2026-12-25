import { useRef, useState } from "react";
import { useLanguage } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { buildPhotoKit } from "../pendingPhotos";
import { PHOTO_FILES } from "../photoFiles";
import { saveToGitHub, getToken, setToken } from "../githubSave";

// "Add photo" for a product that has no picture (or whose picture is waiting to be published).
export function ItemPhotoButton({ folderId, photo, testId = "photo-add" }) {
  const { t } = useLanguage();
  const { setItemPhoto, discardPendingPhoto } = usePhotoStore();
  const ref = useRef(null);
  const [msg, setMsg] = useState("");
  // any product can get a new picture (not the deleted ones in the backup folders)
  if (!photo || String(folderId).startsWith("backup-")) return null;

  async function pick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const r = await setItemPhoto(folderId, photo.id, file);
    setMsg(!r.ok ? t("ph_notImage") : r.notSaved ? t("ph_notSaved") : "");
  }

  return (
    <span className="ph-tool" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="btn btn-ghost btn-sm ph-cam" data-testid={testId} onClick={() => ref.current && ref.current.click()} title={photo.noPhoto || photo.photoPending ? (photo.photoPending ? t("ph_change") : t("ph_add")) : t("ph_change")} aria-label={photo.noPhoto && !photo.photoPending ? t("ph_add") : t("ph_change")}>
        <span aria-hidden="true">📷</span>
      </button>
      {photo.photoPending && (
        <button type="button" className="link-btn ph-x" data-testid="photo-discard" title={t("ph_discard")} aria-label={t("ph_discard")} onClick={() => discardPendingPhoto(folderId, photo.id)}>
          ✕
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" hidden data-testid={`${testId}-input`} onChange={pick} />
      {msg && <span className="pb-bad ph-msg" role="status">{msg}</span>}
    </span>
  );
}

// Shows how many chosen pictures are not in the project yet. They can be saved straight to GitHub
// (needs the admin's own token, kept only on this device) or downloaded as one zip.
export function PhotoKitBar() {
  const { t } = useLanguage();
  const { pendingPhotos, markPhotosSaved } = usePhotoStore();
  const [token, setTok] = useState(getToken());
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const published = (k) => PHOTO_FILES[k] === `/assets/folders/${pendingPhotos[k].folderSlug}/${pendingPhotos[k].fileName}`;
  const open = Object.keys(pendingPhotos).filter((k) => !published(k) && !pendingPhotos[k].saved);
  const saved = Object.keys(pendingPhotos).filter((k) => !published(k) && pendingPhotos[k].saved);
  if (open.length === 0 && saved.length === 0 && !msg) return null;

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

  async function saveGit() {
    setBusy(true);
    setMsg(null);
    const r = await saveToGitHub(pendingPhotos, { token });
    setBusy(false);
    if (r.ok) { markPhotosSaved(r.keys); setMsg({ ok: true, text: t("ph_gitDone", { n: r.count }) }); }
    else setMsg({ ok: false, text: t(`ph_git_${r.code}`) });
  }

  function keepToken() {
    setToken(draft);
    setTok(draft.trim());
    setDraft("");
  }

  return (
    <div className="ph-kit" data-testid="photo-kit">
      {open.length > 0 && (
        <>
          <p className="admin-note">{t("ph_kitHelp", { n: open.length })}</p>
          {token ? (
            <div className="ph-row">
              <button type="button" className="btn btn-solid btn-sm" data-testid="photo-git-save" disabled={busy} onClick={saveGit}>
                {busy ? t("ph_saving") : t("ph_gitBtn", { n: open.length })}
              </button>
              <button type="button" className="link-btn" data-testid="photo-token-clear" onClick={() => { setToken(""); setTok(""); }}>{t("ph_tokenForget")}</button>
            </div>
          ) : (
            <div className="ph-row">
              <input className="field-input" type="password" autoComplete="off" placeholder={t("ph_tokenHint")} value={draft} onChange={(e) => setDraft(e.target.value)} data-testid="photo-token" />
              <button type="button" className="btn btn-ghost btn-sm" data-testid="photo-token-save" disabled={!draft.trim()} onClick={keepToken}>{t("ph_tokenSave")}</button>
            </div>
          )}
          {!token && <p className="admin-note">{t("ph_tokenHelp")}</p>}
          <button type="button" className="btn btn-ghost btn-sm" data-testid="photo-kit-download" onClick={download}>
            {t("ph_kitBtn", { n: open.length })}
          </button>
        </>
      )}
      {saved.length > 0 && open.length === 0 && !msg && <p className="pb-ok">{t("ph_gitDone", { n: saved.length })}</p>}
      {msg && <p className={msg.ok ? "pb-ok" : "pb-bad"} role="status" data-testid="photo-git-msg">{msg.text}</p>}
    </div>
  );
}
