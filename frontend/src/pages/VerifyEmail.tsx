import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LangToggle } from "../components/Layout";
import { Spinner } from "../components/ui";
import { api } from "../lib/api";

/* Opened from the link in the confirmation email. The link itself is the proof, so no sign-in is needed. */
export default function VerifyEmailPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [state, setState] = useState<"working" | "ok" | "bad">("working");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true;
    const token = params.get("token") ?? "";
    if (!token) {
      setState("bad");
      setMsg(t("veBad"));
      return;
    }
    api("/account/email/verify", { body: { token } })
      .then(() => live && setState("ok"))
      .catch((x) => {
        if (!live) return;
        setState("bad");
        setMsg(x instanceof Error && x.message !== "Network unreachable" ? x.message : t("veOffline"));
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 overflow-y-auto overscroll-none bg-bg">
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-4 py-3">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="font-serif text-3xl font-semibold text-brand">{t("appName")}</h1>
        <LangToggle />
      </div>
      <div className="card space-y-3">
        {state === "working" && <Spinner />}
        {state === "ok" && (
          <>
            <p role="status" className="text-recv">{t("veOk")}</p>
            <Link to="/" className="btn-primary w-full">{t("veContinue")}</Link>
          </>
        )}
        {state === "bad" && (
          <>
            <p role="alert" className="text-owed">{msg}</p>
            <Link to="/" className="btn-secondary w-full">{t("backToSignIn")}</Link>
          </>
        )}
      </div>
    </div>
    </div>
  );
}
