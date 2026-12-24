import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useFmt } from "../lib/format";
import { useOnline } from "../lib/queries";
import { discardBill, retryBill, useBills, type Bill } from "../lib/supplierBills";

/** Bills that need attention: still uploading, refused, or (with showNeeds) missing details. */
export default function BillList({ supplierId, showNeeds }: { supplierId?: string; showNeeds?: boolean }) {
  const { t } = useTranslation();
  const f = useFmt();
  const online = useOnline();
  const { bills, suppliers } = useBills();
  const list = bills.filter((b) => (!supplierId || b.supplier_id === supplierId) && (b.sync !== "ok" || (showNeeds && b.needs_details)));
  const state = (b: Bill) => (b.sync === "failed" ? t("supFailed") : b.sync === "ok" ? "" : b.sync === "sending" && online ? t("supUploading") : t("supWaiting"));

  return (
    <>
      {list.map((b) => (
        <div key={b.id} className="card border-l-4 border-l-gold">
          <Link to={`/suppliers/bills/${b.id}`} className="flex min-h-touch items-center justify-between gap-3">
            <span className="min-w-0">
              {b.needs_details && <span className="rounded-full bg-warntint px-2 py-0.5 text-xs font-semibold text-warn">{t("supNeedsDetails")}</span>}
              <span className="block truncate font-semibold">{suppliers.find((s) => s.id === b.supplier_id)?.name ?? f.date(b.bill_date)}</span>
              <span className="muted block">
                {f.date(b.bill_date)}
                {b.photos.length > 0 && ` · ${t("supPhotos", { n: f.digits(b.photos.length) })}`}
              </span>
              {state(b) && <span className="block text-[13px] text-warn" role="status">{state(b)}</span>}
            </span>
            <span className="shrink-0 text-right">
              {b.total !== null && <span className="money block">{f.money(b.total)}</span>}
              {b.needs_details && <span className="block text-sm font-semibold text-warn">{t("supFillIn")}</span>}
            </span>
          </Link>
          {b.sync === "failed" && (
            <div className="mt-2">
              <p className="text-sm text-warn">{b.error}</p>
              <div className="mt-2 flex gap-2">
                <button className="btn-secondary" onClick={() => void retryBill(b.id)}>{t("retry")}</button>
                <button className="btn-secondary" onClick={() => void discardBill(b.id)}>{t("discard")}</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
