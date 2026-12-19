"""Sending SMS codes. The one place that talks to an SMS provider.

How it is switched on (environment variables, see .env.example):
  * FK_SMS_PROVIDER=sparrow (+ FK_SMS_TOKEN, FK_SMS_SENDER)       real SMS through Sparrow SMS
  * FK_SMS_PROVIDER=http    (+ FK_SMS_URL, FK_SMS_FIELDS, ...)     real SMS through any HTTP API
  * FK_OTP_DEV_CODE=123456                                         no SMS: this fixed code is accepted (first users only)

A configured provider always wins: if both are set, the fixed code is ignored. So the day the provider keys are
added, real codes start and the fixed code stops working, even if the variable is still there.
"""

import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request

from .config import settings

log = logging.getLogger("hisab.sms")

SPARROW_URL = "https://api.sparrowsms.com/v2/sms/"
_E164_NP = re.compile(r"^\+9779[678]\d{8}$")


class SmsError(Exception):
    """The provider did not accept the message. The text is safe to log (it never holds a key)."""


def mask(mobile: str) -> str:
    """+97798XXXXXX12, for logs."""
    return mobile[:6] + "X" * max(len(mobile) - 8, 0) + mobile[-2:] if len(mobile) > 8 else "XXXX"


def provider_name() -> str:
    return (settings.sms_provider or "").strip().lower()


def provider_configured() -> bool:
    p = provider_name()
    if p == "sparrow":
        return bool(settings.sms_token.strip() and settings.sms_sender.strip())
    if p == "http":
        return bool(settings.sms_url.strip() and settings.sms_fields.strip())
    return False


def dev_code() -> str | None:
    """The fixed code, only when it is valid and no real provider is configured."""
    code = (settings.otp_dev_code or "").strip()
    if not code or provider_configured():
        return None
    if not re.fullmatch(r"\d{6}", code):
        log.error("FK_OTP_DEV_CODE must be exactly 6 digits; it is being ignored.")
        return None
    return code


def mode() -> str:
    """provider | dev | off"""
    if provider_configured():
        return "provider"
    return "dev" if dev_code() else "off"


def ready() -> bool:
    return mode() != "off"


def startup_report() -> None:
    """One clear line in the log at start, so a wrong setup is seen at once."""
    m = mode()
    if provider_name() and not provider_configured():
        log.error("FK_SMS_PROVIDER=%s is set but its keys are missing: codes cannot be sent.", provider_name())
    if m == "provider":
        log.info("SMS: real codes through %s.", provider_name())
        if (settings.otp_dev_code or "").strip():
            log.warning("FK_OTP_DEV_CODE is still set but ignored because an SMS provider is configured. Delete it.")
    elif m == "dev":
        log.warning("SMS: FIXED TEST CODE is on. Nobody receives an SMS, and anyone who knows the code can sign up. "
                    "Use it for your first users only, then set FK_SMS_PROVIDER and delete FK_OTP_DEV_CODE.")
    else:
        log.warning("SMS: not configured. Sign-up and SMS password reset are off.")
    if settings.mobile_signup and m == "off":
        log.error("FK_MOBILE_SIGNUP=1 but SMS is not configured: sign-up stays closed.")


def _to(mobile: str) -> dict[str, str]:
    """The number in the shapes providers ask for. mobile is +9779XXXXXXXXX."""
    if not _E164_NP.match(mobile):
        raise SmsError("Not a Nepal mobile number")
    local = mobile[4:]
    return {"local": local, "intl": mobile[1:], "plus": mobile}


def _post(url: str, data: bytes | None, headers: dict[str, str], method: str) -> tuple[int, str]:
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=settings.sms_timeout) as r:  # noqa: S310 (https URL from our own config)
            return r.status, r.read(4000).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:  # provider answered with an error status; its body says why
        return e.code, e.read(4000).decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise SmsError(f"could not reach the SMS provider: {e}") from None


def _json(body: str) -> dict:
    try:
        v = json.loads(body)
        return v if isinstance(v, dict) else {}
    except ValueError:
        return {}


def _send_sparrow(mobile: str, text: str) -> None:
    to = _to(mobile)["local"]
    data = urllib.parse.urlencode({"token": settings.sms_token.strip(), "from": settings.sms_sender.strip(), "to": to, "text": text}).encode()
    status, body = _post(settings.sms_url.strip() or SPARROW_URL, data, {"Content-Type": "application/x-www-form-urlencoded"}, "POST")
    j = _json(body)
    code = j.get("response_code")
    # Success is HTTP 200 with response_code 200. Failures come as HTTP 403 with a code (1002 invalid token,
    # 1008 invalid sender, 1013 insufficient credits, 1001 IP not allowed, ...).
    if status == 200 and code in (200, None):
        return
    raise SmsError(f"Sparrow answered {status} / code {code}: {str(j.get('response') or body)[:200]}")


def _fill(value, values: dict[str, str]):
    if isinstance(value, str):
        for k, v in values.items():
            value = value.replace("{" + k + "}", v)
        return value
    if isinstance(value, dict):
        return {k: _fill(v, values) for k, v in value.items()}
    if isinstance(value, list):
        return [_fill(v, values) for v in value]
    return value


def _send_http(mobile: str, text: str) -> None:
    to = _to(mobile)
    fmt = {"local": to["local"], "intl": to["intl"], "plus": to["plus"]}.get((settings.sms_to_format or "local").lower(), to["local"])
    values = {"to": fmt, "to_local": to["local"], "text": text, "sender": settings.sms_sender.strip(), "token": settings.sms_token.strip()}
    try:
        fields = _fill(json.loads(settings.sms_fields), values)
        headers = _fill(json.loads(settings.sms_headers), values) if settings.sms_headers.strip() else {}
    except ValueError:
        raise SmsError("FK_SMS_FIELDS / FK_SMS_HEADERS is not valid JSON") from None
    if not isinstance(fields, dict) or not isinstance(headers, dict):
        raise SmsError("FK_SMS_FIELDS and FK_SMS_HEADERS must be JSON objects")
    method = (settings.sms_method or "POST").upper()
    url = settings.sms_url.strip()
    if method == "GET":
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(fields)
        data = None
    elif (settings.sms_body_format or "form").lower() == "json":
        data = json.dumps(fields).encode()
        headers = {"Content-Type": "application/json", **headers}
    else:
        data = urllib.parse.urlencode({k: str(v) for k, v in fields.items()}).encode()
        headers = {"Content-Type": "application/x-www-form-urlencoded", **headers}
    status, body = _post(url, data, headers, method)
    if not 200 <= status < 300:
        raise SmsError(f"provider answered {status}: {body[:200]}")
    if settings.sms_success_match and settings.sms_success_match not in body:
        raise SmsError(f"provider answered {status} without the expected text: {body[:200]}")


def send_sms(mobile: str, text: str) -> None:
    """Sends one message through the configured provider. Raises SmsError when it was not accepted."""
    p = provider_name()
    if not provider_configured():
        raise SmsError("no SMS provider is configured")
    if p == "sparrow":
        _send_sparrow(mobile, text)
    else:
        _send_http(mobile, text)
    log.info("SMS sent to %s through %s", mask(mobile), p)
