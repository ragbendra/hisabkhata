# Sign-up, SMS codes, login and rate limits: setup and operation

## 1. Switching on sign-up for your first users (no SMS provider yet)

Set on Render (Environment):

| Variable | Value |
|---|---|
| `FK_MOBILE_SIGNUP` | `1` |
| `FK_OTP_DEV_CODE` | the fixed 6-digit code you chose (exactly 6 digits, otherwise it is ignored and logged as an error) |

Behaviour in this mode:
- Nobody receives an SMS. The code you gave the user is accepted for their number.
- Sign-up works. **SMS password reset does not** (refused on purpose: a fixed code would let anyone who knows it take over any account). Owners reset by email link, or you use the admin panel reset link.
- Adding or changing a mobile number in Settings works with the same fixed code.
- Anyone who learns the code can create a shop. Create a shop per user only while you know all of them, and keep this phase short. Per-IP limit: 15 new shops per day.

## 2. Moving to a real SMS provider (the only change needed)

Set the provider variables and **delete `FK_OTP_DEV_CODE`**. (If you forget to delete it, it is ignored the moment a provider is configured, and a code equal to it is rejected. A warning is logged at start.)

### Sparrow SMS
```
FK_SMS_PROVIDER=sparrow
FK_SMS_TOKEN=<your Sparrow token>
FK_SMS_SENDER=<your approved sender identity>
```
Checked against docs.sparrowsms.com: `POST https://api.sparrowsms.com/v2/sms/` with form fields `token`, `from`, `to` (10 digits), `text`. Success is HTTP 200 with `response_code` 200. Errors come as HTTP 403 with a code, which is logged: 1001 invalid IP, 1002 invalid token, 1008 invalid sender, 1012 / 1013 no credits.
**Warning:** Sparrow can restrict API use to whitelisted IP addresses (code 1001). Render's free web service has no fixed outbound IP. If Sparrow requires IP whitelisting for your account, sending will fail until you have a fixed outbound IP or Sparrow lifts the restriction. Ask them before you commit.

### Any other provider (Aakash SMS, etc.): generic HTTP adapter
```
FK_SMS_PROVIDER=http
FK_SMS_URL=https://api.example.com/send
FK_SMS_METHOD=POST                       # or GET
FK_SMS_BODY_FORMAT=form                  # or json (ignored for GET)
FK_SMS_FIELDS={"auth_token":"{token}","to":"{to}","text":"{text}"}
FK_SMS_HEADERS={"Authorization":"Bearer {token}"}      # optional
FK_SMS_TOKEN=<token>
FK_SMS_SENDER=<sender, if the provider wants one>
FK_SMS_TO_FORMAT=local                   # local 98XXXXXXXX | intl 97798XXXXXXXX | plus +97798XXXXXXXX
FK_SMS_SUCCESS_MATCH=                    # optional text that must appear in the reply
```
Placeholders: `{to}` (in the format above), `{to_local}`, `{text}`, `{sender}`, `{token}`. Any 2xx answer counts as sent unless `FK_SMS_SUCCESS_MATCH` is set and missing. I did not verify Aakash's API, so no dedicated adapter exists; use their documentation to fill these in and test with your own number before launch.

### What happens in provider mode
- Real random 6-digit codes, stored hashed, valid `FK_OTP_MINUTES` (10), five wrong tries burn the code.
- SMS password reset turns on.
- If the provider rejects a message the user gets a clear "try later" error and nothing is stored.
- `FK_SMS_DAILY_CAP` (300) limits SMS sent per day over all users, so a bot cannot run up your bill.

At start the log shows which mode is active (`SMS: real codes through sparrow`, `SMS: FIXED TEST CODE is on ...`, or `SMS: not configured`).

## 3. Logging in

One field, "Mobile number or email". It accepts: a confirmed email, a mobile number (10 digits, `+977` allowed), or the plain login name (helpers). Existing owners keep working: their email login is unchanged and is now also their email on record.

Owners add or change a mobile number and add an email under **Settings > Login and contact** (current password required; a code goes to the new number; a link goes to the new email). An email is used for login, backups and reset links only after the link is opened. Email needs `FK_SMTP_HOST` set; without it the button is hidden.

Backups, backup warnings and reset links go to the owner's confirmed email. A mobile-only owner receives no backups until an email is confirmed.

## 4. Rate limits (stored in the database, so shared by both workers and kept across restarts)

| What | Limit |
|---|---|
| Login: wrong tries, same address + same login | 8 / 15 min |
| Login: wrong tries, one account from any address | 40 / hour |
| Login: wrong tries, one address, any login | 60 / 15 min |
| Email reset link | 10/h per address, 3/h per email, 1 per minute |
| Reset confirm | 30 / hour per address |
| Sign-up codes | 10/h per address, 5/h per number, 1 per 30 s per number, plus the daily SMS cap |
| SMS reset codes | 10/h per address, 5/h per number, 1 per minute per number |
| New shops from one address | 15 / day |
| Account page: wrong password | 5 / 15 min |

If the database errors, the limiter lets the request through (and logs) rather than locking everyone out.

### Verify the client address after you deploy
Limits are keyed by the client address. Render puts the visitor behind Cloudflare, so the app reads `cf-connecting-ip` (`FK_CLIENT_IP_HEADER`). Sign in once from your phone on mobile data, then open the admin Security tab: the `login_ok` event must show your real public IP, not a `10.x` / `172.x` address and not the same address for everyone. If it is wrong, set `FK_CLIENT_IP_HEADER` empty and set `FK_PROXY_HOPS` to the number of proxies in front of the app (default 1). I could not test this on Render itself.

## 5. Known limits (not built)
- No CAPTCHA. Trial farming with many numbers is limited only by the per-address, per-number and daily-SMS limits.
- No per-SMS log table; usage is visible in your SMS provider's dashboard and the app log.
- A paying/subscription UI is not part of this change.
