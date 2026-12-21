import { useTranslation } from "react-i18next";
import { useSupport, waLink } from "../lib/support";

/** WhatsApp, call and email for the platform's support. `compact` is one wrapped line of links. */
export default function SupportLinks({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const s = useSupport();
  const item = compact
    ? "font-semibold text-brand underline"
    : "btn-secondary min-h-touch flex-1 justify-center whitespace-nowrap px-3 text-sm";
  return (
    <div className={compact ? "flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" : "flex flex-wrap gap-2"}>
      <a className={item} href={waLink(s.whatsapp)} target="_blank" rel="noopener noreferrer">{t("supportWhatsApp")}</a>
      <a className={item} href={`tel:${s.whatsapp}`}>{t("supportCall")}</a>
      <a className={item} href={`mailto:${s.email}`}>{t("supportEmail")}</a>
    </div>
  );
}

export function SupportBlock() {
  const { t } = useTranslation();
  const s = useSupport();
  return (
    <section className="card space-y-2">
      <h2 className="font-semibold">{t("supportTitle")}</h2>
      <p className="muted text-sm">{t("supportHelp")}</p>
      <SupportLinks />
      <p className="muted text-xs tabular-nums">{s.whatsapp} · {s.email}</p>
    </section>
  );
}
