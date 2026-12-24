import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { IconClose } from "../components/icons";
import { Modal, Spinner } from "../components/ui";
import { parseNum } from "../lib/calc";
import { useFmt } from "../lib/format";
import { photoSrc, saveBill, useBills } from "../lib/supplierBills";

export default function BillPhotosPage() {
  const { billId = "" } = useParams();
  const { t } = useTranslation();
  const f = useFmt();
  const nav = useNavigate();
  const { bills, suppliers, loading } = useBills();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [broken, setBroken] = useState("");
  const [asking, setAsking] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const bill = bills.find((b) => b.id === billId);
  const at = Math.min(index, Math.max(0, (bill?.photos.length ?? 1) - 1));
  const photo = bill?.photos[at];
  const src = photo ? photoSrc(photo) : "";

  // fetched ahead: some phones only allow sharing straight from the tap
  useEffect(() => {
    let live = true;
    setFile(null);
    if (src)
      fetch(src)
        .then((r) => (r.ok ? r.blob() : Promise.reject()))
        .then((b) => live && setFile(new File([b], "bill.jpg", { type: b.type })))
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [src]);

  if (loading) return <Spinner />;
  const supplier = suppliers.find((s) => s.id === bill?.supplier_id)?.name;
  const toPay = bill && bill.total !== null ? parseNum(bill.total) - parseNum(bill.paid) : 0;
  const dark = "rounded-full bg-white/15 px-4 min-h-touch min-w-touch font-semibold text-white disabled:opacity-40";
  const go = (n: number) => {
    setIndex(n);
    setZoom(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="flex items-center justify-between p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white">
        <button className={dark} onClick={() => nav(-1)} aria-label={t("close")}><IconClose size={20} /></button>
        {bill && photo && <span className="font-semibold">{t("supPageOf", { n: f.digits(at + 1), total: f.digits(bill.photos.length) })}</span>}
        <button className={dark} onClick={() => setZoom((z) => !z)} aria-pressed={zoom} disabled={!photo}>{t("supZoom")}</button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {!photo ? (
          <p className="p-8 text-center text-white">{t("supNoPhotos")}</p>
        ) : broken === src ? (
          <p className="p-8 text-center text-white">{t("supPhotoOffline")}</p>
        ) : (
          <img src={src} alt="" onError={() => setBroken(src)} onClick={() => setZoom((z) => !z)} className={zoom ? "w-[250%] max-w-none" : "h-full w-full object-contain"} />
        )}
      </div>

      {bill && bill.photos.length > 1 && (
        <div className="flex justify-center gap-3 p-2">
          <button className={dark} disabled={at === 0} onClick={() => go(at - 1)}>{t("supPrev")}</button>
          <button className={dark} disabled={at === bill.photos.length - 1} onClick={() => go(at + 1)}>{t("supNext")}</button>
        </div>
      )}

      {bill && (
        <div className="rounded-t-3xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{supplier ?? t("supNeedsDetails")}</p>
              <p className="muted truncate">{[f.date(bill.bill_date), bill.items.map((i) => i.fruit_name).join(", ")].filter(Boolean).join(" · ")}</p>
            </div>
            {bill.total !== null && (
              <div className="shrink-0 text-right">
                <p className="money">{f.money(bill.total)}</p>
                <p className="text-xs text-warn">{toPay > 0 ? `${t("supToPay")} ${f.money(toPay)}` : t("supPaid")}</p>
              </div>
            )}
          </div>
          <div className="mt-3 flex gap-2">
            <Link to={`/suppliers/bills/${bill.id}`} className="btn-primary flex-1">{t("edit")}</Link>
            {file && navigator.canShare?.({ files: [file] }) && (
              <button className="btn-secondary flex-1" onClick={() => void navigator.share({ files: [file] }).catch(() => undefined)}>{t("supShare")}</button>
            )}
            {photo && <button className="btn-secondary flex-1" onClick={() => setAsking(true)}>{t("delete")}</button>}
          </div>
        </div>
      )}

      {asking && bill && photo && (
        <Modal title={t("supDeletePhotoAsk")} onClose={() => setAsking(false)}>
          <button
            className="btn-primary w-full !bg-ink !text-bg"
            onClick={async () => {
              setAsking(false);
              setZoom(false);
              await saveBill({ billId: bill.id, isNew: false, patch: null, addPhotos: [], removePhotos: [photo.id] });
            }}
          >
            {t("delete")}
          </button>
          <button className="btn-secondary mt-2 w-full" onClick={() => setAsking(false)}>{t("cancel")}</button>
        </Modal>
      )}
    </div>
  );
}
