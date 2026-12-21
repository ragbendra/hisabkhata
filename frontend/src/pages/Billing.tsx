import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { useFmt } from "../lib/format";
import { ErrorBox, Spinner } from "../components/ui";
import { IconBack } from "../components/icons";
import { SupportBlock } from "../components/SupportLinks";

/*
 * Activate / renew. There is no card or wallet connection: the owner pays Hisab's eSewa, Khalti or bank account,
 * then types the reference here. The platform admin checks the money arrived and confirms, and only then does
 * the end date move. Steps: plan -> how to pay -> reference -> sent.
 */
interface Plan { id: "monthly" | "yearly"; days: number; price: number }
interface Claim { id: string; plan: string; amount: string; mode: string; reference: string; status: "pending" | "confirmed" | "rejected"; created_at: string; decision_note: string | null }
interface Billing {
  subscription: { state: string; days_left: number | null; access_until_date: string | null };
  plans: Plan[];
  pay_info: string;
  claims: Claim[];
  payments: { id: string; amount: string; mode: string; paid_on: string; extended_to: string | null }[];
}

const MODES = [
  { id: "esewa", label: "eSewa" },
  { id: "khalti", label: "Khalti" },
  { id: "bank", label: "Bank" },
  { id: "other", label: "Other" },
];
const npDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });

export default function BillingPage() {
  const { t } = useTranslation();
  const f = useFmt();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["billing"], queryFn: () => api<Billing>("/billing"), refetchOnMount: "always" });
  const { hash } = useLocation();
  const [step, setStep] = useState<"plan" | "method" | "details" | "sent">("plan");
  const [plan, setPlan] = useState<"monthly" | "yearly">("monthly");
  const [mode, setMode] = useState("esewa");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const send = useMutation({
    mutationFn: () => api("/billing/claims", { body: { plan, mode, reference: ref.trim(), note: note.trim() || undefined } }),
    onSuccess: () => {
      setStep("sent");
      setRef("");
      setNote("");
      void qc.invalidateQueries({ queryKey: ["billing"] });
    },
  });
  useEffect(() => {
    if (hash === "#history" && q.data) document.getElementById("history")?.scrollIntoView({ block: "start" });
  }, [hash, q.data]);
  if (q.isLoading) return <Spinner />;
  if (!q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const chosen = d.plans.find((p) => p.id === plan) ?? d.plans[0];
  const pending = d.claims.find((c) => c.status === "pending");
  const sub = d.subscription;
  const title = sub.state === "active" ? t("yourPlan") : t("activateHisab");
  const statusLine =
    sub.state === "trial" ? t("subTrialDays", { n: sub.days_left ?? 0 })
    : sub.state === "expired" ? t("planEnded", { date: sub.access_until_date ? f.date(sub.access_until_date) : "" })
    : sub.access_until_date ? t("planActiveUntil", { date: f.date(sub.access_until_date) }) : t("planActive");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(d.pay_info);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* the text is on screen anyway */ }
  };
  const perText = (p: Plan) => `${f.money(String(p.price))} ${t("planFor", { n: p.days })}`;

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center gap-3 pt-2">
        <Link to="/settings" className="inline-flex min-h-touch shrink-0 items-center gap-1 rounded-full bg-surface pl-3 pr-4 text-sm font-semibold ring-1 ring-line hover:bg-tint">
          <IconBack size={20} />
          {t("back")}
        </Link>
        <h1 className="font-serif text-2xl font-semibold">{title}</h1>
      </div>

      <p className="rounded-card bg-tint px-4 py-3 text-[15px] font-semibold ring-1 ring-line" role="status">{statusLine}</p>

      {pending && step !== "sent" && (
        <p className="rounded-card bg-warntint px-4 py-3 text-sm text-warn" role="status">
          {t("claimPending", { ref: pending.reference })}
        </p>
      )}

      {d.plans.length === 0 ? (
        <section className="card space-y-2">
          <p>{t("payNotReady")}</p>
          {d.pay_info && <p className="whitespace-pre-line text-sm text-muted">{d.pay_info}</p>}
        </section>
      ) : step === "plan" ? (
        <section className="space-y-4 rounded-card border-l-4 border-l-gold bg-surface p-4 ring-1 ring-line">
          <div>
            <span className="text-xs text-muted">{t("planLabel")}</span>
            <p className="text-sm text-muted">{t("planSub")}</p>
          </div>
          <div className="space-y-2" role="radiogroup" aria-label={t("planLabel")}>
            {d.plans.map((p) => (
              <button
                key={p.id}
                role="radio"
                aria-checked={plan === p.id}
                onClick={() => setPlan(p.id)}
                className={`flex min-h-[64px] w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left ${plan === p.id ? "bg-tint ring-2 ring-brand" : "bg-surface ring-1 ring-line"}`}
              >
                <span>
                  <span className="block font-semibold">{t(p.id === "monthly" ? "planMonthly" : "planYearly")}</span>
                  {p.id === "yearly" && d.plans.length > 1 && d.plans[0].price * 12 > p.price && (
                    <span className="text-xs font-semibold text-recv">{t("planSave", { n: f.money(String(d.plans[0].price * 12 - p.price)) })}</span>
                  )}
                </span>
                <span className="text-right font-serif text-lg font-semibold">{perText(p)}</span>
              </button>
            ))}
          </div>
          <ul className="space-y-2 text-[15px]">
            {["inc1", "inc2", "inc3", "inc4"].map((k) => (
              <li key={k} className="flex items-start gap-2">
                <span aria-hidden className="mt-0.5 text-recv">✓</span>
                <span>{t(`plan_${k}`)}</span>
              </li>
            ))}
          </ul>
          <button className="btn-primary w-full" onClick={() => setStep("method")}>{t("payNow")}</button>
        </section>
      ) : step === "method" ? (
        <section className="space-y-3">
          <p className="px-1 text-sm text-muted">{t("payTotal", { amount: chosen ? perText(chosen) : "" })}</p>
          {MODES.map((m) => (
            <button
              key={m.id}
              className="flex min-h-[64px] w-full items-center justify-between rounded-2xl bg-surface px-5 ring-1 ring-line hover:bg-tint"
              onClick={() => { setMode(m.id); setStep("details"); }}
            >
              <span className="font-serif text-lg font-semibold">{m.id === "other" ? t("payOther") : m.label}</span>
              <span className="text-sm font-semibold text-brand">{t("select")} ›</span>
            </button>
          ))}
          <button className="w-full py-2 text-center text-sm font-semibold text-brand" onClick={() => setStep("plan")}>{t("back")}</button>
        </section>
      ) : step === "details" ? (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <section className="space-y-3 rounded-card bg-surface p-4 ring-1 ring-line">
            <p className="text-sm text-muted">{t("payStep1", { amount: chosen ? f.money(String(chosen.price)) : "" })}</p>
            {d.pay_info ? (
              <div className="rounded-xl bg-tint p-3">
                <p className="whitespace-pre-line text-[15px] font-semibold">{d.pay_info}</p>
                <button type="button" className="mt-2 text-sm font-semibold text-brand underline" onClick={copy}>{copied ? t("copied") : t("copyDetails")}</button>
              </div>
            ) : (
              <p className="text-sm text-owed">{t("payNoInfo")}</p>
            )}
          </section>
          <section className="space-y-3 rounded-card bg-surface p-4 ring-1 ring-line">
            <p className="text-sm text-muted">{t("payStep2")}</p>
            <div>
              <label className="label" htmlFor="pay-ref">{t("payRef")}</label>
              <input id="pay-ref" className="field" value={ref} onChange={(e) => setRef(e.target.value)} minLength={3} maxLength={80} required autoComplete="off" />
            </div>
            <div>
              <label className="label" htmlFor="pay-note">{t("payNote")}</label>
              <input id="pay-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            </div>
            {send.error && <p role="alert" className="text-sm text-owed">{(send.error as Error).message}</p>}
            <button className="btn-primary w-full" disabled={send.isPending || ref.trim().length < 3}>{t("payDone")}</button>
          </section>
          <button type="button" className="w-full py-2 text-center text-sm font-semibold text-brand" onClick={() => setStep("method")}>{t("back")}</button>
        </form>
      ) : (
        <section className="space-y-3 rounded-card border-l-4 border-l-recv bg-surface p-4 ring-1 ring-line" role="status">
          <h2 className="font-serif text-xl font-semibold">{t("paySentTitle")}</h2>
          <p className="text-[15px]">{t("paySentMsg")}</p>
          <button className="btn-secondary w-full" onClick={() => setStep("plan")}>{t("ok")}</button>
        </section>
      )}

      <section id="history" className="space-y-2 pt-2">
        <h2 className="sec-title pl-1">{t("payHistory")}</h2>
        {d.claims.length === 0 && d.payments.length === 0 ? (
          <p className="muted px-1">{t("payNone")}</p>
        ) : (
          <>
            {d.claims.filter((c) => c.status !== "confirmed").map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
                <span className="min-w-0">
                  <span className="block font-semibold">{f.money(c.amount)} · {c.mode}</span>
                  <span className="block truncate text-xs text-muted">{c.reference} · {f.date(npDay(c.created_at))}</span>
                  {c.decision_note && <span className="block text-xs text-owed">{c.decision_note}</span>}
                </span>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${c.status === "pending" ? "bg-warntint text-warn" : "bg-owedtint text-owed"}`}>
                  {t(c.status === "pending" ? "claimWaiting" : "claimRejected")}
                </span>
              </div>
            ))}
            {d.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
                <span className="min-w-0">
                  <span className="block font-semibold">{f.money(p.amount)} · {p.mode}</span>
                  <span className="block text-xs text-muted">{f.date(p.paid_on)}{p.extended_to ? ` · ${t("validTill")} ${f.date(npDay(p.extended_to))}` : ""}</span>
                </span>
                <span className="shrink-0 rounded-full bg-tint px-3 py-1 text-xs font-semibold text-recv">{t("claimConfirmed")}</span>
              </div>
            ))}
          </>
        )}
      </section>
      <SupportBlock />
    </div>
  );
}
