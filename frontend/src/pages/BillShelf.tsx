import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { IconBack, IconSearch } from "../components/icons";
import { ErrorBox, Spinner } from "../components/ui";
import { nameMatches } from "../lib/calc";
import { useFmt } from "../lib/format";
import { useOnline } from "../lib/queries";
import { photoSrc, useBills, type Bill } from "../lib/supplierBills";

const PAGE = 30;

export default function BillShelfPage() {
  const { t } = useTranslation();
  const f = useFmt();
  const nav = useNavigate();
  const online = useOnline();
  const { bills, suppliers, loading, error } = useBills();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);

  if (loading) return <Spinner />;

  const filter = params.get("f") ?? "all"; // all | needs | a supplier id
  const nameOf = (b: Bill) => suppliers.find((s) => s.id === b.supplier_id)?.name ?? "";
  const all = bills.filter((b) => b.photos.length > 0);
  const search = q.trim();
  const list = all.filter(
    (b) =>
      (filter === "all" || (filter === "needs" ? b.needs_details : b.supplier_id === filter)) &&
      (!search || nameMatches(search, nameOf(b)) || b.items.some((i) => nameMatches(search, i.fruit_name))),
  );
  const chips = [
    { key: "all", label: t("supAll") },
    { key: "needs", label: t("supNeedsDetails") },
    ...suppliers.filter((s) => all.some((b) => b.supplier_id === s.id)).map((s) => ({ key: s.id, label: s.name })),
  ];

  // bills arrive newest first, so each month stays together
  const months: { title: string; bills: Bill[] }[] = [];
  for (const b of list.slice(0, shown)) {
    const d = f.ymd(b.bill_date);
    const title = `${f.monthName(d.m)} ${f.digits(d.y)}`;
    if (months[months.length - 1]?.title !== title) months.push({ title, bills: [] });
    months[months.length - 1].bills.push(b);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button className="btn-secondary !px-0" onClick={() => nav(-1)} aria-label={t("back")}><IconBack size={20} /></button>
        <h1 className="font-serif text-2xl font-semibold">{t("supShelf")}</h1>
      </div>

      <div className="relative">
        <IconSearch size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input className="field !h-[52px] !rounded-full !pl-11" type="search" placeholder={t("supShelfSearch")} aria-label={t("supShelfSearch")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="flex gap-2 overflow-x-auto p-1">
        {chips.map((c) => (
          <button
            key={c.key}
            className={`pill shrink-0 ${filter === c.key ? "pill-on" : ""}`}
            aria-pressed={filter === c.key}
            onClick={() => {
              setParams(c.key === "all" ? {} : { f: c.key }, { replace: true });
              setShown(PAGE);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>

      {list.length === 0 && (all.length === 0 && error ? <ErrorBox error={error} /> : <p className="card muted text-center">{t("supNoPhotos")}</p>)}

      {months.map((m) => (
        <section key={m.title}>
          <h2 className="sec-title mb-2 pl-1">{m.title}</h2>
          <div className="grid grid-cols-2 gap-3">
            {m.bills.map((b) => (
              <div key={b.id} className={`card !p-2 ${b.needs_details ? "border-l-4 border-l-gold" : ""}`}>
                <Link to={`/suppliers/bills/${b.id}/photos`} className="block">
                  <img src={photoSrc(b.photos[0])} loading="lazy" alt={nameOf(b) || f.date(b.bill_date)} className="h-32 w-full rounded-xl bg-tint object-cover" />
                  <span className="mt-1 block truncate font-semibold">{nameOf(b) || t("supNeedsDetails")}</span>
                  {b.items[0] && <span className="muted block truncate">{b.items[0].fruit_name}</span>}
                  {b.total !== null && <span className="money block">{f.money(b.total)}</span>}
                  <span className="muted block text-xs">{f.date(b.bill_date)} · {t("supPhotos", { n: f.digits(b.photos.length) })}</span>
                  {b.sync !== "ok" && (
                    <span className="block text-xs text-warn" role="status">
                      {b.sync === "failed" ? t("supFailed") : b.sync === "sending" && online ? t("supUploading") : t("supWaiting")}
                    </span>
                  )}
                </Link>
                {b.needs_details && <Link to={`/suppliers/bills/${b.id}`} className="btn-secondary mt-2 w-full !text-warn">{t("supFillIn")}</Link>}
              </div>
            ))}
          </div>
        </section>
      ))}

      {list.length > shown && (
        <button className="btn-secondary w-full !text-brand" onClick={() => setShown((n) => n + PAGE)}>{t("showMoreCustomers")}</button>
      )}
    </div>
  );
}
