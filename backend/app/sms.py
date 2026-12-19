import logging

log = logging.getLogger("hisab.sms")


def send_sms(mobile: str, text: str) -> None:
    """The one place that talks to an SMS provider. No provider is connected yet, so the message is only
    logged. When a provider is chosen, send the request here and nothing else needs to change."""
    log.warning("No SMS provider connected; message to %s not sent: %s", mobile, text)
