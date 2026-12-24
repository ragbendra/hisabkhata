import { useQuery } from "@tanstack/react-query";
import { fetchWithCache } from "./api";

export interface SupplierTotals {
  id: string;
  name: string;
  phone: string | null;
  balance: string; // negative = advance paid
  total_paid: string;
  last_bill_date: string | null;
  oldest_unpaid_date: string | null;
  photo_count: number;
  needs_details: number;
}

export interface SupplierList {
  suppliers: SupplierTotals[];
  total_to_pay: string;
  total_paid: string;
  photo_count: number;
  needs_details: number; // includes photo-only bills that have no supplier yet
}

interface Line {
  id: string;
  balance_after: string;
}

export interface SupplierBillLine extends Line {
  type: "bill";
  bill_date: string;
  items: { fruit_name: string }[];
  total: string | null;
  to_pay: string | null;
  needs_details: boolean;
  photos: { id: string; page: number }[];
}

export interface SupplierPaymentLine extends Line {
  type: "payment";
  amount: string;
  mode: string;
  paid_on: string;
  note: string | null;
  has_slip: boolean;
}

export type SupplierDetail = SupplierTotals & { timeline: (SupplierBillLine | SupplierPaymentLine)[] };

/** retryOnMount: false for readers that mount inside a page's error state, or each mount would restart the failed load. */
export const useSuppliers = (enabled = true, retryOnMount = true) =>
  useQuery({ queryKey: ["suppliers"], queryFn: () => fetchWithCache<SupplierList>("suppliers", "/suppliers"), enabled, retryOnMount });

export const useSupplier = (id: string) =>
  useQuery({ queryKey: ["supplier", id], queryFn: () => fetchWithCache<SupplierDetail>(`supplier:${id}`, `/suppliers/${id}`) });
