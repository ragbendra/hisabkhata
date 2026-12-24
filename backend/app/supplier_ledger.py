"""Supplier (payable) state. Balances are always computed from bills and payments, never stored."""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .ledger import ZERO, money
from .models import BillPhoto, SupplierBill, SupplierPayment
from .timeutil import aware


def bill_total(b: SupplierBill) -> Decimal | None:
    """None until the items are typed in (a photo-only bill)."""
    if not b.items:
        return None
    return sum((i.amount for i in b.items), ZERO) + b.transport + b.labour


def needs_details(b: SupplierBill) -> bool:
    return b.supplier_id is None or not b.items


def bill_order(b: SupplierBill):
    return (b.bill_date, aware(b.created_at))


def load(db: Session, shop_id, supplier_id=None) -> tuple[list[SupplierBill], list[SupplierPayment]]:
    """Bills (oldest first) and payments of the shop, or of one supplier."""
    bills = select(SupplierBill).options(selectinload(SupplierBill.items)).where(SupplierBill.shop_id == shop_id)
    pays = select(SupplierPayment).where(SupplierPayment.shop_id == shop_id)
    if supplier_id:
        bills = bills.where(SupplierBill.supplier_id == supplier_id)
        pays = pays.where(SupplierPayment.supplier_id == supplier_id)
    return sorted(db.scalars(bills), key=bill_order), list(db.scalars(pays))


def photos_by_bill(db: Session, shop_id) -> dict:
    out: dict = {}
    rows = db.execute(
        select(BillPhoto.id, BillPhoto.bill_id, BillPhoto.page).where(BillPhoto.shop_id == shop_id).order_by(BillPhoto.page)
    )
    for pid, bill_id, page in rows:
        out.setdefault(bill_id, []).append({"id": str(pid), "page": page})
    return out


def paid_per_bill(bills: list[SupplierBill], payments: list[SupplierPayment]) -> dict:
    """Money paid with a bill covers that bill first. Everything else covers the oldest bills first."""
    totals = {b.id: bill_total(b) or ZERO for b in bills}
    paid = {b.id: ZERO for b in bills}
    pool: dict = {}  # supplier_id -> money not yet applied
    for p in payments:
        cover = ZERO
        if p.bill_id in paid:
            cover = min(p.amount, totals[p.bill_id] - paid[p.bill_id])
            paid[p.bill_id] += cover
        pool[p.supplier_id] = pool.get(p.supplier_id, ZERO) + p.amount - cover
    for b in sorted(bills, key=bill_order):
        cover = min(pool.get(b.supplier_id, ZERO), totals[b.id] - paid[b.id])
        if cover > 0:
            paid[b.id] += cover
            pool[b.supplier_id] -= cover
    return paid


def bill_out(b: SupplierBill, paid: Decimal, photos: list) -> dict:
    total = bill_total(b)
    return {
        "id": str(b.id),
        "supplier_id": str(b.supplier_id) if b.supplier_id else None,
        "bill_date": b.bill_date.isoformat(),
        "items": [
            {
                "fruit_name": i.fruit_name,
                "qty": str(i.qty),
                "unit": i.unit,
                "rate": money(i.rate),
                "amount": money(i.amount),
            }
            for i in b.items
        ],
        "transport": money(b.transport),
        "labour": money(b.labour),
        "crates": b.crates,
        "total": money(total),
        "paid": money(paid),
        "to_pay": money(total - paid) if total is not None else None,
        "needs_details": needs_details(b),
        "photos": photos,
        "created_at": aware(b.created_at).isoformat(),
    }


def payment_out(p: SupplierPayment) -> dict:
    return {
        "id": str(p.id),
        "supplier_id": str(p.supplier_id),
        "bill_id": str(p.bill_id) if p.bill_id else None,
        "amount": money(p.amount),
        "mode": p.mode,
        "paid_on": p.paid_on.isoformat(),
        "note": p.note,
        "has_slip": p.slip_type is not None,
        "created_at": aware(p.created_at).isoformat(),
    }


def summary(bills: list[SupplierBill], payments: list[SupplierPayment], photos: dict) -> dict:
    """Figures for one supplier. A negative balance is an advance paid."""
    paid_map = paid_per_bill(bills, payments)
    billed = sum((bill_total(b) or ZERO for b in bills), ZERO)
    paid = sum((p.amount for p in payments), ZERO)
    unpaid = [b.bill_date for b in bills if (bill_total(b) or ZERO) > paid_map[b.id]]
    return {
        "balance": money(billed - paid),
        "total_paid": money(paid),
        "last_bill_date": max(b.bill_date for b in bills).isoformat() if bills else None,
        "oldest_unpaid_date": min(unpaid).isoformat() if unpaid else None,
        "photo_count": sum(len(photos.get(b.id, [])) for b in bills),
        "needs_details": sum(1 for b in bills if needs_details(b)),
    }


def timeline(bills: list[SupplierBill], payments: list[SupplierPayment], photos: dict) -> list[dict]:
    """Bills and payments, oldest first, each with the balance after it."""
    paid_map = paid_per_bill(bills, payments)
    rows = [(b.bill_date, aware(b.created_at), 0, b) for b in bills]
    rows += [(p.paid_on, aware(p.created_at), 1, p) for p in payments]
    rows.sort(key=lambda r: r[:3])
    running, out = ZERO, []
    for _, _, is_payment, x in rows:
        if is_payment:
            running -= x.amount
            e = {"type": "payment", **payment_out(x)}
        else:
            running += bill_total(x) or ZERO
            e = {"type": "bill", **bill_out(x, paid_map[x.id], photos.get(x.id, []))}
        e["balance_after"] = money(running)
        out.append(e)
    return out
