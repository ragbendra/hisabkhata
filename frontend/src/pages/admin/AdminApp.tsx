import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import PasswordInput from "../../components/PasswordInput";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ThemeToggle } from "../../components/Layout";
import { Spinner } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import Dashboard from "./Dashboard";
import SecurityTab from "./Security";
import LogsTab from "./Logs";
import ShopPanel from "./ShopPanel";
import { UsersTab } from "./Users";
import { AdminDock, AIcon, PageHeader, QuickJump, type NavItem } from "./Chrome";
import { ago, errMsg, fmtDate, LinkBox, StatePill, type ShopRow } from "./shared";

/*
 * Platform admin (the person who runs Hisab). Mounted at /admin, outside the shop sign-in.
 * It talks to /api/admin/* with its own cookie, so a shop owner's login never opens it.
 */

interface Admin {
  id: string;
  email: string;
  name: string;
  two_step: boolean;
}
interface RequestRow {
  id: string;
  shop_name: string;
  owner_name: string;
  contact: string;
  city: string | null;
  message: string | null;
  created_at: string;
}
interface InviteRow {
  id: string;
  email: string | null;
  shop_name: string | null;
  owner_name: string | null;
  trial_days: number;
  status: "open" | "used" | "expired" | "revoked";
  created_at: string;
  expires_at: string;
}
interface MadeInvite extends InviteRow {
  link: string;
  emailed: boolean;
  contact?: string;
}
interface Platform {
  trial_days: number;
  invite_days: number;
  requests_open: boolean;
  price_monthly: number;
  price_yearly: number;
  pay_info: string;
}

interface ClaimRow {
  id: string;
  shop_name: string;
  plan: string;
  amount: string;
  mode: string;
  reference: string;
  note: string | null;
  status: string;
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
}
interface PaymentsData {
  pending: ClaimRow[];
  decided: ClaimRow[];
  recent: { id: string; shop_name: string; amount: string; mode: string; paid_on: string; extended_to: string | null; note: string | null }[];
}

export default function AdminApp() {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ["admin-me"],
    queryFn: () => api<Admin>("/admin/me"),
    retry: false,
    staleTime: 60_000,
    // Coming back to this browser tab must not re-run the check: while signed out it would swap the form for a spinner and wipe what was typed.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (me.isLoading) return <Spinner />;
  if (!me.data) {
    const down = me.error && !(me.error instanceof ApiError);
    return <AdminLogin offline={Boolean(down)} />;
  }
  return (
    <AdminHome
      admin={me.data}
      onSignOut={async () => {
        await api("/admin/logout", { body: {} }).catch(() => undefined);
        // Say "nobody is signed in" first, on the query the page is watching, so the login page shows at once.
        // (Removing that query from the cache would leave the page watching a query that no longer exists.)
        qc.setQueryData(["admin-me"], null);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "admin-me" });
      }}
    />
  );
}

// ---------------------------------------------------------------- sign in

function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");
  const set = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    onChange(next.join("").slice(0, 6));
  };
  return (
    <div className="grid grid-cols-6 gap-2" onPaste={(e) => {
      const t = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
      if (t) { e.preventDefault(); onChange(t); refs.current[Math.min(t.length, 5)]?.focus(); }
    }}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          className={`h-14 w-full rounded-xl bg-bg text-center font-serif text-2xl font-semibold outline-none ring-2 ${d ? "ring-brand" : "ring-line"} focus:ring-brand`}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={1}
          aria-label={`Digit ${i + 1}`}
          value={d}
          autoFocus={i === 0}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(-1);
            set(i, v);
            if (v && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
          }}
        />
      ))}
    </div>
  );
}

function AdminLogin({ offline }: { offline: boolean }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<Admin | { need_code: true }>("/admin/login", {
        body: { email, password, code: needCode ? code : undefined },
      });
      if ("need_code" in r) setNeedCode(true);
      else await qc.invalidateQueries({ queryKey: ["admin-me"] });
    } catch (x) {
      setErr(errMsg(x));
      if (needCode) setCode("");
    } finally {
      setBusy(false);
    }
  }
  // the sixth digit signs in, no button press needed
  useEffect(() => {
    if (needCode && code.length === 6 && !busy) void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  return (
    <div className="fixed inset-0 overflow-y-auto bg-brand text-onaccent">
      {/* ledger rules, faint, like the page of a khata */}
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "repeating-linear-gradient(0deg, currentColor 0 1px, transparent 1px 44px)" }} />
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gold opacity-25 blur-3xl" />
      <div className="relative mx-auto flex min-h-full max-w-md flex-col px-5 py-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface font-serif text-xl font-semibold text-brand" aria-hidden>H</span>
          <div className="leading-tight">
            <span className="block font-serif text-xl font-semibold">Hisab</span>
            <span className="text-xs opacity-80">Platform admin</span>
          </div>
        </div>
        <div className="flex flex-1 items-center py-8">
          <form onSubmit={submit} className="w-full space-y-5 rounded-3xl bg-surface p-6 text-ink shadow-float">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">Platform admin</span>
              <h1 className="mt-1 font-serif text-2xl font-semibold">{needCode ? "Enter your code" : "Admin sign in"}</h1>
              {needCode && <p className="mt-1 text-sm text-muted">Open your authenticator app and type the 6-digit code for Hisab admin.</p>}
            </div>
            {offline && <p className="rounded-xl bg-warntint p-3 text-sm text-warn">No connection to the server.</p>}
            {!needCode ? (
              <>
                <div>
                  <label className="label" htmlFor="a-email">Email</label>
                  <input id="a-email" className="field" type="email" autoCapitalize="none" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div>
                  <label className="label" htmlFor="a-pass">Password</label>
                  <PasswordInput id="a-pass" className="field" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
              </>
            ) : (
              <CodeBoxes value={code} onChange={setCode} />
            )}
            {err && <p role="alert" className="text-sm text-owed">{err}</p>}
            <button className="btn-primary w-full" disabled={busy || (needCode && code.length !== 6)}>
              {needCode ? "Verify and open admin" : "Continue"}
            </button>
            {needCode && (
              <button type="button" className="w-full text-center text-sm font-semibold text-brand" onClick={() => { setNeedCode(false); setCode(""); setErr(null); }}>
                Back
              </button>
            )}
          </form>
        </div>
        <p className="pb-2 text-center text-xs opacity-70">Shop ledgers are private and never shown here.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shell with tabs

type Tab = "dashboard" | "shops" | "payments" | "users" | "security" | "requests" | "feedback" | "invites" | "logs" | "settings";
const TAB_IDS: Tab[] = ["dashboard", "shops", "payments", "requests", "invites", "users", "security", "feedback", "logs", "settings"];

function AdminHome({ admin, onSignOut }: { admin: Admin; onSignOut: () => void }) {
  const fromHash = () => {
    const h = window.location.hash.replace("#", "") as Tab;
    return TAB_IDS.includes(h) ? h : "dashboard";
  };
  const [tab, setTabState] = useState<Tab>(fromHash);
  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, "", `#${t}`);
    window.scrollTo({ top: 0 });
  };
  const [jump, setJump] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setJump((v) => !v);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const reqs = useQuery({ queryKey: ["admin-requests"], queryFn: () => api<RequestRow[]>("/admin/requests?status=new"), refetchInterval: 60_000, refetchOnMount: "always" });
  const waiting = reqs.data?.length ?? 0;
  const fb = useQuery({ queryKey: ["admin-feedback"], queryFn: () => api<FeedbackRow[]>("/admin/feedback?status=new"), refetchInterval: 60_000, refetchOnMount: "always" });
  const unread = fb.data?.length ?? 0;
  const pay = useQuery({ queryKey: ["admin-payments"], queryFn: () => api<PaymentsData>("/admin/payments"), refetchInterval: 60_000, refetchOnMount: "always" });
  const toCheck = pay.data?.pending.length ?? 0;
  const nav: (NavItem & { id: Tab })[] = [
    { id: "dashboard", label: "Overview", sub: "numbers and graphs", icon: AIcon.dashboard },
    { id: "shops", label: "Shops", sub: "every shop, trial and paid", icon: AIcon.shops },
    { id: "payments", label: "Payments", sub: "check and confirm what shops paid", icon: AIcon.payments, badge: toCheck || undefined },
    { id: "requests", label: "Requests", sub: "people asking for access", icon: AIcon.requests, badge: waiting || undefined },
    { id: "invites", label: "Invites", sub: "invite links", icon: AIcon.invites },
    { id: "users", label: "Users", sub: "sign-ins and devices", icon: AIcon.users },
    { id: "security", label: "Security", sub: "flags and sign-in history", icon: AIcon.security },
    { id: "feedback", label: "Feedback", sub: "messages from shops", icon: AIcon.feedback, badge: unread || undefined },
    { id: "logs", label: "Logs", sub: "admin actions and SMS", icon: AIcon.logs },
    { id: "settings", label: "Settings", sub: "trial days, two-step", icon: AIcon.settings },
  ];
  const cur = nav.find((n) => n.id === tab)!;
  const brand = (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand font-serif text-lg font-semibold text-onaccent" aria-hidden>H</span>
      <div className="leading-tight">
        <span className="block font-serif text-lg font-semibold">Hisab</span>
        <span className="hidden text-xs text-muted sm:block">{admin.name}</span>
      </div>
    </div>
  );
  const right = (
    <>
      <button className="hidden h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm text-muted ring-1 ring-line hover:text-ink lg:flex" onClick={() => setJump(true)} aria-label="Quick jump">
        <AIcon.search width={18} height={18} /> Jump to <kbd className="rounded-md bg-tint px-1.5 py-0.5 text-[11px] font-semibold">Ctrl K</kbd>
      </button>
      <ThemeToggle />
      <button className="flex h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-owed ring-1 ring-line" onClick={onSignOut} aria-label="Sign out">
        <AIcon.logout width={18} height={18} /> <span className="hidden sm:inline">Sign out</span>
      </button>
    </>
  );
  return (
    <div className="min-h-screen bg-bg pb-28 md:pb-12">
      <AdminDock items={nav} active={tab} onPick={(id) => setTab(id as Tab)} right={right} brand={brand} />
      <main className="mx-auto max-w-6xl px-4 pt-2 md:px-6">
        <PageHeader title={cur.label} sub={cur.sub} />
        {tab === "dashboard" && <Dashboard onOpenSecurity={() => setTab("security")} />}
        {tab === "shops" && <ShopsTab />}
        {tab === "payments" && <PaymentsTab data={pay.data} loading={pay.isLoading} />}
        {tab === "users" && <UsersTab />}
        {tab === "security" && <SecurityTab />}
        {tab === "requests" && <RequestsTab rows={reqs.data} loading={reqs.isLoading} />}
        {tab === "feedback" && <FeedbackTab rows={fb.data} loading={fb.isLoading} />}
        {tab === "invites" && <InvitesTab />}
        {tab === "logs" && <LogsTab />}
        {tab === "settings" && <SettingsTab admin={admin} />}
      </main>
      {jump && <QuickJump items={nav} extra={[{ id: "out", label: "Sign out", run: onSignOut }]} onPick={(id) => setTab(id as Tab)} onClose={() => setJump(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- feedback

interface FeedbackRow {
  id: string;
  kind: "problem" | "question" | "idea";
  message: string;
  contact: string | null;
  created_at: string;
  shop_name: string;
  user_name: string;
  user_login: string | null;
}

function FeedbackTab({ rows, loading }: { rows?: FeedbackRow[]; loading: boolean }) {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const done = useMutation({
    mutationFn: (id: string) => api(`/admin/feedback/${id}/done`, { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-feedback"] }),
    onError: (e) => setErr(errMsg(e)),
  });
  if (loading) return <Spinner />;
  return (
    <div className="space-y-3">
      {err && <p role="alert" className="text-owed">{err}</p>}
      {(rows ?? []).length === 0 && <p className="muted">No new messages.</p>}
      {(rows ?? []).map((r) => (
        <div key={r.id} className="card space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold">{r.shop_name}</p>
              <p className="truncate text-xs text-muted">{r.user_name}{r.user_login ? ` · ${r.user_login}` : ""} · {ago(r.created_at)}</p>
            </div>
            <span className="rounded-full bg-tint px-2 py-0.5 text-xs font-semibold capitalize text-brand">{r.kind}</span>
          </div>
          <p className="whitespace-pre-wrap text-sm">{r.message}</p>
          {r.contact && <p className="text-sm">Reply to: <b>{r.contact}</b></p>}
          <button className="btn-secondary !min-h-[40px] w-full text-sm" onClick={() => done.mutate(r.id)}>Mark as done</button>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- shops

const STATE_FILTERS = ["all", "trial", "active", "expired", "suspended"] as const;
const TONE: Record<string, string> = { trial: "border-l-gold", active: "border-l-recv", expired: "border-l-owed", suspended: "border-l-owed" };

function ShopsTab() {
  const q = useQuery({
    queryKey: ["admin-shops"],
    queryFn: () => api<{ summary: Record<string, string | number>; shops: ShopRow[] }>("/admin/shops"),
    refetchOnMount: "always", // new shops can appear any time; always show the latest when the tab opens
  });
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [state, setState] = useState<(typeof STATE_FILTERS)[number]>("all");
  if (q.isLoading) return <Spinner />;
  if (!q.data) return <p role="alert" className="text-owed">{errMsg(q.error)}</p>;
  const { summary, shops } = q.data;
  const shown = shops.filter(
    (s) => (state === "all" || s.state === state) && `${s.name} ${s.owner_name} ${s.owner_email}`.toLowerCase().includes(filter.toLowerCase()),
  );
  const tiles: [string, string | number, string][] = [
    ["Total shops", shops.length, ""],
    ["Paying", summary.active, "text-recv"],
    ["On trial", summary.trial, "text-brand"],
    ["Expired", summary.expired, "text-owed"],
    ["Received this month", `Rs ${Number(summary.received_this_month).toLocaleString("en-IN")}`, ""],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {tiles.map(([label, value, tone], i) => (
          <div key={label} className={`rounded-2xl bg-surface p-4 ring-1 ring-line ${i === 4 ? "col-span-2 md:col-span-1" : ""}`}>
            <p className="text-xs text-muted">{label}</p>
            <p className={`mt-1 whitespace-nowrap font-serif text-2xl font-semibold ${tone}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <AIcon.search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" width={20} height={20} />
          <input className="field !h-[48px] !rounded-full !pl-11" type="search" placeholder="Search shop, owner or email" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {STATE_FILTERS.map((k) => (
            <button key={k} className={`pill capitalize ${state === k ? "pill-on" : ""}`} aria-pressed={state === k} onClick={() => setState(k)}>
              {k === "all" ? `All (${shops.length})` : `${k} (${shops.filter((s) => s.state === k).length})`}
            </button>
          ))}
        </div>
      </div>

      {/* laptop: a proper table */}
      <div className="hidden overflow-hidden rounded-2xl bg-surface ring-1 ring-line lg:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-tint text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Shop</th>
              <th className="px-4 py-3 font-semibold">Owner</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Customers</th>
              <th className="px-4 py-3 text-right font-semibold">Bills</th>
              <th className="px-4 py-3 font-semibold">Last entry</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((s) => (
              <tr key={s.id} tabIndex={0} className="cursor-pointer hover:bg-tint focus:bg-tint focus:outline-none" onClick={() => setOpen(s.id)} onKeyDown={(e) => e.key === "Enter" && setOpen(s.id)}>
                <td className="px-4 py-3 font-semibold">{s.name}</td>
                <td className="px-4 py-3"><span className="block">{s.owner_name}</span><span className="text-xs text-muted">{s.owner_email}</span></td>
                <td className="px-4 py-3"><StatePill shop={s} /></td>
                <td className="px-4 py-3 text-right tabular-nums">{s.customers}</td>
                <td className="px-4 py-3 text-right tabular-nums">{s.bills}</td>
                <td className="px-4 py-3 text-muted">{ago(s.last_activity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* phone and tablet: cards */}
      <ul className="space-y-2 lg:hidden">
        {shown.map((s) => (
          <li key={s.id}>
            <button className={`w-full rounded-2xl border-l-4 bg-surface p-4 text-left ring-1 ring-line ${TONE[s.state] ?? ""}`} onClick={() => setOpen(s.id)}>
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-semibold">{s.name}</p>
                <StatePill shop={s} />
              </div>
              <p className="mt-0.5 truncate text-sm">{s.owner_name} · <span className="text-muted">{s.owner_email}</span></p>
              <p className="mt-2 text-xs text-muted">{s.customers} customers · {s.bills} bills · last entry {ago(s.last_activity)}</p>
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (
        <p className="rounded-2xl bg-surface p-6 text-center text-muted ring-1 ring-line">
          {shops.length === 0 ? "No shops yet. Invite someone from the Invites section." : "No shop matches."}
        </p>
      )}
      {open && <ShopPanel shopId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- requests

function RequestsTab({ rows, loading }: { rows?: RequestRow[]; loading: boolean }) {
  const qc = useQueryClient();
  // An approved request leaves the server's "new" list at once, so its link is kept here until the tab is left.
  const [made, setMade] = useState<Record<string, { req: RequestRow; inv: MadeInvite }>>({});
  const [err, setErr] = useState<string | null>(null);
  const approve = useMutation({
    mutationFn: (r: RequestRow) => api<MadeInvite>(`/admin/requests/${r.id}/approve`, { body: {} }).then((inv) => ({ r, inv })),
    onSuccess: ({ r, inv }) => {
      setMade((m) => ({ ...m, [r.id]: { req: r, inv } }));
      setErr(null);
      void qc.invalidateQueries({ queryKey: ["admin-invites"] });
      void qc.invalidateQueries({ queryKey: ["admin-requests"] }); // the tab count drops; the link stays shown here
    },
    onError: (e) => setErr(errMsg(e)),
  });
  const reject = useMutation({
    mutationFn: (id: string) => api(`/admin/requests/${id}/reject`, { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-requests"] }),
    onError: (e) => setErr(errMsg(e)),
  });
  if (loading) return <Spinner />;
  const waiting = (rows ?? []).filter((r) => !made[r.id]);
  const done = Object.values(made);
  return (
    <div className="space-y-3">
      {err && <p role="alert" className="text-owed">{err}</p>}
      {waiting.length === 0 && done.length === 0 && <p className="muted">No new requests.</p>}
      {done.map(({ req, inv }) => (
        <div key={req.id} className="card space-y-2">
          <p className="font-semibold">{req.shop_name}</p>
          <p className="text-sm">{req.owner_name} · {req.contact}</p>
          <LinkBox link={inv.link} note={inv.emailed ? "Approved. Invite emailed, the link is here too." : "Approved. Send them this link."} />
        </div>
      ))}
      {waiting.map((r) => (
        <div key={r.id} className="card space-y-2">
          <div>
            <p className="font-semibold">{r.shop_name}</p>
            <p className="text-sm">{r.owner_name} · {r.contact}{r.city ? ` · ${r.city}` : ""}</p>
            {r.message && <p className="muted mt-1">“{r.message}”</p>}
            <p className="mt-1 text-xs text-muted">{ago(r.created_at)}</p>
          </div>
          <div className="flex gap-2">
            <button className="btn-secondary flex-1" disabled={reject.isPending} onClick={() => reject.mutate(r.id)}>Reject</button>
            <button className="btn-primary flex-1" disabled={approve.isPending} onClick={() => approve.mutate(r)}>Approve</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- invites

function InvitesTab() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin-invites"], queryFn: () => api<InviteRow[]>("/admin/invites"), refetchOnMount: "always" });
  const [f, setF] = useState({ email: "", shop_name: "", owner_name: "", trial_days: "" });
  const [made, setMade] = useState<MadeInvite | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      api<MadeInvite>("/admin/invites", {
        body: { email: f.email || null, shop_name: f.shop_name || null, owner_name: f.owner_name || null, trial_days: f.trial_days ? Number(f.trial_days) : null },
      }),
    onSuccess: (r) => {
      setMade(r);
      setErr(null);
      setF({ email: "", shop_name: "", owner_name: "", trial_days: "" });
      void qc.invalidateQueries({ queryKey: ["admin-invites"] });
    },
    onError: (e) => setErr(errMsg(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/admin/invites/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-invites"] }),
  });
  return (
    <div className="space-y-4">
      <form className="card space-y-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <h2 className="font-semibold">Invite someone</h2>
        <input className="field" type="email" placeholder="Email (optional, the invite is sent there)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <input className="field" placeholder="Shop name" value={f.shop_name} onChange={(e) => setF({ ...f, shop_name: e.target.value })} />
          <input className="field" placeholder="Owner name" value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} />
        </div>
        <input className="field" inputMode="numeric" placeholder="Trial days (empty = default)" value={f.trial_days} onChange={(e) => setF({ ...f, trial_days: e.target.value })} />
        {err && <p role="alert" className="text-sm text-owed">{err}</p>}
        <button className="btn-primary w-full" disabled={create.isPending}>Create invite link</button>
        {made && <LinkBox link={made.link} note={made.emailed ? "Invite emailed. The link is also here." : "Invite created. Send this link."} />}
      </form>
      <div>
        <h2 className="sec-title mb-2">All invites</h2>
        {list.isLoading ? <Spinner /> : (
          <ul className="card-list text-sm">
            {(list.data ?? []).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{i.shop_name || i.email || "Open invite"}</p>
                  <p className="text-xs text-muted">{i.email ?? "no email"} · {i.trial_days}-day trial · {i.status === "open" ? `expires ${fmtDate(i.expires_at)}` : fmtDate(i.created_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.status === "used" ? "bg-tint text-recv" : i.status === "open" ? "bg-warntint text-warn" : "bg-owedtint text-owed"}`}>{i.status}</span>
                  {i.status === "open" && <button className="muted underline" onClick={() => revoke.mutate(i.id)}>Revoke</button>}
                </div>
              </li>
            ))}
            {(list.data ?? []).length === 0 && <li className="muted p-3">No invites yet.</li>}
          </ul>
        )}
        <p className="muted mt-2">A link is shown only once, when it is created. If it is lost, revoke it and make a new one.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- settings and two-step sign-in

function PaymentsTab({ data, loading }: { data?: PaymentsData; loading: boolean }) {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [days, setDays] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const done = () => {
    setErr(null);
    void qc.invalidateQueries({ queryKey: ["admin-payments"] });
    void qc.invalidateQueries({ queryKey: ["admin-shops"] });
  };
  const decide = useMutation({
    mutationFn: ({ id, ok }: { id: string; ok: boolean }) =>
      api(`/admin/claims/${id}/${ok ? "confirm" : "reject"}`, {
        body: ok ? { extend_days: days[id] ? Number(days[id]) : undefined } : { note: reason[id]?.trim() || undefined },
      }),
    onSuccess: done,
    onError: (e) => setErr(errMsg(e)),
  });
  if (loading || !data) return <Spinner />;
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="sec-title pl-1">To check ({data.pending.length})</h2>
        {data.pending.length === 0 && <p className="rounded-2xl bg-surface p-6 text-center text-muted ring-1 ring-line">Nothing waiting. When a shop sends a payment note it appears here.</p>}
        {err && <p role="alert" className="text-sm text-owed">{err}</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {data.pending.map((c) => (
            <article key={c.id} className="space-y-3 rounded-2xl border-l-4 border-l-gold bg-surface p-4 ring-1 ring-line">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{c.shop_name}</p>
                  <p className="text-sm text-muted">{ago(c.created_at)}</p>
                </div>
                <p className="shrink-0 whitespace-nowrap font-serif text-xl font-semibold">Rs {Number(c.amount).toLocaleString("en-IN")}</p>
              </div>
              <p className="text-sm">
                <b className="capitalize">{c.plan}</b> · {c.mode} · reference <b className="break-all">{c.reference}</b>
                {c.note ? <span className="block text-muted">{c.note}</span> : null}
              </p>
              <p className="rounded-xl bg-tint px-3 py-2 text-xs text-muted">Open your {c.mode} app and check this amount and reference really arrived before confirming.</p>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-28">
                  <label className="label text-xs">Days to add</label>
                  <input className="field !min-h-[44px]" inputMode="numeric" placeholder={c.plan === "yearly" ? "365" : "30"} value={days[c.id] ?? ""} onChange={(e) => setDays({ ...days, [c.id]: e.target.value })} />
                </div>
                <button className="btn-primary flex-1" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, ok: true })}>Confirm and extend</button>
              </div>
              <div className="flex gap-2">
                <input className="field !min-h-[44px] flex-1" placeholder="Reason if not received (shown to the shop)" maxLength={300} value={reason[c.id] ?? ""} onChange={(e) => setReason({ ...reason, [c.id]: e.target.value })} />
                <button className="btn-secondary !text-owed" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, ok: false })}>Reject</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="sec-title pl-1">Confirmed payments</h2>
        {data.recent.length === 0 ? (
          <p className="muted px-1">None yet.</p>
        ) : (
          <ul className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line divide-y divide-line">
            {data.recent.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-semibold">{p.shop_name}</span>
                  <span className="block truncate text-xs text-muted">{p.mode}{p.note ? ` · ${p.note}` : ""}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block whitespace-nowrap font-semibold">Rs {Number(p.amount).toLocaleString("en-IN")}</span>
                  <span className="block text-xs text-muted">{fmtDate(p.paid_on)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.decided.some((c) => c.status === "rejected") && (
        <section className="space-y-2">
          <h2 className="sec-title pl-1">Rejected notes</h2>
          <ul className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line divide-y divide-line">
            {data.decided.filter((c) => c.status === "rejected").map((c) => (
              <li key={c.id} className="px-4 py-3 text-sm">
                <b>{c.shop_name}</b> · Rs {Number(c.amount).toLocaleString("en-IN")} · {c.reference}
                {c.decision_note ? <span className="block text-xs text-muted">{c.decision_note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SettingsTab({ admin }: { admin: Admin }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<Platform>("/admin/settings") });
  const [draft, setDraft] = useState<{ trial: string; invite: string; monthly: string; yearly: string; info: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: Partial<Platform>) => api<Platform>("/admin/settings", { method: "PUT", body }),
    onSuccess: (r) => {
      qc.setQueryData(["admin-settings"], r);
      setMsg("Saved");
      setErr(null);
    },
    onError: (e) => setErr(errMsg(e)),
  });
  if (!q.data) return <Spinner />;
  const s = q.data;
  const d = draft ?? { trial: String(s.trial_days), invite: String(s.invite_days), monthly: String(s.price_monthly), yearly: String(s.price_yearly), info: s.pay_info };
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h2 className="font-semibold">Platform settings</h2>
        <div>
          <label className="label">Free trial for new shops (days)</label>
          <input className="field" inputMode="numeric" value={d.trial} onChange={(e) => setDraft({ ...d, trial: e.target.value })} />
        </div>
        <div>
          <label className="label">Invite link valid for (days)</label>
          <input className="field" inputMode="numeric" value={d.invite} onChange={(e) => setDraft({ ...d, invite: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Monthly price (Rs, 30 days)</label>
            <input className="field" inputMode="numeric" value={d.monthly} onChange={(e) => setDraft({ ...d, monthly: e.target.value })} />
          </div>
          <div>
            <label className="label">Yearly price (Rs, 365 days)</label>
            <input className="field" inputMode="numeric" value={d.yearly} onChange={(e) => setDraft({ ...d, yearly: e.target.value })} />
          </div>
        </div>
        <p className="muted">A price of 0 hides that plan. With both at 0, shops are told to contact you instead of seeing a price.</p>
        <div>
          <label className="label">Payment details shown to shops (your eSewa / Khalti number, bank account, WhatsApp)</label>
          <textarea className="field !h-auto min-h-[110px] py-3" maxLength={800} value={d.info} onChange={(e) => setDraft({ ...d, info: e.target.value })} placeholder={"eSewa: 98XXXXXXXX (Your Name)\nKhalti: 98XXXXXXXX\nBank: ABC Bank, A/C 0000000000\nWhatsApp: 98XXXXXXXX"} />
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-5 w-5" checked={s.requests_open} onChange={(e) => save.mutate({ requests_open: e.target.checked })} />
          <span>Accept access requests (shows the request form)</span>
        </label>
        {err && <p role="alert" className="text-sm text-owed">{err}</p>}
        {msg && <p role="status" className="text-sm text-recv">{msg}</p>}
        <button className="btn-primary w-full" disabled={save.isPending}
          onClick={() => save.mutate({ trial_days: Number(d.trial), invite_days: Number(d.invite), price_monthly: Number(d.monthly) || 0, price_yearly: Number(d.yearly) || 0, pay_info: d.info })}>
          Save
        </button>
        <p className="muted">After a trial or paid period ends a shop becomes read-only: they can look and export, but not add or change entries.</p>
      </div>
      <TwoStep admin={admin} />
    </div>
  );
}

function TwoStep({ admin }: { admin: Admin }) {
  const qc = useQueryClient();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const done = () => { setSetup(null); setCode(""); setPassword(""); setErr(null); void qc.invalidateQueries({ queryKey: ["admin-me"] }); };
  const go = async (f: () => Promise<unknown>) => { try { await f(); done(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Two-step sign-in</h2>
      {admin.two_step ? (
        <>
          <p className="text-sm text-recv">On. Signing in needs a code from your authenticator app.</p>
          <PasswordInput className="field" placeholder="Your password, to turn it off" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="btn-secondary w-full !text-owed" disabled={!password} onClick={() => void go(() => api("/admin/two-step/off", { body: { password } }))}>Turn off</button>
        </>
      ) : setup ? (
        <>
          <p className="text-sm">Open your authenticator app (Google Authenticator, Authy, Microsoft Authenticator), choose “Enter a setup key”, and type this key:</p>
          <p className="break-all rounded-xl bg-tint p-3 font-mono text-sm tracking-wider">{setup.secret}</p>
          <p className="muted">Account name: {admin.email}. Then enter the 6-digit code it shows.</p>
          <input className="field" inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-primary w-full" disabled={code.length !== 6} onClick={() => void go(() => api("/admin/two-step/confirm", { body: { code } }))}>Turn on</button>
        </>
      ) : (
        <>
          <p className="muted">Strongly recommended: this login can reach every shop. Add a code from your phone on top of the password.</p>
          <button className="btn-primary w-full" onClick={async () => { try { setErr(null); setSetup(await api("/admin/two-step/start", { body: {} })); } catch (x) { setErr(errMsg(x)); } }}>Set up</button>
        </>
      )}
      {err && <p role="alert" className="text-sm text-owed">{err}</p>}
    </div>
  );
}
