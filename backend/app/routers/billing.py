"""What a shop owner sees about the plan, and the "I paid" form.

There is no card or wallet integration. The owner pays the platform's eSewa / Khalti / bank account by hand, then
sends the reference here. The admin checks the money arrived and confirms, which extends the shop. A claim never
changes access by itself, and its amount comes from the server's price list, not from the browser.
"""

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import user_even_if_expired
from ..emailer import send_email
from ..models import PaymentClaim, Shop, SubscriptionPayment, User
from ..ratelimit import limiter, too_many
from ..subscription import PLAN_DAYS, all_settings, subscription_payload
from ..timeutil import aware, utcnow

router = APIRouter(prefix="/billing", tags=["billing"])

MODES = {"esewa", "khalti", "bank", "other"}


def _owner(user: User = Depends(user_even_if_expired)) -> User:
    if user.role != "owner":
        raise HTTPException(403, "Only the shop owner can manage the plan")
    return user


def _claim(c: PaymentClaim) -> dict:
    return {
        "id": str(c.id),
        "plan": c.plan,
        "amount": str(Decimal(c.amount).quantize(Decimal("0.01"))),
        "mode": c.mode,
        "reference": c.reference,
        "status": c.status,
        "created_at": aware(c.created_at).isoformat(),
        "decision_note": c.decision_note if c.status == "rejected" else None,
    }


@router.get("")
def overview(user: User = Depends(_owner), db: Session = Depends(get_db)):
    shop = db.get(Shop, user.shop_id)
    conf = all_settings(db)
    plans = [
        {"id": "monthly", "days": PLAN_DAYS["monthly"], "price": conf["price_monthly"]},
        {"id": "yearly", "days": PLAN_DAYS["yearly"], "price": conf["price_yearly"]},
    ]
    return {
        "subscription": subscription_payload(shop),
        "plans": [p for p in plans if p["price"] > 0],
        "pay_info": conf["pay_info"],
        "claims": [
            _claim(c)
            for c in db.scalars(
                select(PaymentClaim).where(PaymentClaim.shop_id == shop.id).order_by(PaymentClaim.created_at.desc()).limit(20)
            )
        ],
        "payments": [
            {
                "id": str(p.id),
                "amount": str(p.amount),
                "mode": p.mode,
                "paid_on": p.paid_on.isoformat(),
                "extended_to": aware(p.extended_to).isoformat() if p.extended_to else None,
            }
            for p in db.scalars(
                select(SubscriptionPayment).where(SubscriptionPayment.shop_id == shop.id).order_by(SubscriptionPayment.paid_on.desc())
            )
        ],
    }


class ClaimIn(BaseModel):
    plan: str = Field(pattern="^(monthly|yearly)$")
    mode: str
    reference: str = Field(min_length=3, max_length=80)
    note: str | None = Field(default=None, max_length=300)


@router.post("/claims", status_code=201)
def make_claim(body: ClaimIn, request: Request, user: User = Depends(_owner), db: Session = Depends(get_db)):
    if body.mode not in MODES:
        raise HTTPException(422, "Choose how you paid")
    key = f"claim:{user.shop_id}"
    if limiter.blocked(key, 6, 3600):
        raise too_many("Too many payment notes. Please wait, or contact Hisab on WhatsApp.")
    price = all_settings(db)["price_monthly" if body.plan == "monthly" else "price_yearly"]
    if price <= 0:
        raise HTTPException(409, "The price is not set yet. Please contact Hisab.")
    ref = body.reference.strip()
    same = db.scalar(
        select(func.count()).select_from(PaymentClaim).where(PaymentClaim.shop_id == user.shop_id, PaymentClaim.reference == ref)
    )
    if same:
        raise HTTPException(409, "You already sent this reference.")
    c = PaymentClaim(
        shop_id=user.shop_id,
        user_id=user.id,
        plan=body.plan,
        amount=price,
        mode=body.mode,
        reference=ref,
        note=(body.note or "").strip() or None,
    )
    db.add(c)
    db.commit()
    limiter.add(key, 3600)
    shop = db.get(Shop, user.shop_id)
    if settings.admin_notify_email:
        try:
            send_email(
                settings.admin_notify_email,
                f"Hisab: payment note from {shop.name}",
                f"{shop.name} says they paid Rs {price} ({body.plan}) by {body.mode}, reference {ref}.\nOpen the admin page, Payments, to check and confirm.\n",
            )
        except Exception:
            pass  # the note is saved; the email is only a nudge
    return _claim(c)
