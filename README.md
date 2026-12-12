# Waypoint WMS

Waypoint is a warehouse management system for a transit warehouse. It covers receiving, stock, purchasing, outbound orders, wave picking, packing, dispatch, shipment tracking and user administration.

The project uses Node.js, Express, MySQL 8 and a vanilla JavaScript front end. It was built for a Software Design and Architecture course, but it runs as a complete demo rather than a static prototype.

## Quick start

1. Install **Node.js 18+** and **MySQL 8.0**.
2. Copy `.env.example` to `.env` and set `MYSQL_PASSWORD` and `SEED_PASSWORD`.
3. Run the bundled MySQL instance, create the demo database, and start the server:

```powershell
npm install
Copy-Item .env.example .env
# edit .env first, then run:
npm run mysql:start
npm run db:setup
npm start
```

4. Open <http://localhost:3000> and sign in with one of the demo accounts below.

`npm run db:setup` creates the schema and demo data. Do not run it again during a demo unless you intentionally want to reset the database.

## What is in the repository

| Folder | Contents |
|---|---|
| `webapp/` | Landing page, login, registration, admin workspace, public tracking page, PWA files and shared CSS/JS |
| `server/` | Express API, MySQL data access, authentication, stock operations, tracking simulator and background events |
| `database/mysql/` | MySQL schema, seed loader and helper scripts for the local database instance |
| `docs/` | Project proposal, SRS, architecture, UML, database design, API design, UI notes, test plan and traceability matrix |
| `docs/images/` | Mermaid-generated architecture, database ERD, inventory-flow, UML class and sequence diagrams |
| `scripts/` | Local HTTPS certificate setup |

## Main features

- Role-based login and account approval
- Product and customer master data
- Inbound receipts, receiving, quality check and put-away
- Stock by location and lot, transfers, adjustments and movement history
- Replenishment requests, supplier master, purchase orders and partial receipts
- Manager-approved stocktake and stock-adjustment workflows
- Quarantine and disposition actions for damaged or expired lots
- Inventory integrity checks for negative, over-allocated, expired and stale stock
- Outbound order allocation using FEFO
- Pick waves, scan-confirmed picks and a packing station
- Dispatch and shipment creation
- Live shipment tracking with map, GPS sharing and public tracking page
- Notifications over server-sent events
- CSV exports, audit log and administration screens
- Installable PWA shell
- Mobile “Floor mode” with barcode/QR scanning and manual code entry

## Visual overview

<p align="center">
  <img src="docs/images/screens/dashboard.png" alt="Waypoint operations dashboard" width="49%">
  <img src="docs/images/screens/inventory.png" alt="Waypoint inventory ledger" width="49%">
</p>
<p align="center">
  <img src="docs/images/screens/landing.png" alt="Waypoint landing page" width="64%">
  <img src="docs/images/screens/mobile-dashboard.png" alt="Waypoint dashboard on a phone" width="24%">
</p>
<p align="center"><em>Operations dashboard, inventory ledger, landing page and the responsive mobile dashboard.</em></p>

![Waypoint architecture](docs/images/architecture.png)

The diagram sources are in [`docs/images/src/`](docs/images/src/). The core database model is shown in [`docs/05-database-design.md`](docs/05-database-design.md), the inventory flow is in [`docs/00-as-built.md`](docs/00-as-built.md), and the UML class and order-dispatch sequence are in [`docs/04-uml-design.md`](docs/04-uml-design.md).

## Requirements

- Node.js 18 or newer
- MySQL 8.0
- A modern browser
- Windows PowerShell for the bundled database scripts

The project expects MySQL on `127.0.0.1:3307` by default. The `mysql:start` and `mysql:stop` scripts start a dedicated MySQL instance from this folder and are written for Windows.

On macOS or Linux, use an existing MySQL 8 server, set the `MYSQL_*` values in `.env`, and run `npm run db:setup` once. Create the `.env` file with `cp .env.example .env` instead of `Copy-Item`.

## Detailed setup

Run these commands from the project root:

```powershell
npm install
Copy-Item .env.example .env
# edit .env and set MYSQL_PASSWORD and SEED_PASSWORD
npm run mysql:start
npm run db:setup
npm start
```

Then open:

- Landing page: <http://localhost:3000/>
- Sign in: <http://localhost:3000/login.html>
- Workspace: <http://localhost:3000/app.html#dashboard>
- Public tracking: <http://localhost:3000/track.html>
- API health: <http://localhost:3000/api/v1/health>

`npm run db:seed` drops and recreates the application tables. Run it only when you want to reset the demo data.

### Existing MySQL installation

The server reads database settings from `.env`. Environment variables can also be set directly before running the database scripts or the server:

```powershell
$env:MYSQL_HOST = "127.0.0.1"
$env:MYSQL_PORT = "3306"
$env:MYSQL_USER = "transitflow"
$env:MYSQL_PASSWORD = "your-password"
$env:MYSQL_DATABASE = "transitflow"
```

## Demo accounts

The seeded accounts use the `SEED_PASSWORD` value from `.env`. Set it before running `npm run db:setup`.

| Email | Role |
|---|---|
| `manager@transitflow.local` | Warehouse Manager |
| `admin@transitflow.local` | Administrator |
| `inbound@transitflow.local` | Inbound Clerk |
| `inventory@transitflow.local` | Inventory Officer |
| `outbound@transitflow.local` | Outbound Clerk |
| `auditor@transitflow.local` | Auditor |

New registrations remain pending until an administrator approves them from **Administration → Users**.

### First demo path

If you are reviewing the project for the first time, follow this route:

1. Open **Dashboard** and look at the live shift brief, stock health and alerts.
2. Open **Inventory**, filter **Low stock**, and open a product’s **Card** to see its location, lot, expiry and movement history.
3. Use **Transfer** to move a small quantity between locations.
4. Use **Adjust** to request a correction, then sign in as the manager and approve it from **Inventory → Adjustment approvals**.
5. Open **Stocktakes**, plan a zone count, count a line, submit it and approve it as the manager.
6. Run **Integrity check** to confirm the stock ledger is internally consistent.
7. Use **Reorder** on a low-stock product to create a purchase order, then receive it in full or in parts.

## Using the application

1. Sign in with one of the demo accounts.
2. **Inbound**: receive an incoming receipt, record quantities and complete put-away.
3. **Inventory**: inspect stock by location and lot, transfer stock or open a stock card.
4. **Stocktakes**: plan a count, enter counted quantities and approve it as a manager. Stock is only changed after approval.
5. **Replenishment**: create a purchase order, then receive it into stock.
6. **Outbound**: create an order, allocate stock, pick and pack it, then dispatch it.
7. **Waves & packing**: group allocated orders into a wave, scan each pick and seal the wave at the packing station.
8. **Tracking**: follow shipments on the map, add events, upload proof of delivery or open the public tracking page.
9. **Administration**: approve users, change roles, reset temporary passwords and review the audit log.

The **Floor mode** link is a touch-first screen for phones and tablets. Product SKUs, barcodes, locations, receipts, orders and pick tasks can be typed manually or scanned.

## Optional HTTPS for phone testing

Camera scanning, device GPS and full PWA installation require a secure context. Generate a local certificate for the current LAN address:

```powershell
npm run https:setup
npm start
```

The server then starts HTTP on port `3000` and HTTPS on port `3443`. Install `certs/transitflow-ca.crt` as a trusted CA on the phone, then open `https://<LAN-IP>:3443`.

If the LAN address changes, run:

```powershell
npm run https:setup -- -Force
```

The generated certificate files are local development material and are ignored by Git.

## Troubleshooting

| Problem | What to try |
|---|---|
| MySQL does not start | Check `%LOCALAPPDATA%\TransitFlow\mysql-error.log` and make sure port `3307` is free. |
| Login fails | Use the `SEED_PASSWORD` value from `.env`. If you changed it after seeding, run `npm run db:setup` to reset the demo data. |
| Port `3000` is already in use | Stop the other Node process, or start this app with `$env:PORT = "3001"; npm start`. |
| The page looks outdated | Press `Ctrl + F5` to bypass the browser cache. The PWA service worker also updates on a normal reload. |
| Database setup needs a clean start | Run `npm run db:setup`. This is destructive and resets all demo data. |

## Testing

Run the unit tests for the shared utility and security helpers:

```powershell
npm test
```

The GitHub Actions workflow in `.github/workflows/ci.yml` runs the same tests on Node 20 and 22 for every push to `main`. The API and browser flows are also validated manually; a full end-to-end suite is listed as future work in [`docs/00-as-built.md`](docs/00-as-built.md).

## API overview

All API routes are under `/api/v1`. Authentication uses a bearer token returned by `POST /auth/login`.

Main route groups:

- `/auth` — login, logout, registration, account status, password change
- `/bootstrap` — initial application data for the signed-in user
- `/goods/products` — product master data
- `/receipts` — inbound receipts, receiving and put-away
- `/inventory` - stock movements, transfers, approved adjustments, replenishment, stocktakes, quarantine, reconciliation and reports
- `/suppliers` - supplier master data and lead times
- `/orders`, `/pick-tasks`, `/outbound/waves` — outbound orders, picking, waves and packing
- `/shipments`, `/tracking` — shipment events, GPS pings and live tracking
- `/users`, `/settings`, `/notifications` — administration and audit data
- `/events/stream` — server-sent notification stream

See `docs/06-api-design.md` for the detailed API contract. Ready-to-run requests are in [`docs/waypoint.http`](docs/waypoint.http).

## Project structure

```text
.
├── .github/workflows/ci.yml
├── server/
│   ├── index.js, api.js, config.js, db.js
│   ├── routes/
│   ├── stocktakes.js, waves.js, events.js
│   ├── tracking.js, serialize.js, security.js, audit.js
│   └── setup.js, seed.js
├── test/
│   ├── util.test.js
│   └── security.test.js
├── webapp/
│   ├── index.html, login.html, register.html
│   ├── app.html, track.html, offline.html
│   ├── manifest.webmanifest, sw.js
│   └── assets/
├── database/mysql/
│   ├── schema.sql
│   ├── start-mysql.ps1, stop-mysql.ps1
├── docs/
│   ├── README.md      documentation index and reading paths
│   ├── waypoint.http  API request examples
│   └── images/
│       ├── src/       Mermaid sources
│       ├── screens/   application screenshots
│       └── *.png      architecture, ERD, inventory flow, UML and sequence
├── scripts/
├── CHANGELOG.md
├── SECURITY.md
├── LICENSE
└── README.md
```

## Notes

- The default database is `transitflow` on port `3307`.
- `database/mysql/` contains the schema and setup scripts only. The live MySQL data directory, database dumps and `.env` passwords stay local and are ignored by Git.
- Sessions are stored in MySQL and expire after 24 hours.
- `npm run db:setup` resets the database and demo data.
- The application is a course/demo project. It has not been hardened for public production use.
- Local certificates, uploads, logs, `node_modules` and runtime files are excluded from version control.

## License

This project is released under the [MIT License](LICENSE).

## Documentation

- [Documentation index](docs/README.md)
- [As-built implementation](docs/00-as-built.md)
- [Project proposal](docs/01-project-proposal.md)
- [Requirements specification](docs/02-srs.md)
- [Software architecture](docs/03-software-architecture.md)
- [UML design](docs/04-uml-design.md)
- [Database design](docs/05-database-design.md)
- [API design](docs/06-api-design.md)
- [UI/UX notes](docs/07-ui-ux-design.md)
- [Test plan](docs/08-test-plan.md)
- [Traceability matrix](docs/09-traceability-matrix.md)
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md)

The presentation file is kept locally and is not committed. The architecture, database ERD, inventory-flow, UML class and sequence images in [`docs/images/`](docs/images/) are part of the repository.
