import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import APIRouter, Depends, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import sms
from .config import settings
from .deps import admin_ip_allowed
from .db import get_db
from .jobs import run_daily_tasks, run_weekly_email
from .routers import (
    admin,
    admin_security,
    auth,
    bills,
    corrections,
    customers,
    entries,
    export,
    feedback,
    fruit_names,
    khata,
    public,
    reports,
    signup,
    sms_reset,
    suppliers,
    account,
    account_delete,
    billing,
)
from .routers import settings as settings_router
from .routers import users

log = logging.getLogger("hisab.scheduler")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Starts the weekly-email check inside the app, so no separate cron service is needed.

    The job only sends when the owner's chosen day and time has passed and nothing was sent today
    (see run_weekly_email), so running it every 15 minutes is safe. Set FK_RUN_SCHEDULER=0 to turn it
    off, for example when a separate cron job is used instead or on a second instance.
    """
    scheduler = None
    sms.startup_report()
    if os.environ.get("FK_RUN_SCHEDULER", "1") != "0":
        scheduler = BackgroundScheduler(timezone="UTC")
        scheduler.add_job(
            run_weekly_email,
            "interval",
            minutes=15,
            id="weekly_email",
            max_instances=1,  # never two runs at once
            coalesce=True,  # after a sleep, run once, not once per missed slot
            misfire_grace_time=3600,
        )
        scheduler.add_job(
            run_daily_tasks,
            "interval",
            minutes=60,
            id="daily_tasks",
            max_instances=1,
            coalesce=True,
            misfire_grace_time=3600,
        )
        scheduler.start()
        log.info("Scheduler started: weekly email check every 15 minutes, reminders hourly")
    try:
        yield
    finally:
        if scheduler is not None:
            scheduler.shutdown(wait=False)


app = FastAPI(title="Hisab", version="1.0.0", lifespan=lifespan)

if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.add_middleware(GZipMiddleware, minimum_size=1000)


@app.middleware("http")
async def require_app_header(request: Request, call_next):
    """CSRF guard: browsers cannot add this header cross-site without a CORS preflight."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path.startswith("/api"):
        if request.headers.get("x-requested-with") != "fruit-khata":
            return JSONResponse({"detail": "Missing X-Requested-With header"}, status_code=403)
    return await call_next(request)


api = APIRouter(prefix="/api")
for module in (
    auth, users, entries, customers, corrections, fruit_names, khata, reports, settings_router, export,
    bills, admin, admin_security, public, feedback, signup, sms_reset, account, account_delete, billing,
    suppliers,
):
    api.include_router(module.router)


@api.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"ok": True, "db": True}
    except Exception as e:
        return JSONResponse(
            {"ok": False, "db": False, "error": str(e)},
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


app.include_router(api)

# Optional: serve the built frontend (frontend/dist) from the same server.
class _HashedAssets(StaticFiles):
    """Vite names these files by content hash, so browsers may keep them for a year."""

    async def get_response(self, path, scope):
        resp = await super().get_response(path, scope)
        if resp.status_code == 200:
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp


_NO_CACHE = {"Cache-Control": "no-cache"}  # index.html, sw.js, manifest: always revalidate so updates are seen
_static = Path(os.environ.get("FK_STATIC_DIR", Path(__file__).resolve().parents[2] / "frontend" / "dist"))
if _static.is_dir():
    app.mount("/assets", _HashedAssets(directory=_static / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str, request: Request):
        if path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = (_static / path).resolve()
        if path and candidate.is_file() and _static.resolve() in candidate.parents:
            return FileResponse(candidate, headers=_NO_CACHE)
        index = _static / "index.html"
        if path.split("/")[0] == settings.admin_path:
            if admin_ip_allowed(request):
                # Only this address carries the marker that makes the app open the admin screens.
                html = index.read_text(encoding="utf-8").replace("</head>", '<meta name="hisab-admin" content="1"></head>', 1)
                return HTMLResponse(html, headers={"Cache-Control": "no-store"})
        return FileResponse(index, headers=_NO_CACHE)
