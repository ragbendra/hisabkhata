import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { api, fetchWithCache } from "./api";
import { lineAmount, parseNum, toDec } from "./calc";
import { db, type SupplierRow } from "./db";
import { uuid } from "./draft";
import { flushOutbox } from "./sync";
import { useSupplier, useSuppliers } from "./suppliers";

export interface BillItem {
  fruit_name: string;
  qty: string;
  unit: "kg" | "crate";
  rate: string;
}
export interface BillPatch {
  supplier_id?: string;
  bill_date?: string;
  items?: BillItem[];
  transport?: string;
  labour?: string;
  crates?: number;
  paid_now?: { id: string; amount: string; mode: string };
}
export interface Photo {
  id: string;
  page: number;
  data?: string; // base64, only while it is still on this phone
}
export interface Bill {
  id: string;
  supplier_id: string | null;
  bill_date: string;
  items: BillItem[];
  transport: string;
  labour: string;
  crates: number;
  total: string | null;
  paid: string;
  needs_details: boolean;
  photos: Photo[];
  sync: "ok" | "waiting" | "sending" | "failed";
  error?: string;
}

export const photoSrc = (p: Photo) => (p.data ? `data:image/jpeg;base64,${p.data}` : `/api/bill-photos/${p.id}`);

/** Server bills with the changes still waiting on this phone laid on top. */
function overlay(server: Bill[], rows: SupplierRow[]): Bill[] {
  const map = new Map<string, Bill>(server.map((b) => [b.id, { ...b, sync: "ok" }]));
  for (const r of rows) {
    if (r.kind === "supplier") continue;
    let b = map.get(r.billId);
    if (!b) {
      if (r.kind !== "bill" || r.method !== "POST") continue;
      b = { id: r.billId, supplier_id: null, bill_date: "", items: [], transport: "0", labour: "0", crates: 0, total: null, paid: "0", needs_details: true, photos: [], sync: "ok" };
    }
    const next: Bill = { ...b };
    if (r.kind === "bill") {
      const { paid_now, ...patch } = r.body as BillPatch;
      Object.assign(next, patch);
      if (paid_now) next.paid = toDec(parseNum(next.paid) + parseNum(paid_now.amount));
      next.total = next.items.length
        ? toDec(next.items.reduce((a, i) => a + lineAmount(parseNum(i.qty), parseNum(i.rate)), parseNum(next.transport) + parseNum(next.labour)))
        : null;
      next.needs_details = !next.supplier_id || !next.items.length;
    } else if (r.method === "DELETE") {
      next.photos = next.photos.filter((p) => p.id !== r.photoId);
    } else {
      const { page, data } = r.body as { page: number; data: string };
      next.photos = [...next.photos.filter((p) => p.id !== r.photoId), { id: r.photoId!, page, data }].sort((a, c) => a.page - c.page);
    }
    next.sync = r.failed || b.sync === "failed" ? "failed" : r.sending || b.sync === "sending" ? "sending" : "waiting";
    next.error = r.error ?? b.error;
    map.set(r.billId, next);
  }
  return [...map.values()].sort((a, b) => b.bill_date.localeCompare(a.bill_date));
}

export function useBills() {
  const query = useQuery({ queryKey: ["supplier-bills"], queryFn: () => fetchWithCache<Bill[]>("supplier-bills", "/supplier-bills") });
  const rows = useLiveQuery(() => db.supplierOutbox.orderBy("queuedAt").toArray(), []);
  const suppliers = useSuppliers(true, false);
  const names = [
    ...(suppliers.data?.suppliers ?? []),
    ...(rows ?? []).filter((r) => r.kind === "supplier").map((r) => r.body as { id: string; name: string; phone: string | null }),
  ];
  return {
    bills: overlay(query.data ?? [], rows ?? []),
    suppliers: names,
    loading: query.isLoading || rows === undefined,
    error: query.error,
  };
}

export async function saveBill(s: {
  billId: string;
  isNew: boolean;
  newSupplier?: { id: string; name: string; phone: string | null };
  patch: BillPatch | null;
  addPhotos: Photo[];
  removePhotos: string[];
}) {
  const { billId } = s;
  await db.transaction("rw", db.supplierOutbox, async () => {
    let at = Date.now();
    const add = (r: Pick<SupplierRow, "kind" | "method" | "path" | "body" | "photoId">) =>
      db.supplierOutbox.put({ ...r, id: uuid(), billId, queuedAt: at++ });
    if (s.newSupplier) await add({ kind: "supplier", method: "POST", path: "/suppliers", body: s.newSupplier });
    if (s.isNew) await add({ kind: "bill", method: "POST", path: "/supplier-bills", body: { id: billId, ...s.patch } });
    else if (s.patch) await add({ kind: "bill", method: "PATCH", path: `/supplier-bills/${billId}`, body: s.patch });
    for (const pid of s.removePhotos) {
      const queued = await db.supplierOutbox.filter((r) => r.photoId === pid && !r.sending).primaryKeys();
      if (queued.length) await db.supplierOutbox.bulkDelete(queued);
      else await add({ kind: "photo", method: "DELETE", path: `/bill-photos/${pid}`, photoId: pid });
    }
    for (const p of s.addPhotos)
      await add({ kind: "photo", method: "PUT", path: `/bill-photos/${p.id}`, photoId: p.id, body: { bill_id: billId, page: p.page, data: p.data } });
  });
  void flushOutbox();
}

export async function retryBill(billId: string) {
  await db.supplierOutbox.filter((r) => r.billId === billId).modify({ failed: false, error: undefined });
  void flushOutbox();
}

export const discardBill = (billId: string) => db.supplierOutbox.filter((r) => r.billId === billId).delete();

/** A bill that never left the phone is just dropped; anything on the server needs a connection. */
export async function deleteBill(billId: string) {
  const unsent = await db.supplierOutbox.filter((r) => r.billId === billId && r.kind === "bill" && r.method === "POST" && !r.sending).count();
  if (!unsent) await api(`/supplier-bills/${billId}`, { method: "DELETE" });
  await discardBill(billId);
}

/** slip: base64 = attach or replace, null = remove, undefined = leave as it is. supplierId is given for a new payment. */
export async function savePayment(s: {
  paymentId: string;
  supplierId?: string;
  body: { amount: string; mode: string; paid_on: string; note: string };
  slip?: string | null;
}) {
  const { paymentId } = s;
  const path = `/supplier-payments/${paymentId}`;
  await db.transaction("rw", db.supplierOutbox, async () => {
    let at = Date.now();
    const add = (r: Pick<SupplierRow, "kind" | "method" | "path" | "body">) =>
      db.supplierOutbox.put({ ...r, id: uuid(), billId: paymentId, queuedAt: at++ });
    if (s.supplierId)
      await add({ kind: "payment", method: "POST", path: "/supplier-payments", body: { id: paymentId, supplier_id: s.supplierId, ...s.body } });
    else await add({ kind: "payment", method: "PATCH", path, body: s.body });
    if (s.slip) await add({ kind: "slip", method: "PUT", path: `${path}/slip`, body: { data: s.slip } });
    else if (s.slip === null) await add({ kind: "slip", method: "DELETE", path: `${path}/slip` });
  });
  void flushOutbox();
}

export async function deletePayment(paymentId: string) {
  await api(`/supplier-payments/${paymentId}`, { method: "DELETE" });
  await discardBill(paymentId);
}

/** Payment changes of one supplier that are still on this phone. `amount` is set only for unsent new payments. */
export function usePendingPayments(supplierId: string) {
  const rows = useLiveQuery(() => db.supplierOutbox.orderBy("queuedAt").toArray(), []) ?? [];
  const server = useSupplier(supplierId).data?.timeline ?? [];
  const map = new Map<string, { id: string; amount: number; failed: boolean; sending: boolean; error?: string }>();
  for (const r of rows) {
    if (r.kind !== "payment" && r.kind !== "slip") continue;
    const body = r.body as { supplier_id?: string; amount?: string } | undefined;
    const known = server.some((x) => x.id === r.billId);
    if (!map.has(r.billId) && !known && body?.supplier_id !== supplierId) continue;
    const cur = map.get(r.billId) ?? { id: r.billId, amount: 0, failed: false, sending: false };
    if (r.method === "POST" && !known) cur.amount = parseNum(body!.amount);
    cur.failed ||= !!r.failed;
    cur.sending ||= !!r.sending;
    cur.error ??= r.error;
    map.set(r.billId, cur);
  }
  return [...map.values()];
}

/** Shrinks a photo on the phone: longest side 1600px, JPEG. Returns base64. */
export async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    let quality = 0.7;
    let out = canvas.toDataURL("image/jpeg", quality);
    while (out.length > 1_800_000 && quality > 0.3) out = canvas.toDataURL("image/jpeg", (quality -= 0.1));
    return out.slice(out.indexOf(",") + 1);
  } finally {
    URL.revokeObjectURL(url);
  }
}
