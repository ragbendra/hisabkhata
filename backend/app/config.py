from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_db_url(url: str) -> str:
    """Name the PostgreSQL driver explicitly. Without it SQLAlchemy 2.1 picks psycopg 3, while this app
    ships psycopg2, so a plain postgresql:// URL (what Neon and Render hand out) would fail to start."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix):]
    return url


class Settings(BaseSettings):
    """All settings come from environment variables prefixed with FK_."""

    model_config = SettingsConfigDict(env_prefix="FK_", env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./dev.db"

    @field_validator("admin_path")
    @classmethod
    def _admin_path(cls, v: str) -> str:
        import re

        v = (v or "admin").strip().strip("/")
        if not re.fullmatch(r"[A-Za-z0-9_-]{3,64}", v):
            raise ValueError("FK_ADMIN_PATH must be 3-64 letters, digits, - or _")
        return v

    @field_validator("database_url")
    @classmethod
    def _driver(cls, v: str) -> str:
        return normalize_db_url(v)

    # Set true in production (HTTPS only).
    cookie_secure: bool = False
    cookie_name: str = "fk_session"
    session_days: int = 30
    reset_minutes: int = 60
    # Printed under the shop name on PDF bills, e.g. "Main Road, Biratnagar · Ph 98XXXXXXXX · PAN 123456789".
    bill_address: str = ""  # fallback only
    brand_url: str = "https://hisabkhata-c6nn.onrender.com"
    # Used in password-reset links.
    app_base_url: str = "http://localhost:5173"
    # Platform admin (the person who runs Hisab). The admin page is at /admin.
    admin_cookie_name: str = "fk_admin"
    # Where the admin page lives. Change it to a long random slug (letters, digits, - and _) and /admin
    # then shows the ordinary shop sign-in like any unknown address. See docs/admin-access.md.
    admin_path: str = "admin"
    # Comma-separated IPs allowed to reach the admin page and /api/admin/*. Empty = anyone (still needs the password).
    admin_allowed_ips: str = ""
    admin_session_hours: int = 12
    # If set, a short email is sent here whenever someone asks for access.
    admin_notify_email: str = ""
    # Shown to shop owners (plan page, expired notice, terms, privacy) so they can reach you.
    support_email: str = "raghabendrashah.dev@gmail.com"
    support_whatsapp: str = "+9779861568555"
    # Comma-separated list of allowed browser origins (only needed if the frontend is on another origin).
    cors_origins: str = ""

    # Email (SMTP). If smtp_host is empty, emails are logged instead of sent.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "Hisab <no-reply@example.com>"

    # Open sign-up with the mobile number. Off unless FK_MOBILE_SIGNUP=1.
    mobile_signup: bool = False
    # Testing / first users only: when set (6 digits) and NO SMS provider is configured, this code is accepted
    # instead of a real SMS code, and no SMS is sent. It is ignored as soon as an SMS provider is configured.
    # Delete it once the provider works.
    otp_dev_code: str = ""
    otp_minutes: int = 10

    # SMS provider. Set FK_SMS_PROVIDER and its keys, and real codes are sent. Nothing else needs to change.
    #   sparrow : Sparrow SMS (Nepal). Needs FK_SMS_TOKEN and FK_SMS_SENDER (the identity Sparrow gave you).
    #   http    : any provider with a plain HTTP API. Needs FK_SMS_URL and FK_SMS_FIELDS (see .env.example).
    sms_provider: str = ""
    sms_token: str = ""
    sms_sender: str = ""
    sms_url: str = ""  # sparrow: optional override. http: required
    sms_method: str = "POST"  # http provider: POST or GET
    sms_body_format: str = "form"  # http provider: form | json (ignored for GET: fields go in the query string)
    sms_fields: str = ""  # http provider: JSON object of fields. {to}, {to_local}, {text}, {sender}, {token} are filled in
    sms_headers: str = ""  # http provider: JSON object of extra headers, e.g. {"Authorization": "Bearer {token}"}
    sms_to_format: str = "local"  # http provider: local = 98XXXXXXXX | intl = 97798XXXXXXXX | plus = +97798XXXXXXXX
    sms_success_match: str = ""  # http provider: text that must appear in the reply for it to count as sent
    sms_timeout: int = 8
    # Most SMS codes sent in 24 hours, all numbers together. Stops a bot from running up the SMS bill.
    sms_daily_cap: int = 300

    # Where the client address comes from, for rate limits and the security log.
    # Render (and most hosts) append to a client-supplied X-Forwarded-For instead of replacing it, so the first
    # entry can be faked. CF-Connecting-IP is set by Cloudflare, which Render sits behind, and cannot be faked.
    # Set FK_CLIENT_IP_HEADER= (empty) if your host is not behind Cloudflare; then the Nth entry from the RIGHT
    # of X-Forwarded-For is used (FK_PROXY_HOPS=1 means the address the nearest proxy saw).
    client_ip_header: str = "cf-connecting-ip"
    proxy_hops: int = 1

    # Backups
    backup_dir: str = "./backups"
    backup_keep_days: int = 30
    # Off-site copy (S3-compatible object storage at a different provider/region).
    offsite_bucket: str = ""
    offsite_endpoint_url: str = ""
    offsite_access_key: str = ""
    offsite_secret_key: str = ""
    offsite_prefix: str = "fruit-khata/"


settings = Settings()
