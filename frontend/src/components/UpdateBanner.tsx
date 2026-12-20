import { useTranslation } from "react-i18next";
import { reloadForUpdate, useUpdateReady } from "../lib/pwaUpdate";

export default function UpdateBanner() {
  const { t } = useTranslation();
  if (!useUpdateReady()) return null;
  return (
    <div role="status" className="mx-5 mt-1 flex items-center justify-between gap-3 rounded-xl bg-warntint px-3 py-2 text-sm text-warn">
      <span>{t("updateAvailable")}</span>
      <button type="button" onClick={reloadForUpdate} className="rounded-lg bg-ink px-3 py-1.5 font-medium text-bg">
        {t("updateReload")}
      </button>
    </div>
  );
}
