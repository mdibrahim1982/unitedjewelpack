import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";

export default function FolderGrid({ onOpenFolder }) {
  const { t, lang } = useLanguage();
  const { publicFolders } = usePhotoStore();

  return (
    <section className="wrap page-section">
      <h1 className="page-title serif">{t("homeTitle")}</h1>
      <p className="page-sub">{t("homeSubtitle")}</p>

      <div className="folder-grid">
        {publicFolders.filter((f) => !(f.custom && f.photos.length === 0)).map((folder) => ( // a folder the admin just created stays hidden from customers until it has an item
          <button
            key={folder.id}
            className="folder-tile"
            onClick={() => onOpenFolder(folder.slug)}
          >
            <div className="folder-cover">
              <img src={folder.cover || (folder.photos.find((p) => p.img) || {}).img} alt={folder.name} loading="lazy" />
            </div>
            <div className="folder-info">
              <span className="folder-icon" aria-hidden="true">
                📁
              </span>
              <div>
                <div className="folder-name serif">
                  {translateFolderName(lang, folder.slug, folder.name)}
                </div>
                <div className="folder-count">
                  {t.count("photoCount", folder.photos.length)}
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
