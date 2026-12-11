# As-built implementation

This page describes the code that is actually in the repository. The longer design documents (`01`–`03`, `05`, `08`) preserve the original design rationale and, in places, a reference architecture that was not used in the delivered prototype. When the two differ, this page and the running code are the source of truth.

## Runtime stack

| Layer | Implemented in this repository |
|---|---|
| Browser client | Vanilla JavaScript, Bootstrap 5, Font Awesome, Leaflet, HTML/CSS |
| Application shell | Express 5 static server plus a small REST API |
| Authentication | Email/password, scrypt password hashing, server-side sessions stored in MySQL |
| Database | MySQL 8.0, schema in `database/mysql/schema.sql` |
| Configuration | `dotenv`, with local `.env` values excluded from Git |
| Live updates | Server-sent events for notifications and tracking positions |
| File uploads | Local `server/uploads/` directory for proof-of-delivery images |
| PWA | Web manifest, service worker, offline shell, installable app |
| Tests | Built-in Node test runner (`npm test`), plus API and browser checks performed during development |

The delivered app does **not** require Redis, MinIO, PostgreSQL, Spring Boot, a separate worker process, or a message broker. Those names appear in some design documents as part of the original reference architecture, not as current runtime dependencies.

## Source layout

```text
server/
  index.js, api.js, config.js, db.js, security.js, audit.js
  routes/          auth, bootstrap, goods, inbound, inventory,
                   outbound, waves, tracking, reports, admin, suppliers
  stocktakes.js, waves.js, tracking.js, events.js, serialize.js
webapp/
  index.html, login.html, register.html, app.html, track.html, offline.html
  assets/css/waypoint.css
  assets/js/       api.js, app.js, login.js, register.js, track.js, pwa.js
  manifest.webmanifest, sw.js
database/mysql/
  schema.sql, start-mysql.ps1, stop-mysql.ps1
test/
  util.test.js, security.test.js
```

## Inventory implementation

The inventory module is the Group 04 focus area. It includes:

- stock buckets by product, location, lot, expiry and status
- available quantity = on hand − allocated − damaged
- an append-only `inventory_movements` ledger
- transfers, cycle counts, stocktakes and manager-approved adjustments
- stocktake snapshot checks and overlap blocking
- quarantine, release and disposal
- reorder suggestions based on 30-day usage, lead time, available stock and incoming POs
- supplier master data and purchase orders
- full and partial PO receipts with over-receipt validation
- an inventory integrity check for negative, over-allocated, expired and stale stock
- role-based access and an audit trail for sensitive changes

![Inventory flow](images/inventory-flow.png)

*Mermaid source: [`images/src/inventory-flow.mmd`](images/src/inventory-flow.mmd).*

## Running and testing

```powershell
npm install
Copy-Item .env.example .env
# set MYSQL_PASSWORD and SEED_PASSWORD in .env
npm run mysql:start
npm run db:setup
npm start
```

Then open <http://localhost:3000>. Demo accounts and a first demo path are listed in the root [README](../README.md).

Run the unit tests with:

```powershell
npm test
```

The GitHub Actions workflow in `.github/workflows/ci.yml` runs the same tests on every push to `main`.

## Known boundaries

- Single warehouse and single currency.
- The carrier and GPS feeds are simulated for the course environment.
- Reports export to CSV; PDF/XLSX generation is not implemented.
- The current test suite covers pure utility and security helpers; the API and browser flows are validated manually.
- Multi-warehouse transfer, forecasting, cross-docking and production hardening remain future work.
