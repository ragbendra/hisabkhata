"""Supplier bills, photos and payments (money the shop owes). Owner only, separate from the customer ledger.

Every create takes the phone's UUID, so sending the same thing twice is safe. Every delete is real and is
written to the audit log first (photo bytes are not kept there).
"""

import base64
import binascii
from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import owner_only
from ..ledger import ZERO, audit, line_amount, money
from ..models import BillPhoto, Supplier, SupplierBill, SupplierBillItem, SupplierPayment, User
from ..supplier_ledger import bill_out, load, paid_per_bill, payment_out, photos_by_bill, summary, timeline
from ..timeutil import aware, today_npl, utcnow
from .entries import Mode

router = APIRouter(tags=["suppliers"])

MAX_PAGES = 5
MAX_IMAGE_BYTES = 1_500_000  # the phone compresses before sending


# ---------------------------------------------------------------- input


class SupplierIn(BaseModel):
    id: UUID
    name: str = Field(min_length=1, max_length=200)
    phone: str | None = Field(default=None, max_length=40)


class SupplierPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    phone: str | None = Field(default=None, max_length=40)


class ItemIn(BaseModel):
    fruit_name: str = Field(min_length=1, max_length=120)
    qty: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    unit: Literal["kg", "crate"] = "kg"
    rate: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class PaidNowIn(BaseModel):
    id: UUID
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    mode: Mode = "cash"


class BillFields(BaseModel):
    supplier_id: UUID | None = None
    bill_date: date | None = None
    items: list[ItemIn] | None = None
    transport: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    labour: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    crates: int | None = Field(default=None, ge=0, le=100000)
    paid_now: PaidNowIn | None = None


class BillIn(BillFields):
    id: UUID


class PaymentIn(BaseModel):
    id: UUID
    supplier_id: UUID
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    mode: Mode = "cash"
    paid_on: date | None = None
    note: str | None = Field(default=None, max_length=300)


class PaymentPatch(BaseModel):
    amount: Decimal | None = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    mode: Mode | None = None
    paid_on: date | None = None
    note: str | None = Field(default=None, max_length=300)


class ImageIn(BaseModel):
    data: str = Field(min_length=1, max_length=MAX_IMAGE_BYTES * 4 // 3 + 4)  # base64, no "data:" prefix


class PhotoIn(ImageIn):
    bill_id: UUID
    page: int = Field(ge=1, le=MAX_PAGES)


# ---------------------------------------------------------------- helpers


def _get(db: Session, user: User, model, row_id: UUID, what: str):
    row = db.scalar(select(model).where(model.id == row_id, model.shop_id == user.shop_id))
    if row is None:
        raise HTTPException(404, f"{what} not found")
    return row


def _existing(db: Session, user: User, model, row_id: UUID):
    """The row a repeated send already created, if any."""
    row = db.get(model, row_id)
    if row is not None and row.shop_id != user.shop_id:
        raise HTTPException(409, "Id already used")
    return row


def _day(d: date | None) -> date:
    today = today_npl()
    if d and d > today:
        raise HTTPException(422, "The date cannot be in the future")
    return d or today


def _image(data: str) -> tuple[bytes, str]:
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Not a valid photo")
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "The photo is too large")
    if raw[:3] == b"\xff\xd8\xff":
        return raw, "image/jpeg"
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return raw, "image/png"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return raw, "image/webp"
    raise HTTPException(422, "Not a valid photo")


def _image_response(data: bytes, content_type: str) -> Response:
    return Response(data, media_type=content_type, headers={"Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff"})


def _supplier_snapshot(s: Supplier) -> dict:
    return {"id": str(s.id), "name": s.name, "phone": s.phone}


def _bill_snapshot(db: Session, user: User, b: SupplierBill) -> dict:
    snap = bill_out(b, ZERO, photos_by_bill(db, user.shop_id).get(b.id, []))
    del snap["paid"], snap["to_pay"]  # derived from payments, not part of the bill
    return snap


def _one_bill(db: Session, user: User, bill: SupplierBill) -> dict:
    paid = ZERO
    if bill.supplier_id:
        bills, pays = load(db, user.shop_id, bill.supplier_id)
        paid = paid_per_bill(bills, pays)[bill.id]
    return bill_out(bill, paid, photos_by_bill(db, user.shop_id).get(bill.id, []))


def _linked_payments(db: Session, user: User, bill_id: UUID) -> list[SupplierPayment]:
    return list(
        db.scalars(select(SupplierPayment).where(SupplierPayment.shop_id == user.shop_id, SupplierPayment.bill_id == bill_id))
    )


def _apply_bill(db: Session, user: User, bill: SupplierBill, body: BillFields):
    """Writes only the fields that were sent."""
    sent = body.model_fields_set
    if "supplier_id" in sent:
        if body.supplier_id:
            _get(db, user, Supplier, body.supplier_id, "Supplier")
        linked = _linked_payments(db, user, bill.id)
        if linked and body.supplier_id is None:
            raise HTTPException(422, "This bill has a payment, so it needs a supplier")
        bill.supplier_id = body.supplier_id
        for p in linked:  # money paid with the bill moves with it
            p.supplier_id = body.supplier_id
    if body.bill_date:
        bill.bill_date = _day(body.bill_date)
    if body.items is not None:
        items = []
        for n, i in enumerate(body.items):
            amount = line_amount(i.qty, i.rate)
            if amount >= Decimal("1e11"):
                raise HTTPException(422, "The amount is too large")
            items.append(
                SupplierBillItem(
                    shop_id=user.shop_id, position=n, fruit_name=i.fruit_name.strip(),
                    qty=i.qty, unit=i.unit, rate=i.rate, amount=amount,
                )
            )
        bill.items = items
    if body.transport is not None:
        bill.transport = body.transport
    if body.labour is not None:
        bill.labour = body.labour
    if body.crates is not None:
        bill.crates = body.crates
    pay = body.paid_now
    if pay and _existing(db, user, SupplierPayment, pay.id) is None:
        if bill.supplier_id is None:
            raise HTTPException(422, "Choose the supplier before recording a payment")
        db.flush()  # the bill row must exist before the payment points at it
        db.add(
            SupplierPayment(
                id=pay.id, shop_id=user.shop_id, supplier_id=bill.supplier_id, bill_id=bill.id,
                amount=pay.amount, mode=pay.mode, paid_on=bill.bill_date, created_at=utcnow(), created_by=user.id,
            )
        )


# ---------------------------------------------------------------- suppliers


@router.get("/suppliers")
def list_suppliers(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    bills, pays = load(db, user.shop_id)
    photos = photos_by_bill(db, user.shop_id)
    rows = []
    for s in db.scalars(select(Supplier).where(Supplier.shop_id == user.shop_id).order_by(Supplier.name)):
        rows.append(
            _supplier_snapshot(s)
            | summary([b for b in bills if b.supplier_id == s.id], [p for p in pays if p.supplier_id == s.id], photos)
        )
    rows.sort(key=lambda r: -Decimal(r["balance"]))
    return {
        "suppliers": rows,
        "total_to_pay": money(sum((max(Decimal(r["balance"]), ZERO) for r in rows), ZERO)),
        "total_paid": money(sum((p.amount for p in pays), ZERO)),
        "photo_count": sum(len(v) for v in photos.values()),
        "needs_details": sum(1 for b in bills if b.supplier_id is None or not b.items),
    }


@router.post("/suppliers")
def create_supplier(body: SupplierIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    s = _existing(db, user, Supplier, body.id)
    if s is None:
        name = body.name.strip()
        if not name:
            raise HTTPException(422, "Name is empty")
        s = Supplier(id=body.id, shop_id=user.shop_id, name=name, phone=(body.phone or "").strip() or None)
        db.add(s)
        db.commit()
    return _supplier_snapshot(s)


@router.get("/suppliers/{supplier_id}")
def get_supplier(supplier_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    s = _get(db, user, Supplier, supplier_id, "Supplier")
    bills, pays = load(db, user.shop_id, s.id)
    photos = photos_by_bill(db, user.shop_id)
    return _supplier_snapshot(s) | summary(bills, pays, photos) | {"timeline": timeline(bills, pays, photos)}


@router.patch("/suppliers/{supplier_id}")
def edit_supplier(supplier_id: UUID, body: SupplierPatch, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    s = _get(db, user, Supplier, supplier_id, "Supplier")
    before = _supplier_snapshot(s)
    if body.name and body.name.strip():
        s.name = body.name.strip()
    if "phone" in body.model_fields_set:
        s.phone = (body.phone or "").strip() or None
    audit(db, user.shop_id, "supplier", s.id, "edit", before, _supplier_snapshot(s), user.id)
    db.commit()
    return _supplier_snapshot(s)


# ---------------------------------------------------------------- bills


@router.get("/supplier-bills")
def list_bills(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    """Every bill, newest first (bill shelf). Includes photo-only bills that have no supplier yet."""
    bills, pays = load(db, user.shop_id)
    paid = paid_per_bill(bills, pays)
    photos = photos_by_bill(db, user.shop_id)
    return [bill_out(b, paid[b.id], photos.get(b.id, [])) for b in reversed(bills)]


@router.post("/supplier-bills")
def create_bill(body: BillIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    bill = _existing(db, user, SupplierBill, body.id)
    if bill is None:
        bill = SupplierBill(
            id=body.id, shop_id=user.shop_id, bill_date=_day(body.bill_date),
            transport=ZERO, labour=ZERO, crates=0, created_at=utcnow(), created_by=user.id,
        )
        db.add(bill)
        _apply_bill(db, user, bill, body)
        db.commit()
    return _one_bill(db, user, bill)


@router.get("/supplier-bills/{bill_id}")
def get_bill(bill_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    return _one_bill(db, user, _get(db, user, SupplierBill, bill_id, "Bill"))


@router.patch("/supplier-bills/{bill_id}")
def edit_bill(bill_id: UUID, body: BillFields, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    bill = _get(db, user, SupplierBill, bill_id, "Bill")
    before = _bill_snapshot(db, user, bill)
    _apply_bill(db, user, bill, body)
    db.flush()
    audit(db, user.shop_id, "supplier_bill", bill.id, "edit", before, _bill_snapshot(db, user, bill), user.id)
    db.commit()
    return _one_bill(db, user, bill)


@router.delete("/supplier-bills/{bill_id}")
def delete_bill(bill_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    """Also removes its photos and the money paid with it. Other payments stay and move to other bills."""
    bill = _get(db, user, SupplierBill, bill_id, "Bill")
    linked = _linked_payments(db, user, bill.id)
    snap = _bill_snapshot(db, user, bill) | {"payments": [payment_out(p) for p in linked]}
    audit(db, user.shop_id, "supplier_bill", bill.id, "delete", snap, None, user.id)
    for row in [*linked, *db.scalars(select(BillPhoto).where(BillPhoto.shop_id == user.shop_id, BillPhoto.bill_id == bill.id))]:
        db.delete(row)
    db.flush()
    db.delete(bill)  # items go with it
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- bill photos


@router.put("/bill-photos/{photo_id}")
def put_photo(photo_id: UUID, body: PhotoIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    photo = _existing(db, user, BillPhoto, photo_id)
    if photo is None:
        _get(db, user, SupplierBill, body.bill_id, "Bill")
        taken = db.scalar(
            select(BillPhoto.id).where(
                BillPhoto.shop_id == user.shop_id, BillPhoto.bill_id == body.bill_id, BillPhoto.page == body.page
            )
        )
        if taken:
            raise HTTPException(409, "This page already has a photo")
        data, content_type = _image(body.data)
        photo = BillPhoto(
            id=photo_id, shop_id=user.shop_id, bill_id=body.bill_id, page=body.page, content_type=content_type, data=data
        )
        db.add(photo)
        db.commit()
    return {"id": str(photo.id), "bill_id": str(photo.bill_id), "page": photo.page}


@router.get("/bill-photos/{photo_id}")
def get_photo(photo_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    photo = _get(db, user, BillPhoto, photo_id, "Photo")
    return _image_response(photo.data, photo.content_type)


@router.delete("/bill-photos/{photo_id}")
def delete_photo(photo_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    photo = _get(db, user, BillPhoto, photo_id, "Photo")
    snap = {"id": str(photo.id), "bill_id": str(photo.bill_id), "page": photo.page}
    audit(db, user.shop_id, "bill_photo", photo.id, "delete", snap, None, user.id)
    db.delete(photo)
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- payments


@router.post("/supplier-payments")
def create_payment(body: PaymentIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    p = _existing(db, user, SupplierPayment, body.id)
    if p is None:
        _get(db, user, Supplier, body.supplier_id, "Supplier")
        p = SupplierPayment(
            id=body.id, shop_id=user.shop_id, supplier_id=body.supplier_id, amount=body.amount, mode=body.mode,
            paid_on=_day(body.paid_on), note=(body.note or "").strip() or None, created_at=utcnow(), created_by=user.id,
        )
        db.add(p)
        db.commit()
    return payment_out(p)


@router.patch("/supplier-payments/{payment_id}")
def edit_payment(payment_id: UUID, body: PaymentPatch, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    p = _get(db, user, SupplierPayment, payment_id, "Payment")
    before = payment_out(p)
    if body.amount is not None:
        p.amount = body.amount
    if body.mode:
        p.mode = body.mode
    if body.paid_on:
        p.paid_on = _day(body.paid_on)
    if "note" in body.model_fields_set:
        p.note = (body.note or "").strip() or None
    audit(db, user.shop_id, "supplier_payment", p.id, "edit", before, payment_out(p), user.id)
    db.commit()
    return payment_out(p)


@router.delete("/supplier-payments/{payment_id}")
def delete_payment(payment_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    p = _get(db, user, SupplierPayment, payment_id, "Payment")
    audit(db, user.shop_id, "supplier_payment", p.id, "delete", payment_out(p), None, user.id)
    db.delete(p)
    db.commit()
    return {"ok": True}


@router.put("/supplier-payments/{payment_id}/slip")
def put_slip(payment_id: UUID, body: ImageIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    p = _get(db, user, SupplierPayment, payment_id, "Payment")
    p.slip_data, p.slip_type = _image(body.data)
    db.commit()
    return payment_out(p)


@router.get("/supplier-payments/{payment_id}/slip")
def get_slip(payment_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    p = _get(db, user, SupplierPayment, payment_id, "Payment")
    if p.slip_type is None:
        raise HTTPException(404, "No slip photo")
    return _image_response(p.slip_data, p.slip_type)


@router.delete("/supplier-payments/{payment_id}/slip")
def delete_slip(payment_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    p = _get(db, user, SupplierPayment, payment_id, "Payment")
    audit(db, user.shop_id, "supplier_payment", p.id, "delete_slip", payment_out(p), None, user.id)
    p.slip_data = p.slip_type = None
    db.commit()
    return {"ok": True}
