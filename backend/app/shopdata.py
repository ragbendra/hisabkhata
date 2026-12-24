"""Removing a shop and everything that belongs to it. Only the platform admin does this; an owner can only
request it (routers/account_delete.py)."""

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .ledger import audit
from .models import (
    AuditLog,
    BillPhoto,
    Customer,
    EmailVerification,
    Feedback,
    FruitName,
    Invite,
    Opening,
    PasswordReset,
    Payment,
    PaymentClaim,
    Sale,
    SaleLine,
    SecurityEvent,
    SecurityFlag,
    Shop,
    SubscriptionPayment,
    Supplier,
    SupplierBill,
    SupplierBillItem,
    SupplierPayment,
    User,
    UserSession,
)

def delete_shop_data(db: Session, shop: Shop, action: str, by: str) -> str:
    """Deletes the shop and all its rows, then leaves one audit line with the name only. Commits. Returns the name."""
    name, sid = shop.name, shop.id
    sale_ids = select(Sale.id).where(Sale.shop_id == sid)
    cust_ids = select(Customer.id).where(Customer.shop_id == sid)
    user_ids = select(User.id).where(User.shop_id == sid)
    # children first, so no foreign key is ever left pointing at a deleted row
    db.execute(delete(SaleLine).where(SaleLine.sale_id.in_(sale_ids)))
    db.execute(delete(Opening).where(Opening.customer_id.in_(cust_ids)))
    db.execute(delete(EmailVerification).where(EmailVerification.user_id.in_(user_ids)))
    db.execute(delete(PasswordReset).where(PasswordReset.user_id.in_(user_ids)))
    db.execute(delete(UserSession).where(UserSession.user_id.in_(user_ids)))
    for model in (SupplierPayment, BillPhoto, SupplierBillItem, SupplierBill, Supplier):
        db.execute(delete(model).where(model.shop_id == sid))
    for model in (Feedback, Payment, Sale, Customer, FruitName, SubscriptionPayment, PaymentClaim, User, Invite, SecurityEvent, SecurityFlag, AuditLog):
        db.execute(delete(model).where(model.shop_id == sid))
    db.execute(delete(Shop).where(Shop.id == sid))
    # the only trace left is a line with the name and the date, written after the shop's own log was removed
    audit(db, sid, "shop", sid, action, {"name": name}, {"by": by}, None)
    db.commit()
    return name

