import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import PasswordInput from "./PasswordInput";
import { api } from "../lib/api";
import type { Settings } from "../lib/types";

/*
 * Settings > Login and contact (owner only).
 * - Mobile number: add or change. Needs the current password, then a 6-digit code sent to the new number.
 * - Email: add. Needs the current password, then a link is emailed; the email is used only after the link is opened.
 * Either one can then be used to sign in. Backups and password-reset links go to the confirmed email.
 */
const show = (m: string | null | undefined) => (m ? m.replace(/^\+977/, "") : null);

export default function LoginContactForm({ s }: { s: Settings }) {
  const { t } = useTranslation();
  return (
    <div className="card space-y-5">
      <p className="muted">{t("lcHelp")}</p>
      <MobileBlock s={s} />
      <EmailBlock s={s} />
    </div>
  );
}

function errText(x: unknown, t: (k: string) => string): string {
  return x instanceof Error ? (x.message === "Network unreachable" ? t("needsConnection") : x.message) : String(x);
}

function MobileBlock({ s }: { s: Settings }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function reset() {
    setOpen(false);
    setAsked(false);
    setMobile("");
    setPassword("");
    setCode("");
    setErr(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (!asked) {
        await api("/account/mobile/start", { body: { mobile, password } });
        setAsked(true);
      } else {
        await api("/account/mobile/confirm", { body: { mobile, code } });
        await Promise.all([qc.invalidateQueries({ queryKey: ["settings"] }), qc.invalidateQueries({ queryKey: ["shop-profile"] })]);
        reset();
        setDone(true);
      }
    } catch (x) {
      setErr(errText(x, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="label">{t("lcMobile")}</div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{s.mobile ? `+977 ${show(s.mobile)}` : <span className="muted">{t("lcNone")}</span>}</div>
        {!open && s.sms_ready && (
          <button type="button" className="btn-secondary" onClick={() => { setOpen(true); setDone(false); }}>
            {s.mobile ? t("lcChange") : t("lcAdd")}
          </button>
        )}
      </div>
      {!s.sms_ready && <p className="muted text-xs">{t("lcSmsOff")}</p>}
      {done && <p role="status" className="text-sm text-recv">{t("lcMobileSaved")}</p>}
      {open && (
        <form onSubmit={submit} className="space-y-2 border-t border-line pt-3">
          <div className="flex items-center gap-2">
            <span className="text-muted">+977</span>
            <input className="field" type="tel" inputMode="numeric" autoComplete="off" placeholder={t("suMobileLabel")} value={mobile} onChange={(e) => setMobile(e.target.value)} required minLength={10} maxLength={14} readOnly={asked} aria-label={t("suMobileLabel")} />
          </div>
          {!asked && <PasswordInput className="field" placeholder={t("lcCurrentPassword")} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required aria-label={t("lcCurrentPassword")} />}
          {asked && (
            <>
              <p className="text-sm text-recv">{t("lcCodeSent")}</p>
              <input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} placeholder={t("resetCodeLabel")} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required aria-label={t("resetCodeLabel")} />
            </>
          )}
          {err && <p role="alert" className="text-sm text-owed">{err}</p>}
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy}>{asked ? t("lcConfirm") : t("suSendCode")}</button>
            <button type="button" className="btn-secondary" onClick={reset}>{t("cancel")}</button>
          </div>
        </form>
      )}
    </div>
  );
}

function EmailBlock({ s }: { s: Settings }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ email: string }>("/account/email/start", { body: { email, password } });
      setSentTo(r.email);
      setOpen(false);
      setEmail("");
      setPassword("");
    } catch (x) {
      setErr(errText(x, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-line pt-4">
      <div className="label">{t("lcEmail")}</div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-all font-medium">
          {s.email ? (
            <>
              {s.email} {!s.email_verified && <span className="text-sm text-warn">({t("lcUnconfirmed")})</span>}
            </>
          ) : (
            <span className="muted">{t("lcNone")}</span>
          )}
        </div>
        {!open && s.email_enabled && (
          <button type="button" className="btn-secondary" onClick={() => { setOpen(true); setSentTo(null); }}>
            {s.email ? t("lcChange") : t("lcAdd")}
          </button>
        )}
      </div>
      {!s.email_enabled && <p className="muted text-xs">{t("lcEmailOff")}</p>}
      {sentTo && <p role="status" className="text-sm text-recv">{t("lcLinkSent", { email: sentTo })}</p>}
      {open && (
        <form onSubmit={submit} className="space-y-2 border-t border-line pt-3">
          <input className="field" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" placeholder={t("lcEmail")} value={email} onChange={(e) => setEmail(e.target.value)} required aria-label={t("lcEmail")} />
          <PasswordInput className="field" placeholder={t("lcCurrentPassword")} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required aria-label={t("lcCurrentPassword")} />
          {err && <p role="alert" className="text-sm text-owed">{err}</p>}
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy}>{t("lcSendLink")}</button>
            <button type="button" className="btn-secondary" onClick={() => { setOpen(false); setErr(null); }}>{t("cancel")}</button>
          </div>
        </form>
      )}
    </div>
  );
}
