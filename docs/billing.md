# How shops pay (manual confirmation)

There is no card or wallet connection. A shop pays your own eSewa, Khalti or bank account, then tells the app.

1. **You set it up once** in the admin page, Settings: the monthly and yearly price (Rs) and the payment details shops will see (your eSewa / Khalti number, bank account, WhatsApp). A price of 0 hides that plan.
2. **The owner** opens Settings > Your plan (or taps Activate on the trial banner), picks a plan and a method, pays outside the app, then types the transaction ID. That creates a pending note. It changes nothing by itself, and the amount always comes from your price list, never from the browser.
3. **You** see it under Payments (with a count on the tab, and an email if `FK_ADMIN_NOTIFY_EMAIL` is set). Check in your eSewa / Khalti / bank app that the amount and reference arrived, then tap Confirm and extend (30 days monthly, 365 yearly, or type your own number). The shop becomes active and the payment is recorded. If the money did not arrive, Reject with a reason the shop can read.
4. Expired shops can still open the plan page and send a note; they stay read-only until you confirm.

Moving to automatic payments later means a merchant account with eSewa or Khalti (usually needs a registered business), their server-side verification API, and a webhook that confirms the same way step 3 does. The notes, prices and history built here stay valid for that.

Deleting a shop (admin > Shops > open a shop > Delete shop permanently) removes the shop and all of its data after you type its name. It cannot be undone. Suspend instead if you may need it back.
