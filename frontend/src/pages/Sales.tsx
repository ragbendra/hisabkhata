import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import BsDatePicker from "../components/BsDatePicker";
import { IconChevron, IconSearch } from "../components/icons";
import { ErrorBox, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { addDays, parseNum, toDec, todayNpl } from "../lib/calc";
import { useFmt } from "../lib/format";
import { useSales } from "../lib/queries";
import type { SalesGroup } from "../lib/types";

type Period = "today" | "d7" | "d30" | "pick";
type Bill = SalesGroup["bill_list"][number];

const PERIODS: { id: Period; key: string; def: string }[] = [
  { id: "today", key: "periodToday", def: "Today" },
  { id: "d7", key: "period7", def: "Last 7 days" },
  { id: "d30", key: "period30", def: "Last 30 days" },
  { id: "pick", key: "periodPick", def: "Choose dates" },
];

export default function SalesPage() {
  const { t } = useTranslation();
  const f = useFmt();
  const [period, setPeriod] = useState<Period>("today");
  const [pickFrom, setPickFrom] = useState(addDays(todayNpl(), -7));
  const [pickTo, setPickTo] = useState(todayNpl());
  const [customer, setCustomer] = useState("");
  const [fruitsOpen, setFruitsOpen] = useState(false);

  const today = todayNpl();
  const from = period === "today" ? today : period === "d7" ? addDays(today, -6) : period === "d30" ? addDays(today, -29) : pickFrom;
  const to = period === "pick" ? pickTo : today;
  const q = useSales({ group: "range", from, to, customer: customer.trim() || undefined });

  // the server gives one group for the whole range; everything below is read from it
  const g = q.data?.groups[0];
  const days = useMemo(() => {
    const by = new Map<string, Bill[]>();
    for (const b of g?.bill_list ?? []) by.set(b.date, [...(by.get(b.date) ?? []), b]);
    return [...by.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [g]);

  const total = parseNum(g?.total_sales);
  const credit = Math.max(0, total - (parseNum(g?.received) || 0));
  const paidPct = total > 0 ? Math.min(100, Math.round(((parseNum(g?.received) || 0) / total) * 1000) / 10) : 0;
  const maxFruit = Math.max(1, ...(g?.fruits ?? []).map((x) => parseNum(x.amount) || 0));
  const buyers = useMemo(() => {
    const by = new Map<string, number>();
    for (const b of g?.bill_list ?? []) by.set(b.customer_name, (by.get(b.customer_name) ?? 0) + (parseNum(b.total) || 0));
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  }, [g]);

  return (
    <div className="space-y-4">
      <h1 className="px-1 pt-2 font-serif text-2xl font-semibold">{t("navSales")}</h1>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t("period", { defaultValue: "Period" })}>
        {PERIODS.map((p) => (
          <button key={p.id} className={`pill ${period === p.id ? "pill-on" : ""}`} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
            {t(p.key, { defaultValue: p.def })}
          </button>
        ))}
      </div>

      {period === "pick" && (
        <div className="card space-y-3">
          <BsDatePicker label={t("from")} value={pickFrom} onChange={setPickFrom} yearsBack={5} />
          <BsDatePicker label={t("to")} value={pickTo} onChange={setPickTo} yearsBack={5} />
        </div>
      )}

      <p className="px-1 text-[15px] tabular-nums">
        {from === to ? f.date(from) : `${f.date(from)} – ${f.date(to)}`}
      </p>

      <div className="relative">
        <IconSearch size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input className="field !h-[52px] !rounded-full !pl-11" type="search" placeholder={t("filterByCustomer")} aria-label={t("filterByCustomer")} value={customer} onChange={(e) => setCustomer(e.target.value)} />
      </div>

      {q.isLoading && <Spinner />}
      {q.error && !q.data && <ErrorBox error={q.error} />}

      {q.data && !g && <p className="muted">{t("noSales")}</p>}

      {g && (
        <>
          <section className="space-y-3 rounded-card bg-surface p-4 ring-1 ring-line">
            <div>
              <span className="block text-xs text-muted">{t("totalSales")}</span>
              <span className="money block whitespace-nowrap text-3xl">{f.money(g.total_sales)}</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="min-w-0">
                <span className="block text-xs text-muted">{t("received")}</span>
                <span className="block whitespace-nowrap text-[15px] font-semibold text-recv">{f.money(g.received)}</span>
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-muted">{t("onCredit")}</span>
                <span className="block whitespace-nowrap text-[15px] font-semibold text-owed">{f.money(toDec(credit))}</span>
              </div>
              <div className="min-w-0">
                <span className="block text-xs text-muted">{t("bills")}</span>
                <span className="block text-[15px] font-semibold">{f.digits(g.bills)}</span>
              </div>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-owed" role="img" aria-label={`${t("received")} / ${t("onCredit")}`}>
              <div className="h-full bg-recv" style={{ width: `${paidPct}%` }} />
            </div>
            <p className="border-t border-line pt-2 text-xs text-muted">
              {t("totalKg")} {f.kg(g.total_kg)} {t("kg")}
            </p>
          </section>

          {g.fruits.length > 0 && (
            <section className="rounded-card bg-surface p-4 ring-1 ring-line">
              <button className="flex min-h-touch w-full items-center justify-between gap-3 text-left" aria-expanded={fruitsOpen} onClick={() => setFruitsOpen(!fruitsOpen)}>
                <span className="font-serif text-lg font-semibold">{t("byFruit", { defaultValue: "By fruit" })}</span>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand">
                  {fruitsOpen ? t("hide") : t("show")}
                  <IconChevron size={18} className={fruitsOpen ? "-rotate-90" : "rotate-90"} />
                </span>
              </button>
              {fruitsOpen && (
                <ul className="mt-2 space-y-1.5">
                  {g.fruits.map((fr) => (
                    <li key={fr.fruit} className="relative flex items-center justify-between gap-2 overflow-hidden rounded-lg px-3 py-2 ring-1 ring-line">
                      <span aria-hidden className="absolute inset-y-0 left-0 bg-tint" style={{ width: `${Math.max(3, Math.round((parseNum(fr.amount) / maxFruit) * 100))}%` }} />
                      <span className="relative min-w-0">{fr.fruit} · <span className="text-muted">{f.kg(fr.kg)} {t("kg")}</span></span>
                      <span className="relative shrink-0 whitespace-nowrap font-semibold">{f.money(fr.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {buyers.length > 0 && (
            <section className="rounded-card bg-surface p-4 ring-1 ring-line">
              <h2 className="pb-1 font-serif text-lg font-semibold">{t("topBuyers")}</h2>
              <ol>
                {buyers.map(([name, amt], i) => (
                  <li key={name} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-0">
                    <span className="min-w-0 truncate">{f.digits(i + 1)}. {name}</span>
                    <span className="shrink-0 whitespace-nowrap font-semibold">{f.money(toDec(amt))}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {days.map(([date, bills]) => (
            <section key={date} className="space-y-2">
              <div className="sticky top-[76px] z-20 flex items-center justify-between gap-2 rounded-xl border border-line bg-tint px-4 py-2.5">
                <h2 className="min-w-0 font-semibold">{f.date(date)} · {t("billsCount", { n: f.digits(bills.length) })}</h2>
                <span className="shrink-0 whitespace-nowrap font-semibold">{f.money(toDec(bills.reduce((s, b) => s + parseNum(b.total), 0)))}</span>
              </div>
              <div className="space-y-2">
                {bills.map((b) => (
                  <BillRow key={b.sale_id} b={b} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function BillRow({ b }: { b: Bill }) {
  const { t } = useTranslation();
  const f = useFmt();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/sales/${b.sale_id}?with_payment=true`, { method: "DELETE" });
      await qc.invalidateQueries(); // sales, khata and customers all change
    } catch (x) {
      setErr(x instanceof Error ? (x.message === "Network unreachable" ? t("needsConnection", { defaultValue: "Needs a connection" }) : x.message) : String(x));
      setBusy(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-card bg-surface ring-1 ring-line">
      <button className="flex min-h-[72px] w-full items-center justify-between gap-3 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate font-semibold">{b.customer_name}</span>
            {b.bill_no && <span className="shrink-0 text-xs text-muted tabular-nums">#{b.bill_no}</span>}
          </span>
        </span>
        <span className="shrink-0 whitespace-nowrap font-semibold">{f.money(b.total)}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-line px-4 py-3">
          {!asking ? (
            <div className="flex gap-2">
              <Link to={`/customer/${b.customer_id}?sale=${b.sale_id}`} className="btn-secondary flex-1 text-center">
                {t("openBill", { defaultValue: "Open" })}
              </Link>
              <button className="btn-secondary flex-1 !text-owed" onClick={() => setAsking(true)}>
                {t("deleteEntry", { defaultValue: "Delete" })}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm">
                {t("deleteBillAsk", { defaultValue: "Delete this bill? The money taken with it at the counter is removed too, and the customer's balance changes." })}
              </p>
              {err && <p role="alert" className="text-sm text-owed">{err}</p>}
              <div className="flex gap-2">
                <button className="btn-secondary flex-1" onClick={() => setAsking(false)} disabled={busy}>{t("cancel", { defaultValue: "Cancel" })}</button>
                <button className="btn-primary flex-1 !bg-owed" onClick={() => void remove()} disabled={busy}>{t("deleteYes", { defaultValue: "Yes, delete" })}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
