import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import BsDatePicker from "../components/BsDatePicker";
import { CratesField, parseCrates } from "../components/CratesFields";
import { IconBack, IconClose, IconPlus } from "../components/icons";
import { ErrorBox, Modal, Spinner } from "../components/ui";
import { decimals, lineAmount, normDigits, parseNum, todayNpl, toDec } from "../lib/calc";
import { uuid } from "../lib/draft";
import { useFmt } from "../lib/format";
import { useFruitNames } from "../lib/queries";
import { compressImage, deleteBill, photoSrc, saveBill, useBills, type Bill, type Photo } from "../lib/supplierBills";
import { PAY_MODES } from "../lib/types";

const MAX_PAGES = 5;

export default function SupplierBillPage() {
  const { billId } = useParams();
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const data = useBills();
  const [newId] = useState(uuid);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [step, setStep] = useState<"capture" | "form" | "saved">("capture");
  const nav = useNavigate();

  if (billId) {
    if (data.loading) return <Spinner />;
    const bill = data.bills.find((b) => b.id === billId);
    if (!bill) return <ErrorBox error={data.error ?? "404"} />;
    return <BillForm key={bill.id} bill={bill} id={bill.id} photos={[]} data={data} />;
  }
  if (step === "form") return <BillForm id={newId} photos={photos} data={data} />;

  const supplierId = params.get("supplier") ?? undefined;
  if (step === "saved")
    return (
      <div className="space-y-3 pt-6">
        <p className="card text-center font-semibold">{t("supPhotoSaved")}</p>
        {/* a full reload of this address starts a fresh bill */}
        <button className="btn-primary w-full" onClick={() => nav(0)}>{t("supAddAnother")}</button>
        <button className="btn-secondary w-full" onClick={() => nav(supplierId ? `/suppliers/${supplierId}` : "/suppliers", { replace: true })}>{t("supDone")}</button>
      </div>
    );

  return (
    <div className="space-y-3">
      <Header title={t("supAddBill")} />
      <Pages photos={photos} onChange={setPhotos} />
      {photos.length > 0 && (
        <>
          <button className="btn-primary w-full" onClick={() => setStep("form")}>{t("supAddDetails")}</button>
          <button
            className="btn-secondary w-full"
            onClick={async () => {
              await saveBill({ billId: newId, isNew: true, patch: { bill_date: todayNpl(), supplier_id: supplierId }, addPhotos: photos, removePhotos: [] });
              setStep("saved");
            }}
          >
            {t("supSaveNow")}
          </button>
        </>
      )}
      {photos.length === 0 && <button className="w-full py-3 text-sm font-semibold text-brand underline" onClick={() => setStep("form")}>{t("supNoPhoto")}</button>}
    </div>
  );
}

function Header({ title }: { title: string }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  return (
    <div className="flex items-center gap-3">
      <button className="btn-secondary !px-0" onClick={() => nav(-1)} aria-label={t("back")}><IconBack size={20} /></button>
      <h1 className="font-serif text-2xl font-semibold">{title}</h1>
    </div>
  );
}

/** Page thumbnails with camera and gallery buttons. */
function Pages({ photos, onChange }: { photos: Photo[]; onChange: (p: Photo[]) => void }) {
  const { t } = useTranslation();
  const f = useFmt();
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);

  async function add(files: File[]) {
    setBusy(true);
    setBad(false);
    const next = [...photos];
    try {
      for (const file of files) {
        const page = [1, 2, 3, 4, 5].find((n) => !next.some((p) => p.page === n));
        if (!page) break;
        next.push({ id: uuid(), page, data: await compressImage(file) });
      }
    } catch {
      setBad(true);
    }
    onChange(next.sort((a, b) => a.page - b.page));
    setBusy(false);
  }

  const picker = (label: string, camera: boolean, cls: string) => (
    <label className={`${cls} w-full cursor-pointer`}>
      {label}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        disabled={busy}
        {...(camera ? { capture: "environment" as const } : { multiple: true })}
        onChange={(e) => {
          void add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <div className="space-y-2">
      <span className="label">{t("supPages", { n: f.digits(photos.length), max: f.digits(MAX_PAGES) })}</span>
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <div key={p.id} className="relative">
              <img src={photoSrc(p)} alt={f.digits(p.page)} className="h-24 w-20 rounded-xl object-cover ring-1 ring-line" />
              <button type="button" className="absolute right-0 top-0 rounded-full bg-surface p-1 ring-1 ring-line" aria-label={t("supRemove")} onClick={() => onChange(photos.filter((x) => x.id !== p.id))}>
                <IconClose size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      {photos.length < MAX_PAGES && (
        <>
          {picker(t("supTakePhoto"), true, photos.length ? "btn-secondary" : "btn-primary")}
          {picker(t("supGallery"), false, "btn-secondary")}
        </>
      )}
      {busy && <p className="muted">{t("loading")}</p>}
      {bad && <p className="text-sm text-warn">{t("supBadPhoto")}</p>}
    </div>
  );
}

const okNum = (v: string) => /^\d*\.?\d*$/.test(normDigits(v.trim())) && decimals(v) <= 2;
const blank = () => ({ key: uuid(), fruit_name: "", qty: "", unit: "kg" as "kg" | "crate", rate: "" });
const plain = (v: string | undefined) => (v && parseNum(v) ? toDec(parseNum(v)) : "");

function BillForm({ bill, id, photos: captured, data }: { bill?: Bill; id: string; photos: Photo[]; data: ReturnType<typeof useBills> }) {
  const { t } = useTranslation();
  const f = useFmt();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const fruits = useFruitNames().data ?? [];
  const [supplierId, setSupplierId] = useState(bill?.supplier_id ?? params.get("supplier") ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState(bill?.bill_date || todayNpl());
  const [items, setItems] = useState(() =>
    bill?.items.length ? bill.items.map((i) => ({ ...blank(), fruit_name: i.fruit_name, unit: i.unit, qty: plain(i.qty), rate: plain(i.rate) })) : [blank()],
  );
  const [transport, setTransport] = useState(plain(bill?.transport));
  const [labour, setLabour] = useState(plain(bill?.labour));
  const [crates, setCrates] = useState(bill?.crates ? String(bill.crates) : "");
  const [paid, setPaid] = useState("");
  const [mode, setMode] = useState("cash");
  const [photos, setPhotos] = useState<Photo[]>(bill?.photos ?? captured);
  const [problem, setProblem] = useState("");
  const [dupOk, setDupOk] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const amount = (i: { qty: string; rate: string }) => lineAmount(parseNum(i.qty) || 0, parseNum(i.rate) || 0);
  const itemsTotal = items.reduce((a, i) => a + amount(i), 0);
  const other = (parseNum(transport) || 0) + (parseNum(labour) || 0);
  const total = itemsTotal + other;
  const already = parseNum(bill?.paid ?? "0") || 0;
  const paidNow = parseNum(paid) || 0;
  const used = items.filter((i) => i.fruit_name.trim() || i.qty.trim() || i.rate.trim());
  const patchItem = (key: string, p: Partial<ReturnType<typeof blank>>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function save() {
    const isNewSupplier = supplierId === "new";
    if (!supplierId || (isNewSupplier && !name.trim())) return setProblem(t("supNeedSupplier"));
    if (!used.length || used.some((i) => !i.fruit_name.trim() || !(parseNum(i.qty) > 0) || !i.rate.trim() || !okNum(i.qty) || !okNum(i.rate))) return setProblem(t("supNeedItems"));
    if (![transport, labour, paid].every(okNum) || parseCrates(crates) === null) return setProblem(t("badNumber"));
    const dup = data.bills.some((b) => b.id !== id && b.supplier_id === supplierId && b.bill_date === date && parseNum(b.total ?? "0") === total);
    if (dup && !dupOk) {
      setDupOk(true);
      return setProblem(t("supDuplicate"));
    }
    setBusy(true);
    const sid = isNewSupplier ? uuid() : supplierId;
    const before = bill?.photos ?? [];
    await saveBill({
      billId: id,
      isNew: !bill,
      newSupplier: isNewSupplier ? { id: sid, name: name.trim(), phone: phone.trim() || null } : undefined,
      patch: {
        supplier_id: sid,
        bill_date: date,
        items: used.map((i) => ({ fruit_name: i.fruit_name.trim(), qty: toDec(parseNum(i.qty)), unit: i.unit, rate: toDec(parseNum(i.rate)) })),
        transport: toDec(parseNum(transport) || 0),
        labour: toDec(parseNum(labour) || 0),
        crates: parseCrates(crates)!,
        paid_now: paidNow > 0 ? { id: uuid(), amount: toDec(paidNow), mode } : undefined,
      },
      addPhotos: photos.filter((p) => !before.some((b) => b.id === p.id)),
      removePhotos: before.filter((b) => !photos.some((p) => p.id === b.id)).map((p) => p.id),
    });
    nav(isNewSupplier ? "/suppliers" : `/suppliers/${sid}`, { replace: true });
  }

  const field = (label: string, value: string, set: (v: string) => void, inputMode: "decimal" | "text" | "tel" = "decimal", list?: string) => (
    <label className="block min-w-0 flex-1">
      <span className="label">{label}</span>
      <input className="field" inputMode={inputMode} list={list} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );

  return (
    <div className="space-y-3">
      <Header title={bill ? t("supEditBill") : t("supAddBill")} />

      <div className="card space-y-2">
        <label className="block">
          <span className="label">{t("supSupplier")}</span>
          <select className="field" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">{t("supChoose")}</option>
            {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="new">+ {t("supNew")}</option>
          </select>
        </label>
        {supplierId === "new" && (
          <>
            {field(t("supName"), name, setName, "text")}
            {field(t("phone"), phone, setPhone, "tel")}
          </>
        )}
        <BsDatePicker label={t("date")} value={date} onChange={setDate} yearsForward={0} />
      </div>

      <datalist id="sup-fruits">{fruits.map((x) => <option key={x.id} value={x.name} />)}</datalist>
      {items.map((i) => (
        <div key={i.key} className="card space-y-2">
          <div className="flex items-end gap-2">
            {field(t("supFruit"), i.fruit_name, (v) => patchItem(i.key, { fruit_name: v }), "text", "sup-fruits")}
            {items.length > 1 && (
              <button type="button" className="btn-secondary !px-0" aria-label={t("supRemove")} onClick={() => setItems((all) => all.filter((x) => x.key !== i.key))}>
                <IconClose size={18} />
              </button>
            )}
          </div>
          <div className="flex gap-2">
            {field(t("supQty"), i.qty, (v) => patchItem(i.key, { qty: v }))}
            <label className="block">
              <span className="label">{t("supUnit")}</span>
              <select className="field" value={i.unit} onChange={(e) => patchItem(i.key, { unit: e.target.value as "kg" | "crate" })}>
                <option value="kg">{t("kg")}</option>
                <option value="crate">{t("crates")}</option>
              </select>
            </label>
            {field(t("supRate"), i.rate, (v) => patchItem(i.key, { rate: v }))}
          </div>
          <p className="money text-right">{f.money(amount(i))}</p>
        </div>
      ))}
      <button type="button" className="btn-secondary w-full !text-brand" onClick={() => setItems((all) => [...all, blank()])}>
        <IconPlus size={18} /> {t("supAddItem")}
      </button>

      <details className="card" open={other > 0}>
        <summary className="min-h-touch cursor-pointer font-semibold">{t("supCharges")}</summary>
        <div className="flex gap-2">
          {field(t("supTransport"), transport, setTransport)}
          {field(t("supLabour"), labour, setLabour)}
        </div>
      </details>
      <details className="card" open={!!crates}>
        <summary className="min-h-touch cursor-pointer font-semibold">{t("supCratesIn")}</summary>
        <CratesField label={t("crates")} value={crates} onChange={setCrates} showError />
      </details>

      <div className="card"><Pages photos={photos} onChange={setPhotos} /></div>

      <div className="card space-y-1">
        <div className="flex justify-between text-sm"><span>{t("supItemsTotal")}</span><span>{f.money(itemsTotal)}</span></div>
        <div className="flex justify-between text-sm"><span>{t("supCharges")}</span><span>{f.money(other)}</span></div>
        <div className="flex justify-between border-t border-line pt-1 font-semibold"><span>{t("supGrand")}</span><span className="money text-2xl">{f.money(total)}</span></div>
        {already > 0 && <div className="flex justify-between text-sm"><span>{t("supPaid")}</span><span>{f.money(already)}</span></div>}
      </div>

      {already === 0 && (
        <div className="card space-y-2">
          <span className="label">{t("supPaidNow")}</span>
          <div className="flex gap-2">
            {([["supNothing", 0], ["supHalf", Math.round(total / 2)], ["supFull", total]] as const).map(([k, v]) => {
              const on = k === "supNothing" ? !paid : v > 0 && paidNow === v;
              return (
                <button key={k} type="button" className={`pill flex-1 justify-center ${on ? "pill-on" : ""}`} aria-pressed={on} onClick={() => setPaid(v ? toDec(v) : "")}>
                  {t(k)}
                </button>
              );
            })}
          </div>
          {field(t("supAmount"), paid, setPaid)}
          {paidNow > 0 && (
            <div className="flex flex-wrap gap-2">
              {PAY_MODES.map((m) => (
                <button key={m} type="button" className={`pill ${mode === m ? "pill-on" : ""}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {t(`mode_${m}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="card flex justify-between bg-warntint font-semibold text-warn">
        <span>{t("supToPay")}</span>
        <span className="money">{f.money(Math.max(0, total - already - paidNow))}</span>
      </div>

      {problem && <p role="alert" className="card bg-warntint text-sm font-semibold text-warn">{problem}</p>}
      <button className="btn-primary w-full" disabled={busy} onClick={() => void save()}>{dupOk ? t("supSaveAnyway") : t("save")}</button>
      {bill && <button className="btn-secondary w-full" onClick={() => setAsking(true)}>{t("supDeleteBill")}</button>}

      {asking && (
        <Modal title={t("supDeleteAsk")} onClose={() => setAsking(false)}>
          <p className="mb-3 text-sm">{t("supDeleteNote")}</p>
          <button
            className="btn-primary w-full !bg-ink !text-bg"
            onClick={async () => {
              try {
                await deleteBill(id);
                nav("/suppliers", { replace: true });
              } catch (e) {
                setAsking(false);
                setProblem(e instanceof Error && e.message === "Network unreachable" ? t("supDeleteOffline") : String(e));
              }
            }}
          >
            {t("delete")}
          </button>
          <button className="btn-secondary mt-2 w-full" onClick={() => setAsking(false)}>{t("cancel")}</button>
        </Modal>
      )}
    </div>
  );
}
