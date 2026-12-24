import Dexie, { type Table } from "dexie";
import type { EntryPayload } from "./types";

/** An entry saved on this phone that the server has not confirmed yet (FR-32). */
export interface OutboxRow {
  id: string; // client UUID of this save
  payload: EntryPayload;
  summary: { customerName: string; total: number; received: number; billNo: string | null; isNewCustomer: boolean };
  queuedAt: number;
  attempts: number;
  sending?: boolean;
  undone?: boolean;
  failed?: boolean; // the server refused it (not a connection problem)
  error?: string;
}

/** A supplier bill or payment change waiting to be sent. Kept apart so customer balances never see it. */
export interface SupplierRow {
  id: string;
  billId: string; // for payment rows: the payment's id
  kind: "supplier" | "bill" | "photo" | "payment" | "slip";
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  photoId?: string;
  queuedAt: number;
  sending?: boolean;
  failed?: boolean;
  error?: string;
}

export interface DraftRow {
  key: string;
  data: unknown;
  updatedAt: number;
}

export interface CacheRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

class FruitKhataDb extends Dexie {
  outbox!: Table<OutboxRow, string>;
  drafts!: Table<DraftRow, string>;
  cache!: Table<CacheRow, string>;
  supplierOutbox!: Table<SupplierRow, string>;

  constructor() {
    super("fruit-khata");
    this.version(1).stores({
      outbox: "id, queuedAt",
      drafts: "key",
      cache: "key",
    });
    this.version(2).stores({ supplierOutbox: "id, queuedAt" });
  }
}

export const db = new FruitKhataDb();

export async function clearLocalData() {
  await Promise.all([db.cache.clear(), db.drafts.clear()]);
  // The outbox is deliberately kept: unsent entries must never be thrown away by a sign-out.
}
