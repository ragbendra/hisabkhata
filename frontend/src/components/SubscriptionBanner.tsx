import SupportLinks from "./SupportLinks";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMe } from "../lib/queries";

/*
 * The trial / plan notice shown at the top of every page (Layout renders it once).
 *   trial, more than 3 days left : slim ivory strip with an underlined Activate link
 *   trial, 3 days or fewer       : amber strip with an Activate button
 *   paid, ending within 7 days   : amber strip with Renew
 *   ended                        : a card on the home page, a slim red strip elsewhere
 * Only the owner can pay, so a helper sees the same text with "ask the owner" and no button.
 */
interface Sub {
  state: "active" | "trial" | "expired" | "suspended";
  read_only: boolean;
  days_left: number | null;
}

export default function SubscriptionBanner() {
  const { t } = useTranslation();
  const me = useMe();
  const { pathname } = useLocation();
  const sub = (me.data as unknown as { subscription?: Sub } | undefined)?.subscription;
  if (!sub || pathname === "/plan") return null;
  const owner = me.data?.role === "owner";
  const left = sub.days_left ?? 99;
  const go = (label: string, pill: boolean) =>
    owner ? (
      <Link
        to="/plan"
        className={
          pill
            ? "inline-flex min-h-touch shrink-0 items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-onaccent"
            : "inline-flex min-h-touch shrink-0 items-center px-2 text-sm font-semibold text-brand underline"
        }
      >
        {label}
      </Link>
    ) : null;

  if (sub.state === "expired") {
    if (pathname === "/") {
      return (
        <section role="region" aria-label={t("subEndedTitle")} className="mb-3 space-y-3 rounded-card border-l-4 border-l-gold bg-surface p-4 ring-1 ring-line">
          <p className="text-[15px]">{owner ? t("subEndedMsg") : `${t("subEndedMsg")} ${t("subAskOwner")}`}</p>
          {owner && (
            <div className="space-y-2">
              <Link to="/plan" className="btn-primary w-full">{t("activateHisab")}</Link>
              <Link to="/settings" className="btn-secondary w-full">{t("downloadRecords")}</Link>
            </div>
          )}
          <SupportLinks compact />
        </section>
      );
    }
    return (
      <p role="alert" className="mb-3 flex items-center justify-between gap-2 rounded-card bg-owedtint px-4 py-1 text-sm text-owed">
        <span className="py-2">{t("subEndedShort")}</span>
        {go(t("activate"), false)}
      </p>
    );
  }

  if (sub.state === "trial") {
    if (left <= 3) {
      return (
        <p role="status" className="mb-3 flex items-center justify-between gap-3 rounded-card bg-warntint px-4 py-2 text-sm text-warn ring-1 ring-line">
          <span>{left <= 0 ? t("subTrialToday") : t("subTrialLast", { n: left })}</span>
          {go(t("activate"), true)}
        </p>
      );
    }
    return (
      <p role="status" className="mb-3 flex items-center justify-between gap-3 rounded-card bg-tint px-4 py-0.5 text-sm ring-1 ring-line">
        <span className="py-2">{t("subTrialDays", { n: left })}</span>
        {go(t("activate"), false)}
      </p>
    );
  }

  if (sub.state === "active" && sub.days_left != null && left <= 7) {
    return (
      <p role="status" className="mb-3 flex items-center justify-between gap-3 rounded-card bg-warntint px-4 py-2 text-sm text-warn ring-1 ring-line">
        <span>{left <= 0 ? t("subPlanToday") : t("subPlanEnding", { n: left })}</span>
        {go(t("renew"), true)}
      </p>
    );
  }
  return null;
}
