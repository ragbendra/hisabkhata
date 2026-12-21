"""Scheduled jobs (FR-36 to FR-38). Run them from cron or the host's scheduler:

    python -m app.jobs backup         # once a day: pg_dump, prune after 30 days, copy off-site
    python -m app.jobs weekly-email   # every 15 minutes: sends the workbook when the owner's day/time arrives
    python -m app.jobs verify-restore --restored-url postgresql://...   # compares balances with the live database
"""

import argparse
import logging
import shutil
import subprocess
import sys
import time
from datetime import timedelta
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from .config import normalize_db_url, settings
from .db import SessionLocal
from .emailer import send_email
from .export import build_workbook
from .ledger import bulk_state
from .identity import contact_email
from .models import BackupRun, Customer, Shop, User
from .timeutil import NPT, utcnow

log = logging.getLogger("fruit_khata.jobs")
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _owners(db: Session) -> list[User]:
    return list(db.scalars(select(User).where(User.role == "owner", User.disabled_at.is_(None))))


def warn_owners(db: Session, subject: str, text: str) -> None:
    for o in _owners(db):
        to = contact_email(o)
        if to is None:
            continue  # a mobile-only owner has no email to warn
        try:
            send_email(to, f"Hisab warning: {subject}", text)
        except Exception:  # a failing warning must not hide the original failure
            log.exception("Could not send warning email to %s", to)


def _record(db: Session, kind: str, ok: bool, detail: str, started) -> None:
    db.add(BackupRun(kind=kind, started_at=started, finished_at=utcnow(), ok=ok, detail=detail[:2000]))
    db.commit()


def _dump(target: Path) -> None:
    url = make_url(settings.database_url)
    if url.get_backend_name() == "sqlite":  # development only
        shutil.copy(url.database, target)
        return
    pg_url = url.set(drivername="postgresql").render_as_string(hide_password=False)
    subprocess.run(["pg_dump", "--format=custom", "--no-owner", "--file", str(target), pg_url], check=True, timeout=1800)


def _upload_offsite(path: Path) -> None:
    import boto3

    s3 = boto3.client(
        "s3",
        endpoint_url=settings.offsite_endpoint_url or None,
        aws_access_key_id=settings.offsite_access_key or None,
        aws_secret_access_key=settings.offsite_secret_key or None,
    )
    s3.upload_file(str(path), settings.offsite_bucket, settings.offsite_prefix + path.name)
    # keep 30 days off-site as well
    cutoff = utcnow() - timedelta(days=settings.backup_keep_days)
    listing = s3.list_objects_v2(Bucket=settings.offsite_bucket, Prefix=settings.offsite_prefix)
    for obj in listing.get("Contents", []):
        if obj["LastModified"] < cutoff:
            s3.delete_object(Bucket=settings.offsite_bucket, Key=obj["Key"])


def run_backup() -> bool:
    out_dir = Path(settings.backup_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = utcnow().strftime("%Y%m%d-%H%M%S")
    ok_all = True
    with SessionLocal() as db:
        started = utcnow()
        target = out_dir / f"fruit-khata-{stamp}.dump"
        try:
            _dump(target)
            _record(db, "database", True, str(target), started)
            cutoff = time.time() - settings.backup_keep_days * 86400
            for old in out_dir.glob("fruit-khata-*.dump"):
                if old.stat().st_mtime < cutoff:
                    old.unlink()
        except Exception as e:
            ok_all = False
            _record(db, "database", False, repr(e), started)
            warn_owners(db, "daily backup failed", f"The daily database backup failed:\n\n{e!r}")
            return False

        if settings.offsite_bucket:
            started = utcnow()
            try:
                _upload_offsite(target)
                _record(db, "off-site", True, target.name, started)
            except Exception as e:
                ok_all = False
                _record(db, "off-site", False, repr(e), started)
                warn_owners(db, "off-site backup copy failed", f"Copying the backup off-site failed:\n\n{e!r}")
    return ok_all


def run_weekly_email(force: bool = False) -> int:
    """Sends the workbook to each owner whose chosen day and time has arrived. Returns how many were sent."""
    sent = 0
    now = utcnow().astimezone(NPT)
    with SessionLocal() as db:
        for shop in db.scalars(select(Shop)):
            sunday_based_day = (now.weekday() + 1) % 7
            due = (
                sunday_based_day == shop.backup_email_day
                and f"{now:%H:%M}" >= shop.backup_email_time
                and shop.last_weekly_email_on != now.date()
            )
            if not (due or force):
                continue
            owner = db.scalar(select(User).where(User.shop_id == shop.id, User.role == "owner"))
            if owner is None:
                continue
            started = utcnow()
            target = contact_email(owner)
            if target is None:
                if force:
                    _record(db, "email", False, f"Shop {shop.name}: owner has no email address", started)
                continue
            try:
                if not settings.smtp_host:
                    raise RuntimeError("Email is not set up: FK_SMTP_HOST is empty")
                filename, data = build_workbook(db, shop.id)
                send_email(
                    target,
                    f"Hisab backup {now.date().isoformat()}",
                    "Attached is the full Hisab workbook (Balances, Sales, Payments).\n\n"
                    "This file is a complete snapshot. The newest file replaces the older ones, "
                    "and you can delete the older ones.\n",
                    attachments=[(filename, data, XLSX)],
                )
                shop.last_weekly_email_on = now.date()
                _record(db, "email", True, filename, started)
                sent += 1
            except Exception as e:
                _record(db, "email", False, repr(e), started)
                warn_owners(db, "weekly email failed", f"The weekly emailed copy failed:\n\n{e!r}")
    return sent


def verify_restore(restored_url: str) -> bool:
    """FR-36: the restore test passes only when every customer balance matches the live system."""
    other = sessionmaker(bind=create_engine(normalize_db_url(restored_url)))()
    mismatches = 0
    with SessionLocal() as live, other as restored:
        for shop in live.scalars(select(Shop)):
            a = bulk_state(live, shop.id)
            b = bulk_state(restored, shop.id)
            ids = {c.id for c in live.scalars(select(Customer).where(Customer.shop_id == shop.id))}
            rids = {c.id for c in restored.scalars(select(Customer).where(Customer.shop_id == shop.id))}
            if ids != rids:
                print(f"Customer lists differ: {len(ids ^ rids)} customers are in only one database")
                mismatches += 1
            for cid in ids & rids:
                x = a[cid].balance if cid in a else 0
                y = b[cid].balance if cid in b else 0
                if x != y:
                    print(f"Balance differs for {cid}: live {x}, restored {y}")
                    mismatches += 1
    print("PASS: every balance matches" if mismatches == 0 else f"FAIL: {mismatches} differences")
    return mismatches == 0


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    p = argparse.ArgumentParser(prog="app.jobs")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("backup")
    w = sub.add_parser("weekly-email")
    w.add_argument("--force", action="store_true", help="send now, regardless of the chosen day")
    v = sub.add_parser("verify-restore")
    v.add_argument("--restored-url", required=True)
    args = p.parse_args()

    if args.cmd == "backup":
        sys.exit(0 if run_backup() else 1)
    if args.cmd == "weekly-email":
        print(f"Sent {run_weekly_email(args.force)} email(s)")
    if args.cmd == "verify-restore":
        sys.exit(0 if verify_restore(args.restored_url) else 1)


if __name__ == "__main__":
    main()


# ---------------------------------------------------------------- trial and plan reminders

REMIND_DAYS = 3  # first reminder this long before access ends
ENDED_WINDOW_DAYS = 14  # an "ended" notice is only sent for periods that ended recently


def _owner_of(db: Session, shop: Shop) -> User | None:
    return db.scalar(select(User).where(User.shop_id == shop.id, User.role == "owner", User.disabled_at.is_(None)))


def _support_lines() -> str:
    return f"Questions? Email {settings.support_email} or WhatsApp {settings.support_whatsapp}."


def run_reminders(now=None) -> int:
    """Emails the owner once when access is about to end and once after it has. Returns how many were sent.

    shops.reminder_key remembers "<access_until>:soon|ended", so renewing (a new access_until) re-arms it
    and a restart never repeats a mail. An owner with no email gets nothing; the banner in the app is
    their reminder."""
    from .subscription import shop_state

    now = now or utcnow()
    sent = 0
    with SessionLocal() as db:
        for shop in db.scalars(select(Shop).where(Shop.access_until.is_not(None), Shop.status != "suspended")):
            if shop.deletion_requested_at is not None:
                continue  # asked to be deleted: no renewal mail
            until = shop.access_until if shop.access_until.tzinfo else shop.access_until.replace(tzinfo=now.tzinfo)
            left = until - now
            if left.total_seconds() >= 0 and left <= timedelta(days=REMIND_DAYS):
                kind = "soon"
            elif left.total_seconds() < 0 and -left <= timedelta(days=ENDED_WINDOW_DAYS) and shop_state(shop, now) == "expired":
                kind = "ended"
            else:
                continue
            key = f"{until.isoformat()}:{kind}"
            if shop.reminder_key == key:
                continue
            owner = _owner_of(db, shop)
            to = contact_email(owner) if owner else None
            if to is None:
                continue
            what = "trial" if shop.status == "trial" else "plan"
            when = until.astimezone(NPT).date().isoformat()
            link = f"{settings.app_base_url.rstrip('/')}/plan"
            if kind == "soon":
                subject = f"Your Hisab {what} ends on {when}"
                body = (
                    f"Hello {owner.name},\n\nYour Hisab {what} for {shop.name} ends on {when}. After that you can still "
                    f"look at your records and download them, but you cannot add new entries until you renew.\n\n"
                    f"Renew here: {link}\n\n{_support_lines()}\n"
                )
            else:
                subject = f"Your Hisab {what} has ended"
                body = (
                    f"Hello {owner.name},\n\nYour Hisab {what} for {shop.name} ended on {when}. Your records are safe and "
                    f"you can still open and download them. To add entries again, renew here: {link}\n\n{_support_lines()}\n"
                )
            try:
                send_email(to, subject, body)
            except Exception:
                log.exception("Could not send the %s reminder for shop %s", kind, shop.id)
                continue
            shop.reminder_key = key
            db.commit()
            sent += 1
    return sent


def run_daily_tasks() -> None:
    """Called hourly from the scheduler; each part is safe to repeat."""
    for fn in (run_reminders,):
        try:
            fn()
        except Exception:
            log.exception("%s failed", fn.__name__)
