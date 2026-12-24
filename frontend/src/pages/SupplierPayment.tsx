import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import BsDatePicker from "../components/BsDatePicker";
import { IconBack } from "../components/icons";
import { ErrorBox, Modal, Spinner } from "../components/ui";
import { decimals, normDigits, parseNum, todayNpl, toDec } from "../lib/calc";
import { uuid } from "../lib/draft";
import { useFmt } from "../lib/format";
import { compressImage, deletePayment, savePayment, usePendingPayments } from "../lib/supplierBills";
import { useSupplier, type SupplierDetail, type SupplierPaymentLine } from "../lib/suppliers";
import { PAY_MODES } from "../lib/types";

export default function SupplierPaymentPage() {
  const { id = "", paymentId } = useParams();
  const { data, error, isLoading } = useSupplier(id);
  if (isLoading) return <Spinner />;
  if (!data) return <ErrorBox error={error} />;
  const payment = data.timeline.find((r): r is SupplierPaymentLine => r.type === "payment" && r.id === paymentId);
  if (paymentId && !payment) return <ErrorBox error="404" />;
  return <PaymentForm supplier={data} payment={payment} />;
}

function PaymentForm({ supplier, payment }: { supplier: SupplierDetail; payment?: SupplierPaymentLine }) {
  const { t } = useTranslation();
  const f = useFmt();
  const nav = useNavigate();
  const pending = usePendingPayments(supplier.id);
  const [newId] = useState(uuid);
  const [amount, setAmount] = useState(payment ? toDec(parseNum(payment.amount)) : "");
  const [mode, setMode] = useState(payment?.mode ?? "cash");
  const [date, setDate] = useState(payment?.paid_on ?? todayNpl());
  const [note, setNote] = useState(payment?.note ?? "");
  const [slip, setSlip] = useState<string | null>(null); // newly picked, base64
  const [removeSlip, setRemoveSlip] = useState(false);
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<number | null>(null); // balance after saving

  // what is owed before this payment: payments still on this phone already count
  const owed = parseNum(supplier.balance) - pending.reduce((a, p) => a + p.amount, 0) + (payment ? parseNum(payment.amount) : 0);
  const value = parseNum(amount) || 0;
  const after = owed - value;
  const money = (n: number) => (n < 0 ? `${t("supAdvance")} ${f.money(n)}` : f.money(n));
  const back = () => nav(`/suppliers/${supplier.id}`, { replace: true });
  const hasSlip = slip !== null || (!!payment?.has_slip && !removeSlip);

  async function save() {
    if (!/^\d*\.?\d*$/.test(normDigits(amount.trim())) || decimals(amount) > 2 || !(value > 0)) return setProblem(t("badNumber"));
    setBusy(true);
    await savePayment({
      paymentId: payment?.id ?? newId,
      supplierId: payment ? undefined : supplier.id,
      body: { amount: toDec(value), mode, paid_on: date, note: note.trim() },
      slip: slip ?? (removeSlip && payment?.has_slip ? null : undefined),
    });
    if (payment) back();
    else setSaved(after);
  }

  if (saved !== null)
    return (
      <div className="space-y-3 pt-6">
        <div className="card text-center">
          <p className="font-semibold">{t("supPaymentSaved")}</p>
          <p className="money text-3xl">{f.money(value)}</p>
          <p className="mt-2 text-sm text-warn">{t("supToPay")}: {money(saved)}</p>
        </div>
        <button className="btn-primary w-full" onClick={back}>{t("supDone")}</button>
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button className="btn-secondary !px-0" onClick={back} aria-label={t("back")}><IconBack size={20} /></button>
        <div className="min-w-0">
          <h1 className="font-serif text-2xl font-semibold">{payment ? t("supEditPayment") : t("supPayTitle")}</h1>
          <p className="muted truncate">{supplier.name}</p>
        </div>
      </div>

      <div className="card flex justify-between bg-warntint font-semibold text-warn">
        <span>{t("supToPay")}</span>
        <span className="money">{money(owed)}</span>
      </div>

      <div className="card space-y-2">
        <label className="block">
          <span className="label">{t("supPayAmount")}</span>
          <input className="field !text-2xl" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        {owed > 0 && (
          <div className="flex flex-wrap gap-2">
            {([["supFull", owed], ["supHalf", Math.round(owed / 2)]] as const).map(([k, v]) => (
              <button key={k} type="button" className={`pill ${value === v ? "pill-on" : ""}`} aria-pressed={value === v} onClick={() => setAmount(toDec(v))}>
                {t(k)} {f.money(v)}
              </button>
            ))}
          </div>
        )}
        <p className="text-sm">{t("supBalanceAfter")}: <span className="money">{money(after)}</span></p>
      </div>

      <div className="card space-y-3">
        <BsDatePicker label={t("date")} value={date} onChange={setDate} yearsForward={0} />
        <div className="flex flex-wrap gap-2">
          {PAY_MODES.map((m) => (
            <button key={m} type="button" className={`pill ${mode === m ? "pill-on" : ""}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {t(`mode_${m}`)}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="label">{t("supNote")}</span>
          <input className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {hasSlip && (
          <div className="flex items-end gap-2">
            <img src={slip ? `data:image/jpeg;base64,${slip}` : `/api/supplier-payments/${payment!.id}/slip`} alt={t("supSlip")} className="h-24 w-20 rounded-xl object-cover ring-1 ring-line" />
            <button type="button" className="btn-secondary" onClick={() => { setSlip(null); setRemoveSlip(true); }}>{t("supRemove")}</button>
          </div>
        )}
        <label className="btn-secondary w-full cursor-pointer">
          {t("supSlip")}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                setSlip(await compressImage(file));
              } catch {
                setProblem(t("supBadPhoto"));
              }
            }}
          />
        </label>
      </div>

      <p className="muted px-1">{t("supOldestFirst")}</p>
      {problem && <p role="alert" className="card bg-warntint text-sm font-semibold text-warn">{problem}</p>}
      <button className="btn-primary w-full" disabled={busy} onClick={() => void save()}>{payment ? t("save") : t("supConfirmPay")}</button>
      {payment && <button className="btn-secondary w-full" onClick={() => setAsking(true)}>{t("supDeletePayment")}</button>}

      {asking && payment && (
        <Modal title={t("supDeletePaymentAsk")} onClose={() => setAsking(false)}>
          <p className="mb-3 text-sm">{t("supDeletePaymentNote", { amount: f.money(payment.amount) })}</p>
          <button
            className="btn-primary w-full !bg-ink !text-bg"
            onClick={async () => {
              try {
                await deletePayment(payment.id);
                back();
              } catch (e) {
                setAsking(false);
                setProblem(e instanceof Error && e.message === "Network unreachable" ? t("supDeletePaymentOffline") : String(e));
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
