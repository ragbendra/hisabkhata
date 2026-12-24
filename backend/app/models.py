"""Data model (requirements section 6). Primary keys are UUIDs created by the phone that creates the record.

Two small additions beyond section 6, needed by FR-1: `sessions` and `password_resets`.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import expression

from .db import Base
from .timeutil import UTC, utcnow


class UTCDateTime(TypeDecorator):
    """Always timezone-aware UTC, also on SQLite (used in tests) which drops tzinfo."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.astimezone(UTC)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


Money = Numeric(14, 2)
UUIDPK = Uuid(as_uuid=True)


def pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUIDPK, primary_key=True, default=uuid.uuid4)


class Shop(Base):
    __tablename__ = "shops"
    id: Mapped[uuid.UUID] = pk()
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(60), nullable=True)
    trade: Mapped[str | None] = mapped_column(String(20), nullable=True)  # what the shop sells, from sign-up
    date_system: Mapped[str] = mapped_column(String(2), default="bs", server_default="bs")
    track_crates: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false())
    next_bill_no: Mapped[int] = mapped_column(Integer, default=1)
    backup_email_day: Mapped[int] = mapped_column(Integer, default=0)  # 0=Sunday .. 6=Saturday
    backup_email_time: Mapped[str] = mapped_column(String(5), default="20:00")  # Nepal time HH:MM
    last_weekly_email_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Subscription (managed from the platform admin page). active | trial | suspended.
    # access_until is the end of the trial or of the paid period; empty means no limit.
    status: Mapped[str] = mapped_column(String(10), default="active", server_default="active")
    access_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    admin_notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    created_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True, default=utcnow)
    # "<access_until iso>:soon|ended": the last reminder email sent for this period, so none is sent twice.
    reminder_key: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # Set when the owner asked to delete the shop; the shop is removed DELETE_GRACE_DAYS later unless cancelled.
    deletion_requested_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    login: Mapped[str] = mapped_column(String(200), unique=True)  # owner: email, helper: short name
    mobile: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)  # +977XXXXXXXXXX, optional second login
    # Optional second login and the address for backups and reset links. Always lower case. It only counts once
    # confirmed (email_verified_at), except the owner address a shop was invited with, which was confirmed by the invite.
    email: Mapped[str | None] = mapped_column(String(200), unique=True, nullable=True)
    email_verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(300))
    role: Mapped[str] = mapped_column(String(10))  # owner | helper
    disabled_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    # one owner per shop, enforced by the database itself
    __table_args__ = (
        Index("uq_one_owner_per_shop", "shop_id", unique=True, postgresql_where=text("role = 'owner'"), sqlite_where=text("role = 'owner'")),
    )


class UserSession(Base):
    __tablename__ = "sessions"
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    # one row = one signed-in device. last_seen_at drives the 7-day idle sign-out.
    last_seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)


class PasswordReset(Base):
    __tablename__ = "password_resets"
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class EmailVerification(Base):
    """A link sent to an address an owner wants to add. Opening it confirms the address."""

    __tablename__ = "email_verifications"
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    email: Mapped[str] = mapped_column(String(200))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class RateHit(Base):
    """One counted attempt for the rate limiter (app/ratelimit.py). In the database, so all workers and restarts share it."""

    __tablename__ = "rate_hits"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(200))
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    __table_args__ = (Index("ix_rate_hits_key_at", "key", "at"),)


class OtpCode(Base):
    """A code sent by SMS (sign-up, password reset, adding a mobile number). After the right sign-up code it also holds a one-time token for the next steps."""

    __tablename__ = "otp_codes"
    id: Mapped[uuid.UUID] = pk()
    mobile: Mapped[str] = mapped_column(String(20), index=True)
    purpose: Mapped[str] = mapped_column(String(10), default="signup", server_default="signup")  # signup | reset | mobile
    code_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    token_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    consumed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    name: Mapped[str] = mapped_column(String(200))
    other_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    next_collection_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    merged_into_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)
    possible_duplicate_of: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    __table_args__ = (Index("ix_customers_shop_name", "shop_id", "name"),)


class Opening(Base):
    __tablename__ = "openings"
    id: Mapped[uuid.UUID] = pk()
    customer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("customers.id"), index=True)
    amount: Mapped[Decimal] = mapped_column(Money)  # may be negative (customer already paid ahead)
    as_of_date: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)


class FruitName(Base):
    __tablename__ = "fruit_names"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    last_rate: Mapped[Decimal | None] = mapped_column(Money, nullable=True)
    last_used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class Sale(Base):
    __tablename__ = "sales"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    customer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("customers.id"))
    bill_no: Mapped[str | None] = mapped_column(String(40), nullable=True)
    bill_date: Mapped[date] = mapped_column(Date)
    total: Mapped[Decimal] = mapped_column(Money)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    created_by: Mapped[uuid.UUID] = mapped_column(UUIDPK)
    server_received_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    voided_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    void_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)

    lines: Mapped[list["SaleLine"]] = relationship(
        back_populates="sale", cascade="all, delete-orphan", order_by="SaleLine.position"
    )

    __table_args__ = (Index("ix_sales_shop_customer_date", "shop_id", "customer_id", "bill_date"),)


class SaleLine(Base):
    __tablename__ = "sale_lines"
    id: Mapped[uuid.UUID] = pk()
    sale_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sales.id"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    fruit_name: Mapped[str] = mapped_column(String(120))
    crates: Mapped[int | None] = mapped_column(Integer, nullable=True)
    kg: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    rate: Mapped[Decimal] = mapped_column(Money)
    amount: Mapped[Decimal] = mapped_column(Money)

    sale: Mapped[Sale] = relationship(back_populates="lines")


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    customer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("customers.id"))
    kind: Mapped[str] = mapped_column(String(10), default="payment")  # payment | discount | crates
    amount: Mapped[Decimal] = mapped_column(Money)
    mode: Mapped[str] = mapped_column(String(10), default="cash")  # cash|esewa|khalti|bank|other
    crates_in: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # handed back; negative = lent out
    paid_at: Mapped[datetime] = mapped_column(UTCDateTime)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    created_by: Mapped[uuid.UUID] = mapped_column(UUIDPK)
    server_received_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    voided_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    void_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)

    __table_args__ = (Index("ix_payments_shop_customer_paid", "shop_id", "customer_id", "paid_at"),)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(UUIDPK, index=True)
    entity: Mapped[str] = mapped_column(String(30))
    entity_id: Mapped[uuid.UUID] = mapped_column(UUIDPK, index=True)
    action: Mapped[str] = mapped_column(String(30))  # edit | void | undo | merge | archive | ...
    before_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    after_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class BackupRun(Base):
    __tablename__ = "backup_runs"
    id: Mapped[uuid.UUID] = pk()
    kind: Mapped[str] = mapped_column(String(10))  # database | off-site | email
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)


# ---------------------------------------------------------------- platform admin (the person who runs Hisab)


class PlatformAdmin(Base):
    """Separate from `users` on purpose: a shop owner can never become an admin through a role bug."""

    __tablename__ = "platform_admins"
    id: Mapped[uuid.UUID] = pk()
    email: Mapped[str] = mapped_column(String(200), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(300))
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)  # set once two-step sign-in is on
    totp_pending: Mapped[str | None] = mapped_column(String(64), nullable=True)  # secret shown but not yet confirmed
    disabled_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class AdminSession(Base):
    __tablename__ = "admin_sessions"
    id: Mapped[uuid.UUID] = pk()
    admin_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("platform_admins.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)


class SmsLog(Base):
    """One line per SMS the server tried to send. The number is stored masked, and the message text never."""

    __tablename__ = "sms_log"
    id: Mapped[uuid.UUID] = pk()
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    purpose: Mapped[str] = mapped_column(String(20))
    mobile_masked: Mapped[str] = mapped_column(String(30))
    provider: Mapped[str] = mapped_column(String(20))
    ok: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(String(200), nullable=True)


class PlatformSetting(Base):
    """Small key/value table so trial length and similar can be changed without a deploy."""

    __tablename__ = "platform_settings"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))


class AccessRequest(Base):
    """Someone asked for access through the public form. Creates no login and no shop."""

    __tablename__ = "access_requests"
    id: Mapped[uuid.UUID] = pk()
    shop_name: Mapped[str] = mapped_column(String(200))
    owner_name: Mapped[str] = mapped_column(String(120))
    contact: Mapped[str] = mapped_column(String(200))  # phone or email
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="new")  # new | approved | rejected
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    handled_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    __table_args__ = (Index("ix_access_requests_status", "status", "created_at"),)


class Invite(Base):
    """One-time link that lets one person create their shop. Only the hash of the token is stored."""

    __tablename__ = "invites"
    id: Mapped[uuid.UUID] = pk()
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    shop_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    owner_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    trial_days: Mapped[int] = mapped_column(Integer, default=14)
    request_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    shop_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)  # the shop it created


class Feedback(Base):
    """A question, problem or idea sent from inside the app by a shop user. Read by the platform admin."""

    __tablename__ = "feedback"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(10))  # problem | question | idea
    message: Mapped[str] = mapped_column(String(2000))
    contact: Mapped[str | None] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="new", server_default="new")  # new | handled
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    handled_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    __table_args__ = (Index("ix_feedback_status", "status", "created_at"),)


class SubscriptionPayment(Base):
    """A fee paid by a shop to the platform, recorded by hand by the admin."""

    __tablename__ = "subscription_payments"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    amount: Mapped[Decimal] = mapped_column(Money)
    mode: Mapped[str] = mapped_column(String(10), default="esewa")  # cash|esewa|khalti|bank|other
    paid_on: Mapped[date] = mapped_column(Date)
    extended_to: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class PaymentClaim(Base):
    """A shop owner says "I paid". It does nothing until the admin checks the money arrived and confirms it."""

    __tablename__ = "payment_claims"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)
    plan: Mapped[str] = mapped_column(String(10))  # monthly | yearly
    amount: Mapped[Decimal] = mapped_column(Money)  # the price at the time, taken from the server, never from the browser
    mode: Mapped[str] = mapped_column(String(10))  # esewa | khalti | bank | other
    reference: Mapped[str] = mapped_column(String(80))  # transaction id or last digits the owner typed
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="pending", server_default="pending")  # pending | confirmed | rejected
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    decision_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    payment_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)


class SecurityEvent(Base):
    """Who signed in or tried to, from where. Kept 90 days, then deleted. Read by the platform admin."""

    __tablename__ = "security_events"
    id: Mapped[uuid.UUID] = pk()
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    # login_ok | login_failed | device_limit | device_signout | export_full
    kind: Mapped[str] = mapped_column(String(20))
    shop_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True, index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True, index=True)
    login: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    detail: Mapped[str | None] = mapped_column(String(300), nullable=True)


class SecurityFlag(Base):
    """Something worth a look, found by app/security_log.py. The admin marks it reviewed. Never blocks anyone."""

    __tablename__ = "security_flags"
    id: Mapped[uuid.UUID] = pk()
    key: Mapped[str] = mapped_column(String(200), unique=True)  # the same finding is not flagged twice
    kind: Mapped[str] = mapped_column(String(20))
    severity: Mapped[str] = mapped_column(String(10), default="warning")  # info | warning | high
    shop_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True, index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUIDPK, nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    detail: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


# ---------------------------------------------------------------- suppliers (money the shop owes; never part of the customer ledger)


class Supplier(Base):
    __tablename__ = "supplier"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    __table_args__ = (Index("ix_supplier_shop", "shop_id"),)


class SupplierBill(Base):
    """A photo-only bill has no supplier and no items yet ("Needs details")."""

    __tablename__ = "supplier_bill"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("supplier.id"), nullable=True)
    bill_date: Mapped[date] = mapped_column(Date)
    transport: Mapped[Decimal] = mapped_column(Money)
    labour: Mapped[Decimal] = mapped_column(Money)
    crates: Mapped[int] = mapped_column(Integer)  # crates received from the supplier
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    created_by: Mapped[uuid.UUID] = mapped_column(UUIDPK)

    items: Mapped[list["SupplierBillItem"]] = relationship(cascade="all, delete-orphan", order_by="SupplierBillItem.position")

    __table_args__ = (Index("ix_supplier_bill_shop_supplier", "shop_id", "supplier_id"),)


class SupplierBillItem(Base):
    __tablename__ = "supplier_bill_item"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    bill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("supplier_bill.id"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    fruit_name: Mapped[str] = mapped_column(String(120))
    qty: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    unit: Mapped[str] = mapped_column(String(10))  # kg | crate
    rate: Mapped[Decimal] = mapped_column(Money)
    amount: Mapped[Decimal] = mapped_column(Money)


class BillPhoto(Base):
    __tablename__ = "bill_photo"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    bill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("supplier_bill.id"))
    page: Mapped[int] = mapped_column(Integer)  # 1..5
    content_type: Mapped[str] = mapped_column(String(20))
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)  # read only when the photo itself is asked for
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    __table_args__ = (UniqueConstraint("bill_id", "page", name="uq_bill_photo_page"), Index("ix_bill_photo_shop", "shop_id"))


class SupplierPayment(Base):
    __tablename__ = "supplier_payment"
    id: Mapped[uuid.UUID] = pk()
    shop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shops.id"))
    supplier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("supplier.id"))
    bill_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("supplier_bill.id"), nullable=True)  # "paid now" with a bill
    amount: Mapped[Decimal] = mapped_column(Money)
    mode: Mapped[str] = mapped_column(String(10))  # cash|esewa|khalti|bank|other
    paid_on: Mapped[date] = mapped_column(Date)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    slip_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    slip_data: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, deferred=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    created_by: Mapped[uuid.UUID] = mapped_column(UUIDPK)

    __table_args__ = (Index("ix_supplier_payment_shop_supplier", "shop_id", "supplier_id"),)
