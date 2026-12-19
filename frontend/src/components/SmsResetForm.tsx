import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import PasswordInput from "./PasswordInput";
import { api } from "../lib/api";

/** 10 local digits. Only a 13-digit number that begins 977 has the country code, so a local number such as 977... is kept. */
function localDigits(raw: string): string {
  const d = raw.replace(/\D/g, "");
  return d.length === 13 && d.startsWith("977") ? d.slice(3) : d;
}

/* Forgot password with the mobile number: ask for a code, then enter it with a new password. */
export default function SmsResetForm({ onBack, initialMobile = "" }: { onBack: () => void; initialMobile?: string }) {
  const { t } = useTranslation();
  const [mobile, setMobile] = useState(localDigits(initialMobile));
  const [asked, setAsked] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (!asked) {
        await api("/public/reset/start", { body: { mobile } });
        setAsked(true);
      } else {
        await api("/public/reset/confirm", { body: { mobile, code, password } });
        setDone(true);
      }
    } catch (x) {
      setErr(x instanceof Error && x.message !== "Network unreachable" ? x.message : t("offlineNoData", { defaultValue: "No connection. Please try again." }));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-3">
        <p>{t("passwordChanged")}</p>
        <button type="button" className="btn-primary w-full" onClick={onBack}>{t("signIn")}</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <h2 className="text-lg font-semibold">{t("resetSmsTitle")}</h2>
      <p className="muted">{t("resetSmsHelp")}</p>
      <div>
        <label className="label" htmlFor="rs-mobile">{t("suMobileLabel")}</label>
        <div className="flex items-center gap-2">
          <span className="text-muted">+977</span>
          <input id="rs-mobile" className="field" type="tel" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} required minLength={10} maxLength={14} readOnly={asked} />
        </div>
      </div>
      {asked && (
        <>
          <p className="text-sm text-recv">{t("resetSmsSent")}</p>
          <div>
            <label className="label" htmlFor="rs-code">{t("resetCodeLabel")}</label>
            <input id="rs-code" className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          </div>
          <div>
            <label className="label" htmlFor="rs-pw">{t("newPassword")}</label>
            <PasswordInput id="rs-pw" className="field" minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <p className="muted mt-1 text-xs">{t("passwordMin8")}</p>
          </div>
        </>
      )}
      {err && <p role="alert" className="text-sm text-owed">{err}</p>}
      <button className="btn-primary w-full" disabled={busy}>{asked ? t("savePassword") : t("suSendCode")}</button>
      <button type="button" className="min-h-touch w-full text-sm text-brand underline" onClick={onBack}>{t("backToSignIn")}</button>
    </form>
  );
}
