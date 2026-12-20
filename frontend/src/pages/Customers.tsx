import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import CustomerRow from "../components/CustomerRow";
import { IconChevron, IconSearch } from "../components/icons";
import { ErrorBox, Spinner } from "../components/ui";
import { nameMatches, norm } from "../lib/calc";
import { useFmt } from "../lib/format";
import { useCustomers } from "../lib/queries";
import type { CustomerRow as Row } from "../lib/types";

/*
 * All customers, away from the home screen. Read-only view of the same data: nothing here changes a customer or a ledger.
 * Category: everyone / still owes / paid in advance / cleared (balance exactly zero).
 * Sort: latest or oldest activity, highest or lowest balance, A-Z or Z-A, nearest collection date.
 * The choice lives in the address bar, so coming back from a customer's ledger shows the same list.
 */
const PAGE = 30;
const FILTERS = ["all", "owes", "advance", "cleared"] as const;
const SORTS = ["latest", "oldest", "high", "low", "az", "za", "collect"] as const;
type Filter = (typeof FILTERS)[number];
type Sort = (typeof SORTS)[number];

const bal = (c: Row) => parseFloat(c.balance) || 0;
const kind = (c: Row): Exclude<Filter, "all"> => (Math.abs(bal(c)) < 0.005 ? "cleared" : bal(c) > 0 ? "owes" : "advance");
// a missing date always goes last, whichever way the dates are sorted
const byDate = (a: string | null, b: string | null, dir: 1 | -1) => (a === b ? 0 : !a ? 1 : !b ? -1 : (a < b ? -1 : 1) * dir);

const COMPARE: Record<Sort, (a: Row, b: Row) => number> = {
  latest: (a, b) => byDate(a.last_activity, b.last_activity, -1),
  oldest: (a, b) => byDate(a.last_activity, b.last_activity, 1),
  high: (a, b) => bal(b) - bal(a),
  low: (a, b) => bal(a) - bal(b),
  az: (a, b) => a.name.localeCompare(b.name),
  za: (a, b) => b.name.localeCompare(a.name),
  collect: (a, b) => byDate(a.next_collection_date, b.next_collection_date, 1),
};

const EDGE: Record<Exclude<Filter, "all">, string> = { owes: "border-l-gold", advance: "border-l-recv", cleared: "border-l-line" };

function SortMenu({ value, onChange }: { value: Sort; onChange: (s: Sort) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} className="chip gap-1.5 whitespace-nowrap !text-ink" onClick={() => setOpen((v) => !v)}>
        <span className="text-muted">{t("sortLabel")}:</span>
        <span className="whitespace-nowrap font-semibold">{t(`sort_${value}`)}</span>
        <IconChevron size={16} className={open ? "-rotate-90" : "rotate-90"} />
      </button>
      {open && (
        <div role="listbox" aria-label={t("sortLabel")} className="absolute left-0 top-[calc(100%+6px)] z-20 w-60 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-card bg-surface py-1 shadow-float ring-1 ring-line">
          {SORTS.map((k) => (
            <button
              key={k}
              type="button"
              role="option"
              aria-selected={k === value}
              className={`flex min-h-touch w-full items-center justify-between gap-2 px-4 text-left text-[15px] ${k === value ? "bg-tint font-semibold text-brand" : "text-ink hover:bg-bg"}`}
              onClick={() => {
                onChange(k);
                setOpen(false);
              }}
            >
              <span>{t(`sort_${k}`)}</span>
              {k === value && (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CustomersPage() {
  const { t } = useTranslation();
  const f = useFmt();
  const { customers, khata, totals } = useCustomers();
  const [params, setParams] = useSearchParams();
  const [shown, setShown] = useState(PAGE);

  const q = params.get("q") ?? "";
  const filter = (FILTERS as readonly string[]).includes(params.get("f") ?? "") ? (params.get("f") as Filter) : "all";
  const sort = (SORTS as readonly string[]).includes(params.get("s") ?? "") ? (params.get("s") as Sort) : "high";

  function set(key: string, value: string, fallback: string) {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setShown(PAGE);
  }

  const active = useMemo(() => customers.filter((c) => !c.archived), [customers]);
  const counts = useMemo(() => {
    const n = { all: active.length, owes: 0, advance: 0, cleared: 0 };
    for (const c of active) n[kind(c)]++;
    return n;
  }, [active]);

  const list = useMemo(() => {
    const search = q.trim();
    const rows = active.filter((c) => (filter === "all" || kind(c) === filter) && (!search || nameMatches(search, c.name, c.other_name) || norm(c.phone).includes(norm(search))));
    // same name or same amount: A-Z keeps the order steady
    return [...rows].sort((a, b) => COMPARE[sort](a, b) || a.name.localeCompare(b.name));
  }, [active, q, filter, sort]);

  if (khata.isLoading) return <Spinner />;
  if (khata.error && !khata.data) return <ErrorBox error={khata.error} />;

  const sum = list.reduce((a, c) => a + bal(c), 0);

  const crates = Number((khata.data as unknown as { crates_out?: number } | undefined)?.crates_out ?? 0);
  const label = (c: Row) => (kind(c) === "owes" ? t("statusOwed") : t(`filter_${kind(c)}`));

  return (
    <div className="space-y-4">
      <div className="px-1 pt-2">
        <h1 className="font-serif text-2xl font-semibold">{t("customersTitle")}</h1>
        <p className="mt-0.5 text-sm text-muted">{t("customersSub")}</p>
      </div>

      <section className="rounded-card bg-brand p-4 text-onaccent">
        <span className="block text-xs opacity-80">{t("totalToCollect")}</span>
        <span className="money block whitespace-nowrap text-3xl">{f.money(totals.total)}</span>
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-white/25 pt-3">
          <span className="text-xs opacity-80">{crates > 0 ? t("cratesOut", { defaultValue: "Crates out" }) : t("customersTitle")}</span>
          <span className="money whitespace-nowrap text-xl">{f.digits(crates > 0 ? crates : counts.all)}</span>
        </div>
      </section>

      <div className="relative">
        <IconSearch size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input className="field !h-[52px] !rounded-full !pl-11" type="search" placeholder={t("searchCustomers")} value={q} onChange={(e) => set("q", e.target.value, "")} aria-label={t("searchCustomers")} />
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("customersTitle")}>
        {FILTERS.map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={filter === k}
            className={`inline-flex min-h-touch items-center rounded-full px-4 text-sm font-semibold transition-colors ${filter === k ? "bg-brand text-onaccent" : "bg-surface text-ink ring-1 ring-line hover:bg-tint"}`}
            onClick={() => set("f", k, "all")}
          >
            {t(`filter_${k}`)} ({f.digits(counts[k])})
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-sm text-muted">
          {t("custCount", { n: f.digits(list.length) })}
          {filter !== "advance" && filter !== "cleared" && sum !== 0 && <> · {f.money(sum)}</>}
        </span>
        <SortMenu value={sort} onChange={(s) => set("s", s, "high")} />
      </div>

      <div className="space-y-3">
        {list.length === 0 && (
          <div className="rounded-card bg-surface p-6 text-center ring-1 ring-line">
            <p className="font-medium">{active.length === 0 ? t("noCustomers") : t("noCustomersHere")}</p>
            {active.length === 0 && <p className="mt-1 text-sm text-muted">{t("noCustomersHint")}</p>}
          </div>
        )}
        {list.slice(0, shown).map((c) => (
          <div key={c.id} className={`overflow-hidden rounded-card border-l-4 bg-surface ring-1 ring-line ${EDGE[kind(c)]}`}>
            <CustomerRow
              id={c.id}
              name={c.name}
              pending={c.pending_new}
              sub={sort === "collect" && c.next_collection_date ? `${t("collectOn")}: ${f.date(c.next_collection_date)}` : `${t("lastActivity")}: ${f.date(c.last_activity) || "—"}`}
              balance={c.balance}
              crates={c.crates}
              status={label(c)}
            />
          </div>
        ))}
      </div>

      {list.length > shown && (
        <button className="btn-secondary w-full !text-brand" onClick={() => setShown((n) => n + PAGE)}>
          {t("showMoreCustomers")} ({f.digits(shown)} / {f.digits(list.length)})
        </button>
      )}
    </div>
  );
}
