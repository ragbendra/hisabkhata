import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import BillList, { PendingPayments } from "../components/BillList";
import { IconBack } from "../components/icons";
import { ErrorBox, Spinner } from "../components/ui";
import { useFmt } from "../lib/format";
import { photoSrc } from "../lib/supplierBills";
import { useSupplier, type SupplierDetail } from "../lib/suppliers";

export default function SupplierPage() {
  const { id = "" } = useParams();
  const { t } = useTranslation();
  const f = useFmt();
  const { data, error, isLoading } = useSupplier(id);

  if (isLoading) return <Spinner />;
  if (!data) return <ErrorBox error={error} />;

  const balance = parseFloat(data.balance);
  const running = (v: string) => (parseFloat(v) < 0 ? `${t("supAdvance")} ${f.money(v)}` : f.money(v));

  // newest first, under month headings
  const months: { title: string; rows: SupplierDetail["timeline"] }[] = [];
  for (const row of [...data.timeline].reverse()) {
    const d = f.ymd(row.type === "bill" ? row.bill_date : row.paid_on);
    const title = `${f.monthName(d.m)} ${f.digits(d.y)}`;
    if (months[months.length - 1]?.title !== title) months.push({ title, rows: [] });
    months[months.length - 1].rows.push(row);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/suppliers" className="btn-secondary !px-0" aria-label={t("back")}>
          <IconBack size={20} />
        </Link>
        <div className="min-w-0">
          <h1 className="break-words font-serif text-2xl font-semibold leading-tight">{data.name}</h1>
          {data.phone && (
            <a href={`tel:${data.phone}`} className="text-sm font-medium text-brand underline">
              {f.digits(data.phone)}
            </a>
          )}
        </div>
      </div>

      <BillList supplierId={data.id} />
      <PendingPayments supplierId={data.id} />

      <section className="card bg-warntint text-warn">
        <span className="block text-sm">{balance < 0 ? t("supAdvance") : balance > 0 ? t("supToPay") : t("supPaid")}</span>
        <span className="money block text-3xl">{f.money(balance)}</span>
        {data.oldest_unpaid_date && <span className="block text-sm">{t("supOldest", { date: f.date(data.oldest_unpaid_date) })}</span>}
      </section>

      <div className="flex gap-2">
        <Link to={`/suppliers/bills/new?supplier=${data.id}`} className="btn-secondary flex-1">+ {t("supAddBill")}</Link>
        <Link to={`/suppliers/${data.id}/pay`} className="btn-primary flex-1">{t("supPay")}</Link>
      </div>

      {data.photo_count > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="sec-title pl-1">{t("supPhotos", { n: f.digits(data.photo_count) })}</h2>
            <Link to={`/suppliers/shelf?f=${data.id}`} className="inline-flex min-h-touch items-center text-sm font-semibold text-brand underline">{t("supSeeAll")}</Link>
          </div>
          <div className="flex gap-2 overflow-x-auto">
            {[...data.timeline].reverse().map((r) =>
              r.type === "bill" && r.photos.length > 0 ? (
                <Link key={r.id} to={`/suppliers/bills/${r.id}/photos`} className="w-20 shrink-0 text-center text-xs text-muted">
                  <img src={photoSrc(r.photos[0])} loading="lazy" alt="" className="h-24 w-20 rounded-xl bg-tint object-cover ring-1 ring-line" />
                  {f.dateShort(r.bill_date)}
                </Link>
              ) : null,
            )}
          </div>
        </section>
      )}

      {months.length === 0 && <p className="card muted text-center">{t("supNoBill")}</p>}
      {months.map((m) => (
        <section key={m.title}>
          <h2 className="sec-title mb-2 pl-1">{m.title}</h2>
          <div className="space-y-3">
            {m.rows.map((row) => {
              if (row.type === "payment")
                return (
                  <Link key={row.id} to={`/suppliers/${data.id}/payments/${row.id}`} className="card flex items-center justify-between gap-3 !bg-bg">
                    <span className="min-w-0">
                      <span className="block font-semibold">{t("supPaid")} {f.money(row.amount)}</span>
                      <span className="muted block">{f.date(row.paid_on)} · {t(`mode_${row.mode}`)}</span>
                      {row.note && <span className="muted block break-words">{row.note}</span>}
                    </span>
                    <span className="shrink-0 text-right text-xs font-medium text-warn">{t("supBal")}: {running(row.balance_after)}</span>
                  </Link>
                );
              const unpaid = parseFloat(row.to_pay ?? "0") > 0;
              const more = row.items.length - 1;
              return (
                <Link key={row.id} to={`/suppliers/bills/${row.id}`} className={`card flex items-center justify-between gap-3 ${unpaid || row.needs_details ? "border-l-4 border-l-gold" : ""}`}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {row.items[0] ? row.items[0].fruit_name + (more > 0 ? ` +${f.digits(more)}` : "") : t("supNeedsDetails")}
                    </span>
                    <span className="muted block">
                      {f.date(row.bill_date)}
                      {row.photos.length > 0 && ` · ${t("supPhotos", { n: f.digits(row.photos.length) })}`}
                    </span>
                    {row.total !== null && (
                      <span className={`block text-[13px] ${unpaid ? "text-warn" : "text-muted"}`}>
                        {unpaid ? `${t("supToPay")} ${f.money(row.to_pay!)}` : t("supPaid")}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right">
                    {row.total !== null && <span className="money block">{f.money(row.total)}</span>}
                    <span className="block text-xs font-medium text-warn">{t("supBal")}: {running(row.balance_after)}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
