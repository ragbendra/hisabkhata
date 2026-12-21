import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type SVGProps } from "react";

/*
 * Admin chrome: a floating pill dock with a sliding highlight (top on laptop, bottom on phones),
 * a Ctrl/Cmd+K quick-jump box, and the page header. The admin pages are English only.
 */

type P = SVGProps<SVGSVGElement>;
function Svg({ children, ...rest }: P) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}
export const AIcon = {
  dashboard: (p: P) => <Svg {...p}><rect x="3.5" y="3.5" width="7" height="8" rx="2" /><rect x="13.5" y="3.5" width="7" height="5" rx="2" /><rect x="13.5" y="11.5" width="7" height="9" rx="2" /><rect x="3.5" y="14.5" width="7" height="6" rx="2" /></Svg>,
  shops: (p: P) => <Svg {...p}><path d="M4 9.5 5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12.5V20h13v-7.5" /><path d="M10 20v-4.5h4V20" /></Svg>,
  users: (p: P) => <Svg {...p}><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><path d="M16 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.7.5 2.8 2.1 3.2 4.7" /></Svg>,
  security: (p: P) => <Svg {...p}><path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.4 7 9 4.1-1.6 7-4.8 7-9V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></Svg>,
  requests: (p: P) => <Svg {...p}><path d="M4 13.5 6.5 5h11L20 13.5" /><path d="M4 13.5V19h16v-5.5h-5a3 3 0 0 1-6 0z" /></Svg>,
  feedback: (p: P) => <Svg {...p}><path d="M4.5 5h15v11h-8l-4.5 3.5V16h-2.5z" /><path d="M8.5 9.5h7M8.5 12.5h4" /></Svg>,
  invites: (p: P) => <Svg {...p}><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7.5 7.5 5.5 7.5-5.5" /></Svg>,
  settings: (p: P) => <Svg {...p}><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></Svg>,
  payments: (p: P) => <Svg {...p}><rect x="3.5" y="6" width="17" height="12.5" rx="2.5" /><path d="M3.5 10h17" /><path d="M7 14.5h3" /></Svg>,
  logs: (p: P) => <Svg {...p}><path d="M6 4.5h12v15H6z" /><path d="M9 9h6M9 12h6M9 15h3.5" /></Svg>,
  more: (p: P) => <Svg {...p}><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></Svg>,
  search: (p: P) => <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></Svg>,
  logout: (p: P) => <Svg {...p}><path d="M9 4.5H6.5A2 2 0 0 0 4.5 6.5v11a2 2 0 0 0 2 2H9" /><path d="M14 8l4 4-4 4M18 12H9" /></Svg>,
};

export interface NavItem {
  id: string;
  label: string;
  sub: string;
  icon: (p: P) => ReactNode;
  badge?: number;
}

/** Sliding highlight: one pine pill that glides to whichever item is active. */
function Dock({ items, active, onPick, mobile }: { items: NavItem[]; active: string; onPick: (id: string) => void; mobile?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; w: number } | null>(null);
  const measure = () => {
    const el = box.current?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (el && box.current) setPos({ x: el.offsetLeft, w: el.offsetWidth });
    else setPos(null);
  };
  useLayoutEffect(measure, [active, items.length, mobile]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  });
  return (
    <div
      ref={box}
      role="tablist"
      aria-label="Admin sections"
      className="relative flex items-center gap-1 rounded-full bg-surface/90 p-1.5 shadow-float ring-1 ring-line backdrop-blur"
    >
      {pos && <span aria-hidden className="absolute inset-y-1.5 rounded-full bg-brand transition-[left,width] duration-300 ease-out" style={{ left: pos.x, width: pos.w }} />}
      {items.map((it) => {
        const on = it.id === active;
        return (
          <button
            key={it.id}
            data-id={it.id}
            role="tab"
            aria-selected={on}
            aria-label={it.label}
            onClick={() => onPick(it.id)}
            className={`relative z-10 flex min-h-[44px] items-center justify-center gap-2 rounded-full transition-colors duration-200 ${
              mobile ? "flex-1 flex-col gap-0 px-1 py-1 text-[10.5px] font-semibold" : "px-3.5 text-sm font-semibold xl:px-4"
            } ${on ? "text-onaccent" : "text-muted hover:text-ink"}`}
          >
            <span className="relative">
              {it.icon({})}
              {!!it.badge && (
                <span className="absolute -right-2 -top-1.5 min-w-[17px] rounded-full bg-gold px-1 text-center text-[10px] font-bold leading-[17px] text-white">{it.badge}</span>
              )}
            </span>
            {mobile ? <span>{it.label}</span> : <span className={on ? "" : "hidden xl:inline"}>{it.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function AdminDock({
  items,
  active,
  onPick,
  right,
  brand,
}: {
  items: NavItem[];
  active: string;
  onPick: (id: string) => void;
  right: ReactNode;
  brand: ReactNode;
}) {
  const main = items.slice(0, 4);
  const rest = items.slice(4);
  const [more, setMore] = useState(false);
  const mobileItems: NavItem[] = [
    ...main,
    { id: "__more", label: "More", sub: "", icon: AIcon.more, badge: rest.reduce((n, i) => n + (i.badge ?? 0), 0) || undefined },
  ];
  const moreActive = rest.some((i) => i.id === active);
  return (
    <>
      {/* laptop and tablet: brand and actions on one line, the dock floating under them */}
      <div className="sticky top-0 z-30 hidden bg-gradient-to-b from-bg via-bg/95 to-transparent pb-4 pt-3 md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6">
          {brand}
          <div className="flex items-center gap-2">{right}</div>
        </div>
        <div className="mt-3 flex justify-center px-6">
          <Dock items={items} active={active} onPick={onPick} />
        </div>
      </div>

      {/* phone: slim top bar and a floating dock at the bottom */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-bg/95 px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur md:hidden">
        {brand}
        <div className="flex items-center gap-2">{right}</div>
      </div>
      <div className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 md:hidden">
        <Dock
          mobile
          items={mobileItems}
          active={moreActive || more ? "__more" : active}
          onPick={(id) => (id === "__more" ? setMore((v) => !v) : (setMore(false), onPick(id)))}
        />
      </div>
      {more && (
        <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] rounded-3xl bg-surface p-2 shadow-float ring-1 ring-line" onClick={(e) => e.stopPropagation()}>
            {rest.map((it) => (
              <button
                key={it.id}
                className={`flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-4 text-left ${it.id === active ? "bg-tint font-semibold text-brand" : ""}`}
                onClick={() => {
                  setMore(false);
                  onPick(it.id);
                }}
              >
                {it.icon({})}
                <span className="flex-1">{it.label}</span>
                {!!it.badge && <span className="rounded-full bg-gold px-2 text-xs font-bold text-white">{it.badge}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Ctrl/Cmd+K: jump to any section by typing. */
export function QuickJump({ items, extra, onPick, onClose }: { items: NavItem[]; extra: { id: string; label: string; run: () => void }[]; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const list = useMemo(() => {
    const all = [
      ...items.map((it) => ({ id: it.id, label: it.label, sub: it.sub, icon: it.icon, run: () => onPick(it.id) })),
      ...extra.map((e) => ({ id: e.id, label: e.label, sub: "", icon: AIcon.logout, run: e.run })),
    ];
    const n = q.trim().toLowerCase();
    return n ? all.filter((x) => `${x.label} ${x.sub}`.toLowerCase().includes(n)) : all;
  }, [q, items, extra, onPick]);
  const go = (k: number) => {
    const x = list[k];
    if (x) {
      onClose();
      x.run();
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Jump to" onClick={onClose}>
      <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-surface shadow-float ring-1 ring-line" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <AIcon.search className="text-muted" />
          <input
            autoFocus
            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            placeholder="Jump to…  (shops, security, invites)"
            value={q}
            onChange={(e) => (setQ(e.target.value), setI(0))}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") (e.preventDefault(), setI((v) => Math.min(v + 1, list.length - 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setI((v) => Math.max(v - 1, 0)));
              else if (e.key === "Enter") go(i);
            }}
          />
          <kbd className="rounded-md bg-tint px-1.5 py-0.5 text-[11px] font-semibold text-muted">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {list.map((x, k) => (
            <li key={x.id}>
              <button className={`flex min-h-[48px] w-full items-center gap-3 rounded-2xl px-3 text-left ${k === i ? "bg-tint text-brand" : ""}`} onMouseEnter={() => setI(k)} onClick={() => go(k)}>
                {x.icon({})}
                <span className="font-semibold">{x.label}</span>
                {x.sub && <span className="truncate text-sm text-muted">{x.sub}</span>}
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-4 text-center text-sm text-muted">Nothing matches.</li>}
        </ul>
      </div>
    </div>
  );
}

/** Big serif title with a gold ledger rule, like the top of a khata page. */
export function PageHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">{title}</h1>
        <span aria-hidden className="mt-1.5 block h-[3px] w-12 rounded-full bg-gold" />
        {sub && <p className="mt-2 text-sm text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
