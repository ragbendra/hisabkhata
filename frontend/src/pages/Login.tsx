import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import DevicePicker from "../components/DevicePicker";
import { LangToggle } from "../components/Layout";
import PasswordInput from "../components/PasswordInput";
import SmsResetForm from "../components/SmsResetForm";
import { api, ApiError } from "../lib/api";
import { queryClient } from "../lib/queryClient";
import { flushOutbox } from "../lib/sync";
import { RequestAccessLink } from "./RequestAccess";
import { LegalNote } from "./Legal";

function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 overflow-y-auto overscroll-none bg-bg">
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-4 py-3">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-brand">{t("appName")}</h1>
          <p className="text-sm text-muted">{t("tagline")}</p>
        </div>
        <div>
          <LangToggle />
        </div>
      </div>
      <div className="card">{children}</div>
    </div>
    </div>
  );
}

export default function LoginPage({ offlineNotice }: { offlineNotice?: string }) {
  const { t } = useTranslation();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [pick, setPick] = useState(false); // this login is already on 3 devices
  const [smsReset, setSmsReset] = useState(false);
  const signup = useQuery({ queryKey: ["signup-status"], queryFn: () => api<{ open: boolean }>("/public/signup/status"), retry: false, staleTime: 300_000 });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (forgot) {
        const id = login.trim();
        if (id.includes("@")) {
          await api("/auth/reset", { body: { email: id } });
          setSent(true);
        } else if (/^[+\d\s()-]{10,18}$/.test(id)) {
          setSmsReset(true); // a mobile number: the code is asked for on the next screen
        } else {
          setError(t("resetNeedsContact"));
        }
      } else {
        await api("/auth/login", { body: { login, password } });
        await queryClient.invalidateQueries();
        void flushOutbox();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setPick(true);
        return;
      }
      setError(err instanceof Error && err.message !== "Network unreachable" ? err.message : t("offlineNoData"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      {offlineNotice && <p className="mb-3 rounded bg-warntint p-2 text-sm text-warn">{offlineNotice}</p>}
      {pick ? (
        <DevicePicker
          login={login}
          password={password}
          onCancel={() => setPick(false)}
          onDone={async () => {
            await queryClient.invalidateQueries();
            void flushOutbox();
          }}
        />
      ) : smsReset ? (
        <SmsResetForm initialMobile={login} onBack={() => { setSmsReset(false); setForgot(false); }} />
      ) : (
      <form onSubmit={submit} className="space-y-3">
        <h2 className="text-lg font-semibold">{forgot ? t("resetTitle") : t("signIn")}</h2>
        <div>
          <label className="label" htmlFor="login">
            {forgot ? t("resetIdLabel") : t("loginId")}
          </label>
          <input id="login" className="field" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required />
          {!forgot && <p className="muted mt-1 text-xs">{t("loginIdHelp")}</p>}
        </div>
        {!forgot && (
          <div>
            <label className="label" htmlFor="password">
              {t("password")}
            </label>
            <PasswordInput id="password" className="field" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-owed">
            {error}
          </p>
        )}
        {sent && <p className="text-sm text-recv">{t("resetSent")}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {forgot ? t("resetContinue") : t("signIn")}
        </button>
        <button type="button" className="min-h-touch w-full text-sm text-brand underline" onClick={() => { setForgot(!forgot); setSent(false); setError(null); }}>
          {forgot ? t("backToSignIn") : t("forgotPassword")}
        </button>
        {forgot && <p className="muted text-xs">{t("resetHelperNote")}</p>}
        {!forgot &&
          (signup.data?.open ? (
            <Link to="/signup" className="btn mt-1 w-full bg-tint font-semibold text-brand ring-1 ring-brand hover:bg-paper2">
              {t("suLink")}
            </Link>
          ) : (
            <RequestAccessLink />
          ))}
        <LegalNote className="pt-1" />
      </form>
      )}
    </Shell>
  );
}

export function ResetPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/auth/reset/confirm", { body: { token: params.get("token") ?? "", password } });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Shell>
      {done ? (
        <div className="space-y-3">
          <p>{t("passwordChanged")}</p>
          <a className="btn-primary w-full" href="/">
            {t("signIn")}
          </a>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <h2 className="text-lg font-semibold">{t("newPassword")}</h2>
          <PasswordInput className="field" minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required aria-label={t("newPassword")} />
          <p className="muted">{t("passwordMin8")}</p>
          {error && (
            <p role="alert" className="text-sm text-owed">
              {error}
            </p>
          )}
          <button className="btn-primary w-full">{t("savePassword")}</button>
        </form>
      )}
    </Shell>
  );
}
