# How shops pay (manual confirmation)

There is no card or wallet connection. A shop pays your own eSewa, Khalti or bank account, then tells the app.

1. **You set it up once** in the admin page, Settings: the monthly and yearly price (Rs) and the payment details shops will see (your eSewa / Khalti number, bank account, WhatsApp). A price of 0 hides that plan.
2. **The owner** opens Settings > Your plan (or taps Activate on the trial banner), picks a plan and a method, pays outside the app, then types the transaction ID. That creates a pending note. It changes nothing by itself, and the amount always comes from your price list, never from the browser.
3. **You** see it under Payments (with a count on the tab, and an email if `FK_ADMIN_NOTIFY_EMAIL` is set). Check in your eSewa / Khalti / bank app that the amount and reference arrived, then tap Confirm and extend (30 days monthly, 365 yearly, or type your own number). The shop becomes active and the payment is recorded. If the money did not arrive, Reject with a reason the shop can read.
4. Expired shops can still open the plan page and send a note; they stay read-only until you confirm.

Moving to automatic payments later means a merchant account with eSewa or Khalti (usually needs a registered business), their server-side verification API, and a webhook that confirms the same way step 3 does. The notes, prices and history built here stay valid for that.

Deleting a shop (admin > Shops > open a shop > Delete shop permanently) removes the shop and all of its data after you type its name. It cannot be undone. Suspend instead if you may need it back.

## Support contact, reminders, logs, and shop deletion (migration 0012)

- **Support contact** shown to owners (plan page, expired-trial card, Settings, Terms/Privacy): `FK_SUPPORT_EMAIL`, `FK_SUPPORT_WHATSAPP` (defaults are set to the platform owner's own details). Served by `GET /api/public/status`.
- **Reminder emails**: an hourly job emails the owner once when access is within 3 days of ending and once after it has ended (not for periods that ended over 14 days ago, not for suspended shops or shops with a delete request). `shops.reminder_key` stops repeats; renewing re-arms it. Needs SMTP; an owner with no email gets only the in-app banner. Disable all scheduled jobs with `FK_RUN_SCHEDULER=0`.
- **Logs** (admin, Logs tab): "Admin actions" = platform-level actions on shops (never customer or bill edits); "SMS" = every code sent through a provider, number masked, error text kept. The fixed test code (`FK_OTP_DEV_CODE`) sends nothing and logs nothing.
- **Deleting a shop**: owners can only *request* it (Settings, password and shop name required). The request flags the shop in the admin Shops list and its panel, and emails `FK_ADMIN_NOTIFY_EMAIL` if set. Nothing is deleted until you press Delete in the shop panel. The owner can cancel until then.
- **Terms / Privacy** pages are at `/terms` and `/privacy`; text lives in `frontend/src/lib/legal.ts`. It is a plain-language draft, not reviewed by a lawyer.
