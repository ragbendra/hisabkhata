import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Spinner } from "../../components/ui";
import { api } from "../../lib/api";
import { ago, errMsg, fmtDate } from "./shared";

/*
 * Two read-only logs. "Admin actions" lists what you and shop owners did at platform level (edits, extensions,
 * payments, deletions, delete requests). Customer and bill edits are never shown here. "SMS" lists every
 * attempt to send a code, with the number masked and the provider's error when it failed.
 */

interface AuditItem {
  id: string;
  at: string;
  action: string;
  shop_id: string;
  shop_name: string;
  actor: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}
interface AuditPage { items: AuditItem[]; more: boolean }
interface SmsItem { id: string; at: string; purpose: string; mobile: string; provider: string; ok: boolean; error: string | null }
interface SmsPage { mode: "provider" | "dev" | "off"; provider: string; sent_24h: number; failed_24h: number; items: SmsItem[]; more: boolean }

const PAGE = 50;

const LABEL: Record<string, string> = {
  admin_edit: "Shop edited",
  admin_extend: "Access extended",
  admin_payment: "Payment recorded",
  admin_claim_confirmed: "Payment confirmed",
  admin_claim_rejected: "Payment rejected",
  admin_shop_deleted: "Shop deleted",
  admin_reset_password: "Owner password reset link made",
  owner_delete_requested: "Owner asked to delete",
  owner_delete_cancelled: "Delete request cancelled",
  owner_shop_deleted: "Shop deleted",
};
const label = (a: string) => LABEL[a] ?? a.replace(/^(admin|owner)_/, "").replace(/_/g, " ");
const TONE = (a: string) => (a.includes("deleted") || a.includes("rejected") ? "bg-owedtint text-owed" : a.startsWith("owner_") ? "bg-warntint text-warn" : "bg-tint text-brand");

function short(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** One line per changed field: "status: trial → active". */
function changes(a: AuditItem): string[] {
  const keys = Array.from(new Set([...Object.keys(a.before ?? {}), ...Object.keys(a.after ?? {})]));
  return keys
    .filter((k) => k !== "name" || a.action === "admin_edit")
    .filter((k) => short(a.before?.[k]) !== short(a.after?.[k]))
    .map((k) => (k in (a.before ?? {}) ? `${k.replace(/_/g, " ")}: ${short(a.before[k])} → ${short(a.after?.[k])}` : `${k.replace(/_/g, " ")}: ${short(a.after[k])}`));
}

export default function LogsTab() {
  const [which, setWhich] = useState<"audit" | "sms">("audit");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button className={`pill ${which === "audit" ? "pill-on" : ""}`} aria-pressed={which === "audit"} onClick={() => setWhich("audit")}>Admin actions</button>
        <button className={`pill ${which === "sms" ? "pill-on" : ""}`} aria-pressed={which === "sms"} onClick={() => setWhich("sms")}>SMS</button>
      </div>
      {which === "audit" ? <AuditLog /> : <SmsLog />}
    </div>
  );
}

function AuditLog() {
  const q = useInfiniteQuery({
    queryKey: ["admin-audit"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<AuditPage>(`/admin/audit?limit=${PAGE}&offset=${pageParam}`),
    getNextPageParam: (last, all) => (last.more ? all.length * PAGE : undefined),
    refetchOnMount: "always",
  });
  const [filter, setFilter] = useState("");
  if (q.isLoading) return <Spinner />;
  if (q.error) return <p role="alert" className="text-sm text-owed">{errMsg(q.error)}</p>;
  const items = (q.data?.pages ?? []).flatMap((p) => p.items).filter((a) => `${a.shop_name} ${label(a.action)} ${a.actor}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="space-y-3">
      <input className="field max-w-sm" placeholder="Filter by shop, action or who" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {items.length === 0 && <p className="rounded-2xl bg-surface p-6 text-center text-muted ring-1 ring-line">Nothing logged yet.</p>}
      <ul className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        {items.map((a) => {
          const lines = changes(a);
          return (
            <li key={a.id} className="space-y-1 border-b border-line px-4 py-3 last:border-b-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE(a.action)}`}>{label(a.action)}</span>
                  <span className="font-semibold">{a.shop_name}</span>
                </span>
                <span className="text-xs text-muted" title={fmtDate(a.at, true)}>{ago(a.at)}</span>
              </div>
              <p className="text-xs text-muted">by {a.actor || "system"} · {fmtDate(a.at, true)}</p>
              {lines.length > 0 && <p className="break-words text-sm">{lines.join(" · ")}</p>}
            </li>
          );
        })}
      </ul>
      {q.hasNextPage && <button className="btn-secondary w-full sm:w-auto" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{q.isFetchingNextPage ? "Loading…" : "Show older"}</button>}
    </div>
  );
}

function SmsLog() {
  const q = useInfiniteQuery({
    queryKey: ["admin-sms"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<SmsPage>(`/admin/sms-log?limit=${PAGE}&offset=${pageParam}`),
    getNextPageParam: (last, all) => (last.more ? all.length * PAGE : undefined),
    refetchOnMount: "always",
  });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <p role="alert" className="text-sm text-owed">{errMsg(q.error)}</p>;
  const first = q.data!.pages[0];
  const items = q.data!.pages.flatMap((p) => p.items);
  const mode =
    first.mode === "provider" ? `Real SMS through ${first.provider}`
    : first.mode === "dev" ? "Fixed test code is on. Nobody receives an SMS and nothing is logged."
    : "SMS is not configured. Sign-up and SMS reset are off.";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-surface p-4 ring-1 ring-line"><p className="text-xs text-muted">Sent, last 24 h</p><p className="font-serif text-2xl font-semibold text-recv">{first.sent_24h}</p></div>
        <div className="rounded-2xl bg-surface p-4 ring-1 ring-line"><p className="text-xs text-muted">Failed, last 24 h</p><p className={`font-serif text-2xl font-semibold ${first.failed_24h ? "text-owed" : ""}`}>{first.failed_24h}</p></div>
      </div>
      <p className="rounded-xl bg-tint px-3 py-2 text-sm text-muted">{mode}</p>
      {items.length === 0 && <p className="rounded-2xl bg-surface p-6 text-center text-muted ring-1 ring-line">No SMS attempts logged yet.</p>}
      <ul className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        {items.map((m) => (
          <li key={m.id} className="space-y-0.5 border-b border-line px-4 py-3 last:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${m.ok ? "bg-tint text-recv" : "bg-owedtint text-owed"}`}>{m.ok ? "Sent" : "Failed"}</span>
                <span className="font-semibold tabular-nums">{m.mobile}</span>
                <span className="text-xs capitalize text-muted">{m.purpose}</span>
              </span>
              <span className="text-xs text-muted" title={fmtDate(m.at, true)}>{ago(m.at)}</span>
            </div>
            <p className="text-xs text-muted">{m.provider} · {fmtDate(m.at, true)}</p>
            {m.error && <p className="break-words text-sm text-owed">{m.error}</p>}
          </li>
        ))}
      </ul>
      {q.hasNextPage && <button className="btn-secondary w-full sm:w-auto" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{q.isFetchingNextPage ? "Loading…" : "Show older"}</button>}
    </div>
  );
}
