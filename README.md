# Hisab: Khata for traders

Hisab is a sales and collection ledger for a wholesale fruit shop. I built it for a trader who sells fruit on credit and was keeping everything in a paper ledger. It works on a phone or a laptop. It also keeps a separate ledger of what the shop owes its suppliers, with photos of their paper bills.

**My client now uses it every day as his main ledger**, and I keep changing it based on what he tells me.

## The difference it made

| | Paper ledger | Hisab |
|---|---|---|
| Bills entered | 20–25 | 30 or more |
| Time taken | 3–4 hours | About 1 hour |

These are the client's own working figures, not a timed test.

- He can browse the bills of any customer without turning pages.
- Each customer's full ledger is easy to read, with a running balance on every line.
- A copy of his customer ledger is emailed to him automatically every week.

**License:** PolyForm Noncommercial 1.0.0. **Author:** Raghabendra Kumar Shah.

## Screenshots

All names and figures below are made up.

<table>
<tr><th>Home</th><th>Customer ledger</th><th>New entry</th></tr>
<tr><td><img src="docs/screenshots/home.png" width="250" alt="Home"></td><td><img src="docs/screenshots/customer-ledger.png" width="250" alt="Customer ledger"></td><td><img src="docs/screenshots/new-entry.png" width="250" alt="New entry"></td></tr>
</table>

<table>
<tr><th>Suppliers</th><th>Supplier page</th><th>Supplier bill</th></tr>
<tr><td><img src="docs/screenshots/suppliers.png" width="250" alt="Suppliers"></td><td><img src="docs/screenshots/supplier-detail.png" width="250" alt="Supplier page"></td><td><img src="docs/screenshots/supplier-bill.png" width="250" alt="Supplier bill"></td></tr>
</table>

<table>
<tr><th>Pay supplier</th><th>Bill shelf</th><th>Photo viewer</th></tr>
<tr><td><img src="docs/screenshots/pay-supplier.png" width="250" alt="Pay supplier"></td><td><img src="docs/screenshots/bill-shelf.png" width="250" alt="Bill shelf"></td><td><img src="docs/screenshots/photo-viewer.png" width="250" alt="Photo viewer"></td></tr>
</table>

## Contents

- [Demo](#demo)
- [Why I built it](#why-i-built-it)
- [What it does](#what-it-does)
- [Supplier bills](#supplier-bills)
- [Backups](#backups)
- [Design choices](#design-choices)
- [How it is built](#how-it-is-built)
- [Run it locally](#run-it-locally)
- [Tests](#tests)
- [Deployment](#deployment)
- [Limitations](#limitations)

## Demo

Sign in on the deployed app with this account. It has three made-up customers and some sample bills. Please don't enter real data.

- Login: `demo@hisab.app`
- Password: `TryHisab2026!`

## Why I built it

The owner writes a paper bill, then copies the bill number and total into a paper ledger. What he sold (fruit, kg, rate) stays on the slip the customer takes away. Customers pay in instalments, so he works out balances by hand and they drift. The ledger apps he tried only record payments, not what was sold.

Hisab keeps every sale with its fruit lines, keeps every payment, and works out each balance from those records. Nobody types a balance.

## What it does

- One form for a sale, a payment, or both. Fruit lines are kg × rate, and the app remembers fruit names and the last rate used.
- Customers are created while entering a bill. If the name looks like an existing customer, the app suggests it.
- The customer page looks like his paper ledger: date, particulars (bill number, cash or online, fruit and kg), debit, credit and balance. Oldest entry first. The latest 10 lines are shown in full and older months fold into one line each.
- Tap any line to see the bill and who entered it. The owner can edit or delete it there.
- Crates are optional. When switched on, the ledger also counts crates given, returned and still with the customer, like the second set of columns in his paper book.
- The "Received" button opens a small box with just the amount, mode, note and date, so recording a payment doesn't need the whole form.
- The owner can enter old entries with an earlier date, delete wrong ones (one at a time or several together), and delete a customer's whole khata. Every delete is saved in an audit log first.
- A customer's ledger can be shared, downloaded or printed as a PDF, with the shop name, address, phone and logo on top. The PDF is in English.
- The home screen shows the total to collect, a Today card, and the customer list.
- Dates can be shown in Bikram Sambat or in AD, chosen per shop. The app is in English and Nepali, with day and night themes.
- The owner can add up to 3 helper logins. Helpers can add entries and view customers, nothing more. Each login works on up to 3 devices.
- Entries are saved on the phone first and sent when there is a connection, so a bad network doesn't lose anything.
- Excel export of the customer side, a weekly emailed copy, and a daily database backup job. Supplier data is in the database backup, but not yet in the Excel file or the email.

## Supplier bills

The other side of the books: money the trader owes. It is kept apart from the customer ledger and never appears in the customer list or customer totals. Only the owner can see it; helper logins are refused by the server.

**Where to find it.** The Khata tab has a Customers | Suppliers switch. There is no extra bottom tab. Once a supplier exists, the home screen also shows a strip with the total to pay, or says that all suppliers are paid.

**Suppliers list and supplier page.** The list shows the total to pay, the total paid, and each supplier as To pay, Paid or Advance paid, with search and filters. A supplier's page shows the balance, the oldest unpaid bill, bill photos, and a timeline of bills and payments by month with the balance after each. Amounts owed are shown in amber, without red or green.

**Adding a bill**

- Start with a photo from the camera or gallery, up to 5 pages, or enter the bill without one.
- "Save now, add details later" keeps only the photos. The bill shows as "Needs details" until it has a supplier and at least one item.
- The details are the supplier (new ones are created here), date, items (quantity in kg or crates × rate), transport, labour, crates received, and any money paid right away.
- The app warns if the same supplier already has a bill with the same date and total.
- Tap a bill to edit or delete it. Deleting it also deletes its photos and the money paid together with it. Other payments stay and move to other bills.

**Paying a supplier.** Enter the amount (or pick full or half), date, mode (cash, eSewa, Khalti, bank or other), an optional note and an optional photo of the payment slip. Tap a payment on the supplier's page to edit or delete it.

**Bill shelf and photo viewer.** The shelf shows every bill that has photos, by month. Search by supplier or fruit, or filter by supplier or "Needs details". The viewer pages through a bill's photos, zooms, shares (where the phone supports it), opens the bill, or deletes a photo.

**Photos and offline use**

- Photos are shrunk on the phone (longest side 1600 px, JPEG) before they are saved.
- New and edited bills and payments, and photo deletions, are queued on the phone and sent when there is a connection. They show as waiting, uploading or failed, with Retry and Discard on failures. Customer entries are always sent first.
- Supplier totals don't include a new bill until it has been sent.
- Photos are stored in the database, so no file storage service is needed, but the database and its backups grow with every photo.

## Backups

| Backup | When | What is in it | Needs |
|---|---|---|---|
| Excel file emailed to the owner | Weekly, on the day and time he chooses | Customer ledger | SMTP settings and the app being awake |
| Database dump, kept 30 days | Daily, where scheduled | Everything, including supplier bills and photos | A scheduler and `pg_dump` |
| Excel download from Settings | Any time | Customer ledger | Nothing |

## What changed after he started using it

I built the first version from a written requirements document. After he used it, his feedback changed a lot:

- He couldn't follow the first design and showed me a photo of his green paper ledger. The customer page was rebuilt as a ledger page.
- He gets paid within a week or two, so "owing for 60 days" meant nothing to him. I removed the age buckets and the "owing for" cards.
- He didn't like the colours and wanted something simple that looked good. The theme was redone, with day mode as the default.
- His ledger has columns for the number of crates. I added crate tracking.
- He wanted to remove wrong or old entries, and long histories were hard to read. I added delete, multi-select, and folded months, and removed the "void" option because it confused him.
- He wanted to send customers their account, so I added the ledger PDF. I left out PDFs for single bills on purpose.
- Old paper entries had to be typed in later, so entries, payments and crates can each take an earlier date.
- Some traders work in AD dates, so the calendar is now a setting.

The full list is in [docs/requirements.md](docs/requirements.md).

## Design choices

- **Balances are worked out, never stored.** They are summed from openings, sales, payments and discounts, so they can't drift. Crate counts work the same way, and so do supplier balances, from bills and payments.
- **Supplier payments clear the oldest bills first.** Money paid while adding a bill covers that bill first. Which bill is paid is worked out each time, not saved.
- **Supplier data has its own tables** (`supplier`, `supplier_bill`, `supplier_bill_item`, `bill_photo`, `supplier_payment`) and its own queue on the phone, so it can't leak into customer balances.
- **Money is stored as `NUMERIC(14,2)`.** A line is kg × rate rounded half-up to whole rupees. The server never uses floating point for money.
- **A bill and the money taken with it show as one ledger line,** but stay separate records so each can be edited on its own.
- **Deletes are real, with a snapshot first.** The old values go into `audit_log` before the rows are removed.
- **Saves can't duplicate.** The phone makes a UUID for each entry and the server accepts it only once, so retrying on a bad connection is safe.
- **Failed saves stay on the phone** with Retry and Discard buttons. Nothing is dropped silently.
- **New shops join by invite.** There is no open sign-up. An invite starts a trial, and when it ends the shop becomes read-only.
- **Shops are kept apart.** Most tables carry a `shop_id`, every request filters by it, and a test checks that two shops can't see each other's customer data. There is no such test for the supplier endpoints yet.
- **Writes need a custom header** (`X-Requested-With`) on top of HttpOnly session cookies, as a CSRF guard.

## How it is built

```mermaid
flowchart LR
  subgraph Phone
    PWA["React PWA"]
    IDB[("IndexedDB: draft + outboxes")]
    PWA --- IDB
  end
  PWA -->|HTTPS /api| API["FastAPI"]
  API --> DB[("PostgreSQL")]
  API -->|SMTP| Mail["Email: reset, weekly Excel, warnings"]
  Cron["Scheduled jobs"] -->|pg_dump| Dump["Backup files, 30 days"]
  Dump -->|S3 API| Off["Object storage, other provider"]
  Cron --> DB
  Cron -->|SMTP| Mail
```

| Part | What I used |
|---|---|
| API | FastAPI, Pydantic v2 |
| Database | PostgreSQL, SQLAlchemy 2, Alembic (SQLite for development only) |
| Login | Session cookies, argon2 password hashing |
| Frontend | React 18, TypeScript, Vite, installable as a PWA |
| Data fetching | TanStack Query |
| Offline storage | IndexedDB through Dexie |
| UI | Tailwind CSS, react-i18next |
| Dates | `nepali-date-converter` and my own BS date picker |
| Export | `openpyxl` for Excel, `reportlab` for PDF |
| Hosting | Docker on Render, PostgreSQL on Neon |

In production the API also serves the built frontend, so it all runs as one app.

Where the supplier code lives:

| File | What it does |
|---|---|
| `backend/app/routers/suppliers.py` | `/api/suppliers`, `/api/supplier-bills`, `/api/bill-photos`, `/api/supplier-payments` |
| `backend/app/supplier_ledger.py` | Balances, payment allocation and the timeline |
| `backend/alembic/versions/0013_suppliers.py` | The five tables |
| `frontend/src/lib/suppliers.ts`, `supplierBills.ts` | Loading data, the offline queue and photo compression |
| `frontend/src/pages/` | `Suppliers`, `Supplier`, `SupplierBill`, `SupplierPayment`, `BillShelf`, `BillPhotos` |

## Run it locally

You need Python 3.12 and Node 20 or newer. SQLite is fine for development, so you don't need a database server. Use two terminals.

**Backend (macOS or Linux)**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export FK_DATABASE_URL=sqlite:///./dev.db
python -m app.cli init-db
python -m app.cli create-shop --name "My Shop" --email you@example.com
uvicorn app.main:app --reload --port 8000
```

**Backend (Windows PowerShell)**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:FK_DATABASE_URL = "sqlite:///./dev.db"
python -m app.cli init-db
python -m app.cli create-shop --name "My Shop" --email you@example.com
uvicorn app.main:app --reload --port 8000
```

`create-shop` asks you for a password. You can also pass `--address` and `--phone`, or set them later in Settings.

**Frontend** (second terminal; it forwards `/api` to port 8000)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in with the email and password you gave to `create-shop`.

A few things to know:

- After pulling new code, update an existing PostgreSQL database with `alembic upgrade head` (run in `backend`). The supplier tables come from migration `0013`.
- Settings are environment variables that start with `FK_`. See `backend/.env.example`. The variable you set only lasts for that terminal, so set `FK_DATABASE_URL` again in a new one.
- To use PostgreSQL, run `alembic upgrade head` instead of `init-db`, and use a URL like `postgresql://user:pass@host/db`.
- To try the weekly email, set `FK_SMTP_HOST`, `FK_SMTP_PORT`, `FK_SMTP_USER`, `FK_SMTP_PASSWORD` and `FK_SMTP_FROM`, then run `python -m app.jobs weekly-email --force`. Set `FK_RUN_SCHEDULER=0` if you don't want the app's built-in schedule running while you develop.
- On plain `http://localhost`, leave `FK_COOKIE_SECURE` unset. Set it to `true` only behind HTTPS.

## Tests

- Backend: `cd backend && python -m pytest`. It runs on SQLite by default. Set `FK_TEST_DATABASE_URL` to run on PostgreSQL.
- Frontend: `cd frontend && npm test`.
- The backend tests cover the ledger maths (rounding, part payments, advances, deletes and their audit snapshots, retried saves, crates), helper permissions, merging, the Excel export, the weekly email, the restore check, the CSRF guard, password reset, device and helper limits, shop isolation, and the invite and trial flow.
- The frontend tests check BS date conversion against an independent Python library, rounding, Devanagari digit input and name matching.
- GitHub Actions runs both on every push.
- The supplier module has no automated tests yet.
- There are no browser or end-to-end tests.

## Deployment

- It runs as one Docker service on Render's free plan, with PostgreSQL on Neon's free plan. The root `Dockerfile` builds the frontend and serves it from the API. `render.yaml` describes the service and `deploy/render-entrypoint.sh` starts it.
- On Render the start script runs the database migrations, so a deploy also updates the tables.
- Free limits apply: Render's free instance hours are shared by all free services in a workspace, and Neon limits compute, storage and data transfer. When a limit runs out the app can stop, so check the usage pages now and then.
- In production set `FK_DATABASE_URL` and `FK_COOKIE_SECURE=true`.
- Bill photos are kept in PostgreSQL, so watch the database size against your Neon plan's storage limit.
- Render's free service sleeps after 15 minutes without traffic, so the first request after a pause is slow. Neon's free database also pauses when idle and only keeps a short restore window, so keep your own exports.
- The weekly email check runs inside the app every 15 minutes. Because the free service sleeps, an uptime monitor can keep it awake. Point it at the home page (`/`), not `/api/health`: the health check queries the database, which stops Neon from sleeping and uses up its free compute hours. Email is set up with the `FK_SMTP_*` variables above.
- These jobs need cron or another scheduler:
  - `python -m app.jobs backup`: daily `pg_dump`, keeps 30 days, copies to S3-compatible storage if configured, and emails the owner if it fails. `pg_dump` must be installed where it runs.
  - `python -m app.jobs weekly-email`: the same job as the built-in schedule, for running by hand.
  - `python -m app.jobs verify-restore --restored-url <url>`: compares every customer balance (not supplier balances) between the live database and a restored copy.
- I tested a restore once, from a dump into an empty PostgreSQL 16 database, and every balance matched. It is worth repeating every few months.
- The owner can download an Excel export of the customer data from Settings whenever he wants.

## Limitations

- No stock tracking and no small retail buyers. Everything is sold by the kg, and crates are counted but not priced. Supplier bills don't add to any stock count.
- Customers don't use the app and it sends them nothing. The owner shares the PDF himself.
- The PDF is English only, and there is no PDF for a single bill.
- One shop per account. Two physical shops are not kept separate, though the Today card shows totals per person.
- On the customer side, adding an entry works offline. Editing, deleting, merging, archiving and sharing a PDF need a connection.
- On the supplier side, deleting a bill or payment needs a connection, and so does viewing a photo that has already been uploaded.
- A half-filled supplier bill is not kept as a draft if the app closes.
- Suppliers can't be deleted, and the app has no screen for editing a supplier's name or phone.
- You can't choose which bill a supplier payment clears, and cheque is not a separate payment mode.
- A deleted bill photo or payment slip can't be recovered from the audit log, which keeps only its details.
- The bill shelf loads full-size photos as thumbnails, so it can be slow on a weak connection.
- A deleted entry or customer can't be restored from the app. The audit log keeps a snapshot, and older backups and weekly emails still contain it.
- Entries queued offline by a shop whose trial has ended are refused and stay on the phone as failed.
- Subscription payments are recorded by hand. There is no online payment gateway.
- A customer's claim for spoiled fruit can only be handled as a discount.
- Later payments aren't tied to specific bills, so the app can't say which bill a payment cleared.
- The weekly Excel email contains every balance and is not encrypted.
- BS dates aren't checked against an official calendar. The two converters I tried disagree for BS 2087, and the npm one stops at BS 2090.
- The Nepali text hasn't been reviewed by a native speaker (`frontend/src/locales/ne.ts`).
- The time saved is as reported by the client. I haven't measured entry speed, first load time, or iPhone Safari behaviour (installed PWA, storage clearing).

## What's next

A native-speaker review of the Nepali text, timing how long a single bill takes to enter with the owner, automated tests for the supplier module, and a more reliable way to send the weekly backup email. After that, whatever he asks for.

## License and contact

PolyForm Noncommercial 1.0.0, see [LICENSE](LICENSE). Commercial use needs my permission.
Contact: [@ragbendra](https://github.com/ragbendra) on GitHub.
