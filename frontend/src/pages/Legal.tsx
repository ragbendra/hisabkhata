import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { legal } from "../lib/legal";
import { LangToggle } from "../components/Layout";
import { IconBack } from "../components/icons";
import SupportLinks from "../components/SupportLinks";

/** Public: reachable from sign-up and sign-in, so it sits outside the signed-in layout. */
export default function LegalPage({ kind }: { kind: "terms" | "privacy" }) {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const doc = legal[i18n.language === "ne" ? "ne" : "en"][kind];
  const other = kind === "terms" ? "privacy" : "terms";
  return (
    <div className="fixed inset-0 overflow-y-auto bg-bg">
      <div className="mx-auto max-w-xl px-4 pb-10 pt-3">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" className="inline-flex min-h-touch items-center gap-1 font-semibold text-brand" onClick={() => (window.history.length > 1 ? nav(-1) : nav("/"))}>
            <IconBack /> {t("back")}
          </button>
          <LangToggle />
        </div>
        <h1 className="font-serif text-2xl font-semibold">{doc.title}</h1>
        <p className="muted mb-4 text-xs">{t("legalUpdated", { date: doc.updated })}</p>
        <div className="space-y-4">
          {doc.blocks.map((b) => (
            <section key={b.h}>
              <h2 className="mb-1 font-semibold">{b.h}</h2>
              {b.p.map((x, i) => <p key={i} className="mb-1.5 text-[15px] leading-relaxed text-pretty">{x}</p>)}
            </section>
          ))}
        </div>
        <div className="mt-6 space-y-3">
          <SupportLinks />
          <Link to={`/${other}`} replace className="block text-sm font-semibold text-brand underline">
            {t(other === "terms" ? "legalTerms" : "legalPrivacy")}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** "By continuing you accept our Terms and Privacy policy" for sign-in and sign-up. */
export function LegalNote({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const a = "font-semibold text-brand underline";
  return (
    <p className={`text-center text-xs text-muted ${className}`}>
      {t("legalPre")} <Link to="/terms" className={a}>{t("legalTerms")}</Link> {t("legalAnd")} <Link to="/privacy" className={a}>{t("legalPrivacy")}</Link>
    </p>
  );
}
