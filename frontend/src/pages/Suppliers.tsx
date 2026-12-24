import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import BillList from "../components/BillList";
import { KhataSwitch } from "../components/SupplierBits";
import { IconSearch, initial } from "../components/icons";
import { ErrorBox, Spinner } from "../components/ui";
import { nameMatches, norm } from "../lib/calc";
import { useFmt } from "../lib/format";
import { useSuppliers, type SupplierTotals } from "../lib/suppliers";

const FILTERS = ["all", "topay", "paid", "advance"] as const;
type Filter = (typeof FILTERS)[number];

const kind = (s: SupplierTotals): Exclude<Filter, "all"> => {
  const n = parseFloat(s.balance);
  return n > 0 ? "topay" : n < 0 ? "advance" : "paid";
};

export default function SuppliersPage() {
  const { t } = useTranslation();
  const f = useFmt();
  const { data, error, isLoading } = useSuppliers();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  if (isLoading) return <Spinner />;
  if (!data)
    return (
      <div className="space-y-4">
        <ErrorBox error={error} />
        <Link to="/suppliers/bills/new" className="btn-primary w-full">+ {t("supAddBill")}</Link>
        <BillList showNeeds />
      </div>
    );

  const toPay = parseFloat(data.total_to_pay);
  const paid = parseFloat(data.total_paid);
  const label = { all: t("supAll"), topay: t("supToPay"), paid: t("supPaid"), advance: t("supAdvance") };
  const search = q.trim();
  const list = data.suppliers.filter(
    (s) => (filter === "all" || kind(s) === filter) && (!search || nameMatches(search, s.name) || norm(s.phone).includes(norm(search))),
  );

  return (
    <div className="space-y-4">
      <KhataSwitch on="suppliers" />

      <section className="card border-l-4 border-l-gold">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted">{t("supYouOweLabel")}</span>
          <Link to="/suppliers/shelf" className="inline-flex min-h-touch items-center text-sm font-semibold text-brand underline">
            {t("supShelf")}{data.photo_count > 0 && ` (${f.digits(data.photo_count)})`}
          </Link>
        </div>
        <span className="money block text-3xl text-warn">{f.money(toPay)}</span>
        {toPay + paid > 0 && (
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-warntint" aria-hidden="true">
            <div className="bg-ink" style={{ width: `${(paid / (paid + toPay)) * 100}%` }} />
          </div>
        )}
        <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs">
          <span>{t("supPaid")}: {f.money(paid)}</span>
          <span className="text-warn">{t("supToPay")}: {f.money(toPay)}</span>
        </div>
      </section>

      <Link to="/suppliers/bills/new" className="btn-primary w-full">+ {t("supAddBill")}</Link>
      <BillList showNeeds />

      <div className="relative">
        <IconSearch size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input className="field !h-[52px] !rounded-full !pl-11" type="search" placeholder={t("supSearch")} aria-label={t("supSearch")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((k) => (
          <button key={k} className={`pill ${filter === k ? "pill-on" : ""}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label[k]}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {list.length === 0 && <p className="card muted text-center">{data.suppliers.length === 0 ? t("supNone") : t("supNoneHere")}</p>}
        {list.map((s) => (
          <Link key={s.id} to={`/suppliers/${s.id}`} className={`card flex min-h-[64px] items-center gap-3 ${kind(s) === "topay" ? "border-l-4 border-l-gold" : ""}`}>
            <span className="avatar !bg-warntint !text-warn">{initial(s.name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{s.name}</span>
              <span className="block truncate text-[13px] text-muted">
                {s.last_bill_date ? t("supLastBill", { date: f.date(s.last_bill_date) }) : t("supNoBill")}
                {s.photo_count > 0 && ` · ${t("supPhotos", { n: f.digits(s.photo_count) })}`}
              </span>
            </span>
            <span className="shrink-0 text-right">
              {kind(s) !== "paid" && <span className={`money block ${kind(s) === "topay" ? "text-warn" : ""}`}>{f.money(s.balance)}</span>}
              <span className="block text-xs font-medium text-muted">{label[kind(s)]}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
