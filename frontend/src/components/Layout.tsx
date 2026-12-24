import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMe, useOnline } from "../lib/queries";
import { setLang } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import CustomerSidebar from "./CustomerSidebar";
import InstallHint from "./InstallHint";
import SubscriptionBanner from "./SubscriptionBanner";
import UpdateBanner from "./UpdateBanner";
import { IconBack, IconBook, IconMoon, IconPlus, IconReceipt, IconSliders, IconSun, IconUsers } from "./icons";

export function LangToggle() {
  const { i18n } = useTranslation();
  const ne = i18n.language === "ne";
  const on = "bg-brand text-onaccent";
  return (
    <div className="shrink-0 flex h-10 gap-0.5 rounded-full p-[3px] ring-1 ring-line" role="group" aria-label="Language">
      <button
        className={`min-w-[40px] rounded-full text-[13px] font-semibold ${!ne ? on : "text-muted"}`}
        aria-pressed={!ne}
        onClick={() => setLang("en")}
      >
        EN
      </button>
      <button
        className={`min-w-[40px] rounded-full text-[13px] font-semibold ${ne ? on : "text-muted"}`}
        aria-pressed={ne}
        onClick={() => setLang("ne")}
      >
        ने
      </button>
    </div>
  );
}

/** Day / night. Day is the default; the choice is remembered on this phone. */
export function ThemeToggle() {
  const { t } = useTranslation();
  const [theme, setTheme] = useTheme();
  const night = theme === "dark";
  return (
    <button
      className="shrink-0 flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-line"
      aria-label={night ? t("themeToDay") : t("themeToNight")}
      onClick={() => setTheme(night ? "light" : "dark")}
    >
      {night ? <IconSun size={20} /> : <IconMoon size={20} />}
    </button>
  );
}

export default function Layout() {
  const { t } = useTranslation();
  const me = useMe().data!;
  const online = useOnline();
  const loc = useLocation();
  const onEntry = loc.pathname === "/entry";
  const onCustomer = loc.pathname.startsWith("/customer/");
  const onSettings = loc.pathname === "/settings";

  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] transition-colors ${
      isActive ? "bg-tint font-semibold text-brand" : "font-medium text-muted hover:bg-bg"
    }`;

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col lg:max-w-6xl">
      {onSettings ? (
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-bg px-5 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="inline-flex min-h-touch shrink-0 items-center gap-1 rounded-full bg-surface pl-3 pr-4 text-sm font-semibold ring-1 ring-line hover:bg-tint">
              <IconBack size={20} />
              {t("back")}
            </Link>
            <h1 className="truncate font-serif text-xl font-semibold">{t("settings")}</h1>
          </div>
          <LangToggle />
        </header>
      ) : (
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-bg px-5 pb-2 pt-[calc(1rem+env(safe-area-inset-top))]">
          <Link to="/" className="min-h-touch min-w-0 flex-1 py-1">
            <span className="block break-words font-serif text-lg font-semibold leading-tight tracking-tight">
              {t("appName")}: {t("tagline")}
            </span>
            <span className="block break-words text-xs font-medium leading-tight text-muted">{me.shop.name}</span>
          </Link>
          <LangToggle />
          <ThemeToggle />
          {me.role === "owner" && (
            <Link to="/settings" className="shrink-0 flex h-11 w-11 items-center justify-center rounded-full" aria-label={t("settings")}>
              <IconSliders size={22} />
            </Link>
          )}
        </header>
      )}

      {!online && (
        <div role="status" className="mx-5 mt-1 rounded-xl bg-warntint px-3 py-2 text-center text-sm text-warn">
          {t("offlineBanner")}
        </div>
      )}

      <UpdateBanner />

      <main className="pb-nav flex-1 px-5 pt-2 lg:flex lg:gap-6">
        {onCustomer && <CustomerSidebar />}
        <div className={`min-w-0 flex-1 lg:max-w-3xl ${onCustomer ? "" : "lg:mx-auto"}`}>
          <SubscriptionBanner />
          <Outlet />
        </div>
      </main>

      {/* floating navigation (the entry form has its own sticky save bar instead) */}
      {!onEntry && (
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-xl grid-cols-4 gap-1 px-2 py-1">
          <NavLink to="/" end className={({ isActive }) => tab({ isActive: isActive || loc.pathname.startsWith("/suppliers") })}>
            <IconBook />
            {t("navKhata")}
          </NavLink>
          <NavLink to="/customers" className={tab}>
            <IconUsers />
            {t("navCustomers")}
          </NavLink>
          <NavLink to="/entry" className={tab}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-onaccent">
              <IconPlus size={18} />
            </span>
            <span className="font-semibold text-brand">{t("navEntry")}</span>
          </NavLink>
          <NavLink to="/sales" className={tab}>
            <IconReceipt />
            {t("navSales")}
          </NavLink>
        </div>
      </nav>
      )}

      <InstallHint />
    </div>
  );
}
