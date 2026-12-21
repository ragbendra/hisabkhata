import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { setLang } from "../lib/i18n";
import { LegalNote } from "./Legal";

/* Open sign-up (/signup), built to match the Stitch screens: mobile number, SMS code, about your shop,
 * create a password, shop ready. Nothing is created until the password step.
 * Sizes and colours are written as plain Tailwind classes, so no change to tailwind.config.js is needed. */

// Icons are drawn inline, so the screens look right even when a font cannot be downloaded.
const ICONS: Record<string, string> = {
  arrow_back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  arrow_forward: "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z",
  check_circle: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
  menu_book: "M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z",
  storefront: "M21.9 8.89l-1.05-4.37c-.22-.9-1-1.52-1.91-1.52H5.05c-.9 0-1.69.63-1.9 1.52L2.1 8.89c-.24 1.02-.02 2.06.62 2.88.08.11.19.19.28.29V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6.94c.09-.09.2-.18.28-.28.64-.82.87-1.87.62-2.89zM13 5h1.96l.54 4.52c.05.39-.07.78-.33 1.07-.22.26-.54.41-.95.41-.67 0-1.22-.59-1.22-1.31V5zM8.49 9.52L9.04 5H11v4.69c0 .72-.55 1.31-1.29 1.31-.34 0-.65-.15-.89-.41-.25-.29-.37-.68-.33-1.07zm-4.45-.16L5.05 5h1.97l-.58 4.86c-.08.65-.6 1.14-1.21 1.14-.49 0-.8-.29-.93-.47-.27-.32-.36-.75-.26-1.17zM5 19v-6.03c.08.01.15.03.23.03.87 0 1.66-.36 2.24-.95.6.6 1.4.95 2.31.95.87 0 1.65-.36 2.23-.93.59.57 1.39.93 2.29.93.84 0 1.64-.35 2.24-.95.58.59 1.37.95 2.24.95.08 0 .15-.02.23-.03V19H5z",
  eco: "M6.05 8.05c-2.73 2.73-2.73 7.15-.02 9.88 1.47-3.4 4.09-6.24 7.36-7.93-2.77 2.34-4.71 5.61-5.39 9.32 2.6 1.23 5.8.78 7.95-1.37C19.43 14.47 20 4 20 4S9.53 3.43 6.05 8.05z",
  category: "M12 2l-5.5 9h11L12 2zm5.5 11c-2.49 0-4.5 2.01-4.5 4.5s2.01 4.5 4.5 4.5 4.5-2.01 4.5-4.5-2.01-4.5-4.5-4.5zM3 21.5h8v-8H3v8z",
  nutrition: "M12 7.2C13.6 5.1 16 5 18 6c2.9 1.5 3.4 5.6 1.9 9.2-1.1 2.7-3.1 5.3-5.4 5.3-.9 0-1.5-.4-2.5-.4s-1.6.4-2.5.4c-2.3 0-4.3-2.6-5.4-5.3C3.6 11.6 4.1 7.5 7 6c2-1 4.4-.9 5 1.2zM12.7 5.5c-.3-1.8.4-3.2 1.8-4 .3 1.8-.4 3.2-1.8 4z",
};

function Icon({ name, className = "" }: { name: string; className?: string }) {
  return (
    <svg className={`shrink-0 text-[18px] ${className}`} width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// Type and colour tokens (plain classes, so tailwind.config.js stays as it is).
const HEADLINE = "font-serif font-medium";
const H1 = `${HEADLINE} text-[clamp(21px,6.3vw,26px)] leading-[1.25] tracking-[-0.2px] text-ink`;
const EYEBROW = "text-[11px] leading-4 font-semibold uppercase tracking-[0.12em] text-gold";
const SUB = "[@media(max-height:620px)]:hidden text-[clamp(13px,3.8vw,15px)] leading-[1.45] text-muted";
const LABEL = "text-[clamp(12px,3.5vw,14px)] leading-4 font-medium text-ink";
const HINT = "[@media(max-height:620px)]:hidden text-[clamp(11px,3.2vw,13px)] leading-4 text-muted";
const PILL = "inline-flex items-center justify-center h-[clamp(36px,5.6vh,42px)] rounded-full bg-surface border border-line text-[13px] font-semibold hover:bg-tint transition-colors";
const INPUT = "w-full h-[clamp(44px,6.8vh,52px)] px-3.5 rounded-xl bg-surface border border-line text-[clamp(14px,4.2vw,16px)] text-ink placeholder:text-muted focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-tint transition";
const PRIMARY = "w-full inline-flex items-center justify-center gap-2 h-[clamp(46px,6.8vh,52px)] px-6 rounded-full bg-brand text-onaccent text-[clamp(14px,4.2vw,16px)] font-semibold shadow-md hover:bg-brand-dark active:scale-[0.99] transition disabled:opacity-45 disabled:shadow-none";
const SHOW_BTN = "absolute right-1.5 h-9 px-3 rounded-full bg-tint text-brand text-[13px] font-semibold";

type Trade = "fruits" | "general" | "vegetables" | "other";
const TRADES: { id: Trade; icon: string; label: string }[] = [
  { id: "fruits", icon: "nutrition", label: "suTradeFruits" },
  { id: "general", icon: "storefront", label: "suTradeGeneral" },
  { id: "vegetables", icon: "eco", label: "suTradeVeg" },
  { id: "other", icon: "category", label: "suTradeOther" },
];

interface SignupStatus {
  open: boolean;
  trial_days: number;
}
interface Me {
  shop: { name: string };
  subscription: { access_until: string | null };
}

/*
 * The wizard is remembered in this tab for a short while (never the password), so a back press, a refresh or a phone call
 * in the middle does not send the person back to the start or ask for a new SMS code.
 * - a code that was sent is reusable for 9 minutes (the server keeps it 10),
 * - a code that was accepted is reusable for 28 minutes (the server keeps the sign-up ticket 30).
 */
const KEY = "hisab-signup";
const RESEND_S = 30; // matches the server: one code per number per 30 seconds
const CODE_MS = 9 * 60_000;
const TICKET_MS = 28 * 60_000;
interface Saved {
  step: number;
  mobile: string;
  full: string;
  sentAt: number;
  verified: { token: string; code: string } | null;
  verifiedAt: number;
  waitUntil: number;
  shop: string;
  owner: string;
  trade: Trade;
}
const fresh = (at: number, ms: number) => at > 0 && Date.now() - at < ms;
function loadSaved(): Partial<Saved> {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Saved;
    const ticket = !!o.verified && fresh(o.verifiedAt, TICKET_MS);
    const pending = !ticket && fresh(o.sentAt, CODE_MS) && !!o.full;
    if (!ticket && !pending) return { mobile: typeof o.mobile === "string" ? o.mobile : "" };
    return {
      ...o,
      verified: ticket ? o.verified : null,
      step: ticket ? Math.min(Math.max(o.step, 3), 4) : 2,
    };
  } catch {
    return {};
  }
}

export default function SignUpPage() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["signup-status"], queryFn: () => api<SignupStatus>("/public/signup/status"), retry: false, staleTime: 300_000 });
  const trialDays = status.data?.trial_days ?? 14;

  const [saved] = useState(loadSaved);
  const [step, setStep] = useState(saved.step ?? 1); // 1 number, 2 code, 3 shop, 4 password, 5 ready
  const [mobile, setMobile] = useState(saved.mobile ?? "");
  const [full, setFull] = useState(saved.full ?? ""); // +977XXXXXXXXXX, as the server read it
  const [digits, setDigits] = useState<string[]>(() => (saved.verified?.code?.length === 6 ? saved.verified.code.split("") : ["", "", "", "", "", ""]));
  const [verified, setVerified] = useState<{ token: string; code: string } | null>(saved.verified ?? null);
  const [sentAt, setSentAt] = useState(saved.sentAt ?? 0);
  const [verifiedAt, setVerifiedAt] = useState(saved.verifiedAt ?? 0);
  const [waitUntil, setWaitUntil] = useState(saved.waitUntil ?? 0);
  const [shop, setShop] = useState(saved.shop ?? "");
  const [owner, setOwner] = useState(saved.owner ?? "");
  const [trade, setTrade] = useState<Trade>(saved.trade ?? "fruits");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show1, setShow1] = useState(false);
  const [show2, setShow2] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(Math.max(0, Math.ceil(((saved.waitUntil ?? 0) - Date.now()) / 1000)));
  const [ready, setReady] = useState<{ shop: string; days: number } | null>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const code = digits.join("");

  useEffect(() => {
    try {
      if (step === 5) sessionStorage.removeItem(KEY);
      else sessionStorage.setItem(KEY, JSON.stringify({ step, mobile, full, sentAt, verified, verifiedAt, waitUntil, shop, owner, trade }));
    } catch {
      /* private mode: the wizard just forgets, as before */
    }
  }, [step, mobile, full, sentAt, verified, verifiedAt, waitUntil, shop, owner, trade]);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (x) {
      setErr(x instanceof Error && x.message !== "Network unreachable" ? x.message : t("offlineNoData", { defaultValue: "No connection. Please try again." }));
    } finally {
      setBusy(false);
    }
  }

  // force = the person asked for a new code ("Send again"); otherwise a code that is still valid for this number is reused
  const sendCode = (force = false) =>
    run(async () => {
      const same = full !== "" && full.slice(4) === mobile;
      if (!force && same && verified && fresh(verifiedAt, TICKET_MS)) {
        setStep(3); // this number was already confirmed a moment ago
        return;
      }
      if (!force && same && !verified && fresh(sentAt, CODE_MS)) {
        setStep(2); // the code sent a moment ago still works
        return;
      }
      const r = await api<{ mobile: string }>("/public/signup/start", { body: { mobile } });
      if (r.mobile !== full) setVerified(null);
      setFull(r.mobile);
      setDigits(["", "", "", "", "", ""]);
      setSentAt(Date.now());
      setWaitUntil(Date.now() + RESEND_S * 1000);
      setStep(2);
      setWait(RESEND_S);
    });

  const verify = () =>
    run(async () => {
      if (verified && verified.code === code) {
        setStep(3); // came back from the next step: the code was already accepted
        return;
      }
      const r = await api<{ token: string }>("/public/signup/verify", { body: { mobile: full, code } });
      setVerified({ token: r.token, code });
      setVerifiedAt(Date.now());
      setStep(3);
    });

  const create = () =>
    run(async () => {
      if (pw !== pw2) throw new Error(t("suPasswordMismatch"));
      const me = await api<Me>("/public/signup/complete", {
        body: { token: verified?.token, shop_name: shop, owner_name: owner, password: pw, trade },
      });
      // Do not refresh the session yet: that would swap this page for the app before the "ready" screen shows.
      const until = me.subscription.access_until ? new Date(me.subscription.access_until).getTime() : Date.now() + trialDays * 86400000;
      setReady({ shop: me.shop.name, days: Math.max(1, Math.round((until - Date.now()) / 86400000)) });
      setStep(5);
    });

  async function openKhata() {
    await qc.invalidateQueries();
    nav("/", { replace: true });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (step === 1) void sendCode();
    else if (step === 2) void verify();
    else if (step === 3) setStep(4);
    else if (step === 4) void create();
  }

  function setDigit(i: number, v: string) {
    const d = v.replace(/\D/g, "");
    const next = [...digits];
    if (d.length > 1) {
      // pasted or auto-filled code: spread it over the boxes
      d.slice(0, 6 - i)
        .split("")
        .forEach((c, k) => (next[i + k] = c));
      setDigits(next);
      boxes.current[Math.min(i + d.length, 5)]?.focus();
      return;
    }
    next[i] = d;
    setDigits(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
  }

  const masked = full ? `${full.slice(4, 6)}XXXXXX${full.slice(-2)}` : "";
  const goBack = () => {
    setErr(null);
    if (step === 1) nav("/");
    // the code was already accepted: there is nothing to enter again, so go back to the number (its "Send code" returns here at once)
    else if (step === 3 && verified && fresh(verifiedAt, TICKET_MS)) setStep(1);
    else setStep(step - 1);
  };

  if (status.data && !status.data.open) return <Navigate to="/" replace />;

  const ne = i18n.language === "ne";
  const canNext = step === 1 ? mobile.length === 10 : step === 2 ? code.length === 6 : step === 3 ? shop.trim().length >= 2 && owner.trim().length >= 2 : pw.length >= 8 && pw2.length > 0;

  const langToggle = (
    <button type="button" aria-label="Switch language between English and Nepali" className={`${PILL} px-3.5 text-brand`} onClick={() => setLang(ne ? "en" : "ne")}>
      EN | ने
    </button>
  );
  // one screen, no scrolling: fixed + inset-0 always equals the visible area, so the browser's address bar and bounce cannot move it
  const frame = (children: ReactNode) => (
    <div className="fixed inset-0 overflow-hidden bg-bg text-ink antialiased">
      <div className="mx-auto flex h-full max-w-[420px] flex-col">{children}</div>
    </div>
  );
  const heading = (title: string, sub?: string) => (
    <div className="flex flex-col gap-1.5">
      <p className={EYEBROW}>{t("suStep", { n: step })}</p>
      <h1 className={`${H1} text-balance`}>{title}</h1>
      {sub && <p className={`${SUB} text-pretty`}>{sub}</p>}
    </div>
  );

  if (step === 5 && ready) {
    return frame(
      <>
        <header className="flex h-[clamp(52px,7.6vh,60px)] shrink-0 items-center justify-end px-5">{langToggle}</header>
        <main className="flex flex-1 flex-col justify-between gap-6 px-5 pb-6">
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
            <div className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-tint text-recv ring-[10px] ring-tint">
              <Icon name="check_circle" className="!text-[40px]" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h1 className={`${H1} text-balance`}>{t("suReadyTitle")}</h1>
              <p className={`${SUB} text-pretty`}>{t("suReadySub", { shop: ready.shop, days: ready.days })}</p>
            </div>
          </div>
          <button type="button" className={PRIMARY} onClick={() => void openKhata()}>
            <Icon name="menu_book" />
            <span>{t("suOpenKhata")}</span>
          </button>
        </main>
      </>,
    );
  }

  return frame(
    <form onSubmit={submit} className="flex h-full flex-col" noValidate>
      <header className="flex h-[clamp(52px,7.6vh,60px)] shrink-0 items-center justify-between gap-2 border-b border-line px-4">
        <button type="button" aria-label={t("suBack")} className={`${PILL} gap-1 pl-2.5 pr-3.5 text-ink`} onClick={goBack}>
          <Icon name="arrow_back" />
          <span>{t("suBack")}</span>
        </button>
        <div className="flex items-center gap-1.5" role="progressbar" aria-valuenow={step} aria-valuemin={1} aria-valuemax={4} aria-label={t("suStep", { n: step })}>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={`h-1 w-[clamp(18px,6vw,28px)] rounded-full transition-colors ${n <= step ? "bg-brand" : "bg-line"}`} />
          ))}
        </div>
        {langToggle}
      </header>

      <main className="flex min-h-0 flex-1 flex-col justify-between gap-4 overflow-y-auto px-[clamp(16px,5.5vw,24px)] pb-[clamp(14px,2.6vh,24px)] pt-[clamp(14px,3.4vh,28px)]">
        <div className="flex flex-col gap-[clamp(16px,3.2vh,26px)]">
          {step === 1 && (
            <>
              {heading(t("suMobileTitle"), t("suMobileHelp"))}
              <label className="flex w-full flex-col gap-1.5">
                <span className={LABEL}>{t("suMobileLabel")}</span>
                <div className="flex items-stretch gap-2">
                  <span className="inline-flex h-[clamp(44px,6.8vh,52px)] shrink-0 items-center rounded-xl border border-line bg-tint px-3.5 text-[15px] font-semibold tabular-nums text-ink">+977</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
                    placeholder="98XXXXXXXX"
                    className={`${INPUT} text-[clamp(16px,5vw,19px)] font-medium tabular-nums tracking-[0.08em]`}
                  />
                </div>
                <span className={HINT}>{t("suNoEmail")}</span>
              </label>
            </>
          )}

          {step === 2 && (
            <>
              {heading(t("suCodeTitle", { mobile: masked }))}
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-6 gap-2" role="group" aria-label={t("suCodeGroup")}>
                  {digits.map((d, i) => (
                    <input
                      key={i}
                      ref={(el) => (boxes.current[i] = el)}
                      type="text"
                      inputMode="numeric"
                      autoComplete={i === 0 ? "one-time-code" : "off"}
                      maxLength={i === 0 ? 6 : 1}
                      value={d}
                      aria-label={t("suDigit", { n: i + 1 })}
                      onChange={(e) => setDigit(i, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
                      }}
                      className={`h-[clamp(46px,7.6vh,56px)] w-full min-w-0 rounded-xl border bg-surface text-center ${HEADLINE} text-[20px] tabular-nums text-ink transition focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-tint ${d ? "border-brand" : "border-line"}`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  <button type="button" className="text-[13px] font-semibold text-brand underline underline-offset-2" onClick={() => setStep(1)}>
                    {t("suWrongNumber")}
                  </button>
                  {wait > 0 ? (
                    <span className="text-[13px] tabular-nums text-muted">{t("suResendIn", { s: wait })}</span>
                  ) : (
                    <button type="button" disabled={busy} className="text-[13px] font-semibold text-brand underline underline-offset-2" onClick={() => void sendCode(true)}>
                      {t("suResend")}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              {heading(t("suShopTitle"), t("suShopHelp"))}
              <div className="flex flex-col gap-4">
                <label className="flex w-full flex-col gap-1.5">
                  <span className={LABEL}>{t("suShopName")}</span>
                  <input type="text" value={shop} maxLength={200} onChange={(e) => setShop(e.target.value)} placeholder={t("suShopPh")} className={INPUT} />
                </label>
                <label className="flex w-full flex-col gap-1.5">
                  <span className={LABEL}>{t("suOwnerName")}</span>
                  <input type="text" value={owner} maxLength={120} autoComplete="name" onChange={(e) => setOwner(e.target.value)} placeholder={t("suOwnerPh")} className={INPUT} />
                </label>
                <fieldset className="flex flex-col gap-1.5">
                  <legend className={`${LABEL} mb-1.5`}>{t("suTradeLabel")}</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {TRADES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={trade === c.id}
                        onClick={() => setTrade(c.id)}
                        className={`flex h-[clamp(44px,6.6vh,50px)] items-center gap-2 rounded-xl border px-3 text-left transition ${
                          trade === c.id ? "border-brand bg-tint ring-1 ring-brand" : "border-line bg-surface hover:bg-tint"
                        }`}
                      >
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${trade === c.id ? "bg-surface" : "bg-tint"}`}>
                          <Icon name={c.icon} className="!text-[16px] text-brand" />
                        </span>
                        <span className="text-[13px] font-semibold leading-4 text-ink">{t(c.label)}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              {heading(t("suPasswordTitle"), t("suPasswordHelp"))}
              <div className="flex flex-col gap-4">
                <div className="flex w-full flex-col gap-1.5">
                  <label htmlFor="su-pw-1" className={LABEL}>{t("suPasswordLabel")}</label>
                  <div className="relative flex items-center">
                    <input id="su-pw-1" type={show1 ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t("suPasswordPh")} className={`${INPUT} pr-20`} />
                    <button type="button" className={SHOW_BTN} onClick={() => setShow1(!show1)}>{show1 ? t("hide") : t("show")}</button>
                  </div>
                  {pw.length >= 8 && (
                    <span className="flex items-center gap-1 text-[12px] font-medium leading-4 text-recv">
                      <Icon name="check_circle" className="!text-[14px]" />
                      <span>{t("suStrength")}</span>
                    </span>
                  )}
                </div>
                <div className="flex w-full flex-col gap-1.5">
                  <label htmlFor="su-pw-2" className={LABEL}>{t("suPasswordAgain")}</label>
                  <div className="relative flex items-center">
                    <input id="su-pw-2" type={show2 ? "text" : "password"} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder={t("suPasswordAgainPh")} className={`${INPUT} pr-20`} />
                    <button type="button" className={SHOW_BTN} onClick={() => setShow2(!show2)}>{show2 ? t("hide") : t("show")}</button>
                  </div>
                </div>
                <p className="[@media(max-height:620px)]:hidden rounded-xl border border-line bg-tint px-4 py-3 text-center text-[13px] leading-5 text-ink">{t("suTrialNote", { days: trialDays })}</p>
              </div>
            </>
          )}

          {err && (
            <p role="alert" className="text-[13px] font-medium leading-5 text-owed">
              {err}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1 pt-1">
          <button className={PRIMARY} disabled={busy || !canNext}>
            <span>{step === 1 ? t("suSendCode") : t("suNext")}</span>
            <Icon name="arrow_forward" />
          </button>
          {step === 1 && <LegalNote className="pb-1 pt-1" />}
          {step === 1 && (
            <button type="button" className="inline-flex h-11 items-center justify-center gap-1.5 text-[13px] text-muted" onClick={() => nav("/")}>
              <span>{t("suHaveKhata")}</span>
              <span className="rounded-full bg-tint px-3 py-1 font-semibold text-brand ring-1 ring-brand">{t("suLogIn")}</span>
            </button>
          )}
        </div>
      </main>
    </form>,
  );
}
