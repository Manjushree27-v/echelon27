# ECHELON'27

National level 36-hour hardware hackathon site — 15–17 March 2027, Dr. Ambedkar Institute of Technology, Bengaluru.

Static frontend (HTML/CSS/JS, no build step) plus one Node service that serves the site and handles registrations.

---

## 1. What runs where

| Layer | Technology | Why |
| --- | --- | --- |
| Frontend | Plain HTML + CSS + JS in the repo root | No build step, no framework, loads fast, easy to hand over |
| Backend | Node.js 22.5+ (`server/server.js`) | Already served the site; also owns the registration API |
| Database | SQLite via Node's built-in `node:sqlite` | One file, zero setup, real ACID transactions, perfect for 100–1000 teams |
| Excel | `exceljs` → `server/data/exports/registrations.xlsx` | Real spreadsheet, rebuilt from the database after every registration |
| Live sheet (optional) | Google Sheets API | Open from any phone, no download |
| Email (optional) | Resend | Confirmation emails |

The database is the **source of truth**. The spreadsheet is a **report** generated from it — deleting or corrupting the spreadsheet never loses a registration; it is rebuilt on the next registration or `npm run export`.

---

## 2. Folder structure

```
ECHELON/
├── index.html                  homepage (hero, about, domains, timeline, prizes, FAQ, register)
├── styles.css                  all site styling / design tokens
├── domain.css                  styling shared by the six domain pages
├── main.js                     scroll effects, nav, and the registration form submit
├── domains/                    one generated page per domain
│   ├── ai.html
│   ├── communication.html
│   ├── defence.html
│   ├── healthcare.html
│   ├── innovation.html
│   └── vlsi.html
├── assets/                     logo, hero/about/prizes backgrounds, domain images
├── content/
│   └── domains.json            domain copy (source for tools/build_domains.py)
├── tools/
│   ├── build_domains.py        regenerates domains/*.html from domains.json
│   └── export-excel.js         rebuilds the .xlsx from the database
├── server/
│   ├── server.js               HTTP server, routing, rate limiting, static files, API
│   ├── config.js               reads environment variables (the only place that does)
│   ├── validate.js             server-side validation of the form payload
│   ├── db.js                   SQLite connection, schema, all SQL queries
│   ├── mail.js                 optional Resend confirmation emails
│   ├── services/
│   │   ├── sync.js             keeps the spreadsheet in sync + retry logic
│   │   ├── excel.js            builds registrations.xlsx / .csv from the database
│   │   └── sheets.js           optional Google Sheets append (idempotent)
│   └── data/                   NOT in git — personal data lives here
│       ├── echelon.db          SQLite database
│       └── exports/
│           ├── registrations.xlsx
│           └── registrations.csv
├── .env.example                document of every variable (safe to commit)
├── .gitignore
├── package.json
└── README.md
```

Files that must never be committed: `.env`, `server/data/` (database + exports), `node_modules/`, `files/`.

---

## 3. Registration flow

```
Browser form (index.html + main.js)
   │  POST /api/register  { teamName, institution, city, track, teamSize,
   │                        leader{name,email,phone}, members[], consent, website }
   ▼
server.js  ── rate limit (10/hour/IP) + honeypot check
   ▼
validate.js ── field lengths, email/phone format, valid domain, team size,
   │            unique member emails, consent
   ▼
db.js  ── duplicate check (leader email, team name + institution)
   │     ── INSERT into registrations + members  (transaction)
   │        ← nothing is confirmed to the user until this succeeds
   ▼
services/sync.js
   ├── services/excel.js  → rebuilds registrations.xlsx from the database
   └── services/sheets.js → appends one row to Google Sheets (if configured)
        ↑ failure here marks the row `failed` and is retried; data is preserved
   ▼
mail.js ── confirmation email to every member (optional)
   ▼
201 { ok, id, teamCode, sync:{excel,googleSheets}, recipients, emailsSent }
```

The form then replaces itself with a success panel showing the team code.

---

## 4. Run it locally

```bash
npm install                 # installs exceljs (the only dependency)
cp .env.example .env        # then edit ADMIN_KEY etc.
npm start                   # http://localhost:3000
```

`npm run dev` restarts on file changes.

---

## 5. Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `PORT` | no | Server port (default 3000) |
| `ADMIN_KEY` | recommended | Enables `/api/admin/*`; without it admin routes return 503 |
| `DATA_DIR` | no | Where the database and exports live (default `server/data`) |
| `DB_FILE` | no | SQLite file path |
| `EXPORT_DIR` | no | Where the `.xlsx` / `.csv` are written |
| `RESEND_API_KEY` | no | Sends confirmation emails when set |
| `MAIL_FROM` | no | Verified sender for Resend |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | no | Live Google Sheet mirror |
| `GOOGLE_PRIVATE_KEY` | no | Service-account private key (`\n` escapes are converted) |
| `GOOGLE_SHEET_ID` | no | Spreadsheet ID from its URL |
| `GOOGLE_SHEET_TAB` | no | Tab name (default `Registrations`) |
| `ALLOWED_ORIGINS` | only if split | Comma-separated frontend origins allowed to call the API |

Secrets stay server-side. `main.js` only ever knows the API URL.

---

## 6. Where the data lives and how to read it

**Database file:** `server/data/echelon.db`

```bash
# total registrations
node -e "const db=require('./server/db'); console.log(db.count())"

# anything, with the sqlite3 CLI
sqlite3 server/data/echelon.db "SELECT id, team_name, leader_email, track, created_at FROM registrations ORDER BY created_at DESC;"

# one team, including members
sqlite3 server/data/echelon.db "SELECT r.*, m.position, m.name, m.email FROM registrations r JOIN members m ON m.registration_id = r.id WHERE r.team_code = 'ECH-XXXXXX';"

# failed spreadsheet syncs
sqlite3 server/data/echelon.db "SELECT id, team_name, sync_status, sync_error FROM registrations WHERE sync_status != 'synced';"
```

**Admin page:** open `/admin` in the browser (e.g. http://localhost:3000/admin), paste the `ADMIN_KEY`, and you get totals, a searchable list of every registration with full team details, and Excel/CSV download buttons. The key is only kept in the browser tab's session, so closing the tab locks it again.

**Admin API** (needs `ADMIN_KEY`):

```bash
curl -H "x-admin-key: $ADMIN_KEY" http://localhost:3000/api/admin/stats
curl -H "x-admin-key: $ADMIN_KEY" http://localhost:3000/api/admin/registrations
curl -H "x-admin-key: $ADMIN_KEY" http://localhost:3000/api/admin/registrations/ECH-XXXXXXXX
curl -H "x-admin-key: $ADMIN_KEY" -o registrations.xlsx "http://localhost:3000/api/admin/registrations?format=xlsx"
curl -X POST -H "x-admin-key: $ADMIN_KEY" http://localhost:3000/api/admin/sync/retry
```

**Excel:** `server/data/exports/registrations.xlsx` (two sheets: *Registrations*, *Summary*). Open it directly on the server, download it with the `?format=xlsx` route above, or use the Google Sheet mirror if configured.

---

## 7. Google Sheets setup (optional)

1. Google Cloud Console → new project → enable **Google Sheets API**.
2. IAM → Service Accounts → create one → Keys → add key → JSON.
3. Copy `client_email` → `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `private_key` → `GOOGLE_PRIVATE_KEY`.
4. Create a spreadsheet, copy the ID from its URL → `GOOGLE_SHEET_ID`.
5. Share the spreadsheet with the service-account email as **Editor**.

Retries are safe: the sync reads column A first and skips a registration ID that is already there.

---

## 8. Pushing to GitHub

```bash
git init
git add .
git status              # confirm .env and server/data/ are NOT listed
git commit -m "Prepare ECHELON registration system"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

One repository is enough: the frontend and backend deploy together as a single Node service.

---

## 9. Deployment

Single service (recommended): Render / Railway / Fly / a VPS.

- Build command: `npm install`
- Start command: `node server/server.js`
- Add the environment variables from section 5 in the dashboard.
- Attach a **persistent disk** mounted at `/var/data` and set
  `DATA_DIR=/var/data`, so the database survives redeploys.

If you instead host the frontend on Vercel and the API on Render:

1. Render serves only the API (same `server.js`).
2. Set `ALLOWED_ORIGINS=https://your-site.vercel.app`.
3. Set `<meta name="api-base" content="https://your-api.onrender.com">` in `index.html` (and the domain pages).

---

## 10. Tests worth running

```bash
curl -s localhost:3000/api/health
curl -s -X POST localhost:3000/api/register -H 'Content-Type: application/json' -d '{...}'   # 201
# repeat the same payload → 409 (duplicate)
# bad email → 422
curl -s -H "x-admin-key: $ADMIN_KEY" localhost:3000/api/admin/stats
```
