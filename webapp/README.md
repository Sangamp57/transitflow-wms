# Waypoint WMS — Web Application

The `webapp/` directory contains the browser client for the Waypoint warehouse management system. It is served by the Express backend and talks to the MySQL API on the same origin; there is no static mock data layer.

Start the application from the project root:

```powershell
npm install
npm run mysql:start
npm run db:admin
npm run db:seed
npm start
```

Then open <http://localhost:3000/>.

## Pages

| Page | Purpose |
|------|---------|
| `index.html` | Public landing page with module overview, workflow and links |
| `login.html` | API-backed sign-in with role-aware sessions |
| `register.html` | Public account request; administrator approval required before first sign-in |
| `app.html` | Authenticated workspace: dashboard, goods, inbound, inventory, outbound, tracking, live map, reports, administration |
| `track.html` | Public shipment tracking by tracking number; no sign-in required |
| `offline.html` | Offline fallback shown by the service worker when the warehouse server is unreachable |

## Workspace modules

- **Dashboard** — live KPIs, throughput chart, inbound queue, dispatch risk, stock health, alerts and audit activity from MySQL.
- **Goods registration** — product catalogue with opening stock, barcode, reorder level, cost and expiry.
- **Inbound** — create receipts, record received/damaged quantities and QC, complete put-away into stock buckets.
- **Inventory** — on-hand/allocated/damaged availability, transfers, manager-approved stocktakes, adjustments, stock cards with movement history, replenishment requests, expiry workbench, location map and CSV export.
- **Outbound** — draft orders, FEFO allocation, pick waves, scan-confirmed picks, packing station and dispatch. Dispatch creates a shipment and posts stock movements.
- **Floor mode** — a scan-first, touch-first workspace for phones and tablets, with role-specific task cards and a manual code fallback.
- **Shipment tracking** — timeline, manual events, exception resolution and proof-of-delivery upload.
- **Live map** — all shipments on OpenStreetMap with server-sent position updates.
- **Reports** — generate and download CSV report runs; export audit and product data.
- **Administration** — users, roles, account approval, role/status management, password resets, audit log and persisted settings.

## Live tracking

1. Sign in as a manager, outbound clerk or administrator.
2. Open **Tracking** or **Live map** and select a shipment.
3. Choose **Share device GPS** to use the browser's location as the live position source. The browser must grant location permission; `localhost` is treated as a secure context. Choose **Stop sharing GPS** to resume simulated carrier telemetry.
4. Open **Public tracking** (`track.html`) and enter a tracking number, for example `SF5566778899` or `JD7788990011`.

The backend also exposes:

- SSE stream: `/api/v1/tracking/stream?token=<session-token>`
- Notification SSE stream: `/api/v1/events/stream?token=<session-token>`
- Device ping: `POST /api/v1/shipments/:no/gps/ping`
- Carrier webhook: `POST /api/v1/carrier/webhook/:shipmentNo` with `X-Carrier-Key` (requires `CARRIER_API_KEY`)

## Files

```text
webapp/
├── index.html               Public landing page
├── login.html               Sign-in
├── app.html                 Workspace shell
├── track.html               Public tracking page
└── assets/
    ├── css/waypoint.css  Theme, layout, responsive rules, maps and tracking
    ├── img/                 Logo and warehouse illustration
    └── js/
        ├── api.js           REST client, token storage, SSE URL helper
        ├── app.js           Workspace views, forms, maps, GPS sharing, reports
        ├── login.js         Login form and session handoff
        ├── track.js         Public tracking page and Leaflet map
        └── parallax.js      Landing/login motion and reveal effects
```

## Authentication

The API returns a bearer token on login. `api.js` stores it in `localStorage` and attaches it to every request. Sessions are stored as SHA-256 token hashes in MySQL and expire after 24 hours by default. Signing out revokes the server session and clears local storage.

The `/bootstrap` payload is filtered by the signed-in role, so hidden modules do not leak their records. Login and registration are rate-limited, repeated failed sign-ins temporarily lock the account email, and logging out, disabling a user or changing a password closes that user's notification and tracking streams.

## Account requests

New users can open `register.html` from the login page. They choose a warehouse role, submit their name, email and password, and receive a pending account. The account cannot sign in until an administrator approves it from **Administration → Users → Approve**. This keeps role assignment controlled while still giving new staff a self-service first step.

Administrators can also open the **Manage** action for a user to change their role, disable/reactivate the account, or issue a new temporary password. Every signed-in user can change their own password from the profile menu.

When an account is approved, the registration page checks the approval status every few seconds using the private request token returned by registration, then switches to **Approved by the administrator** with a sign-in link. The sequential employee code is not used for public status polling. If SMTP is configured, the approval is also emailed to the user; without SMTP the in-page status update still works.

## Inventory tools

- **Stock card** — click **Card** on an inventory row to see buckets, available quantity, stock value, turnover and the full movement history.
- **Replenishment queue** - low-stock products can be sent to a reorder workflow with Open → Ordered → Partially received → Received states. Suggested quantities use recent dispatch usage, lead time and open POs.
- **Supplier master** - supplier names, contacts, lead times and open order counts are used by purchase orders.
- **Adjustment approvals** - stock corrections are submitted as pending requests and only post after manager approval.
- **Quarantine and disposition** - damaged or expired lots can be quarantined, released or disposed with an audit trail.
- **Integrity check** - scan the inventory for negative stock, over-allocation, expired available stock and stale stocktakes.
- **Expiry workbench** - lots expiring within 60 days, with days remaining and quarantine actions.
- **Location map** - current stock grouped by storage location.
- **CSV export** - export the inventory ledger or a product stock card.
- **Barcode/QR scanner** - scan product or location codes in transfer, cycle-count, adjustment and product forms using the device camera (`html5-qrcode` via CDN).

## Purchase orders and labels

The **Replenishment queue** on the Inventory page supports the full purchasing loop. **Create PO** chooses an active supplier, expected date and order quantity, then assigns a purchase-order number. **Receive PO** records a full or partial receipt with target location and lot; partial receipts remain open until the outstanding quantity arrives. Each receipt increases the matching stock bucket and writes a `PURCHASE_RECEIPT` movement. The PO number, supplier, expected date and received/outstanding quantities stay visible on the queue row.

**Labels** on Inventory and Goods registration prints product, lot or storage-location labels. Each label contains a CODE128 barcode and a QR code, so the printed label can be scanned by the camera scanner later. Use the Copies field to print a sheet of identical labels on A4 or a label printer.

## Installable app

The client ships a web app manifest, service worker, PNG icons and an offline page. On `localhost` or an HTTPS deployment, open the profile menu and choose **Install app** (or use the browser's install icon). The workspace then opens in a standalone window and the static shell remains available offline.

Service workers and install prompts require a secure context. When the phone opens the app over plain LAN HTTP, the site still works normally, but the browser can only create a simple home-screen shortcut; use **Add to Home screen** from the browser menu. Camera scanning and device GPS also need HTTPS on a phone.

For the full phone experience, run `npm run https:setup` from the project root and restart the server. It creates a local CA and a certificate for `localhost`, `127.0.0.1` and the current LAN IP, then the server listens on HTTPS port `3443` as well as HTTP port `3000`. Install `certs/transitflow-ca.crt` as a trusted CA on the phone, then open `https://<LAN-IP>:3443`. See the root `README.md` for the exact Android/iOS steps.

## Floor mode

**Floor mode** is the phone-friendly work surface. It shows role-specific cards for the inbound dock, low stock, pick tasks, dispatch and shipment exceptions. The scan box accepts a product SKU/barcode, location, receipt number, order number or pick task.

- Camera scanning uses `html5-qrcode` and needs HTTPS or `localhost`.
- Manual entry always works, including the phone's plain LAN HTTP address.
- Product scans expose stock card, count, transfer and reorder actions.
- Receipt, order and pick-task scans open the next action directly.
- Task confirmations update the order, allocation and wave state immediately.

## Stocktake approval

The **Stocktakes** view under Warehouse supports the full count lifecycle:

1. **Plan** a count for a zone (`STO-A`, `STO-B`, `STO-C`, `RCV`, `DSP`, `QUA`), a category, a single product or all stock.
2. **Count** every location and lot. The system snapshots the quantity and reserved/damaged units.
3. **Submit** for manager approval. Stock is not changed at this point.
4. **Approve** or reject. Approval posts the counted quantities, writes `CYCLE_COUNT` movements and records the reviewer and note. Rejected counts can be recounted. Overlapping open counts are blocked, and approval is rejected if stock changed after the snapshot.

A quick **Count** action on an inventory row creates a single-product stocktake across all of its buckets.

## Wave picking and packing

The **Waves & packing** view groups allocated or picking orders into a wave:

- **Create wave** chooses orders and a carrier.
- **Start picking** moves the wave into the pick queue.
- **Pick list** supports scanning a task number, SKU, barcode or location; each scan highlights the matching pick and confirms it.
- When every task is picked, the wave becomes **Ready to pack**.
- **Packing station** records the package count and packing note, then marks the orders as ready for dispatch.
- Existing per-order dispatch remains available from **Outbound**.

## Real-time events

The app opens `/api/v1/events/stream` after sign-in. New notifications update the bell, badge and a toast immediately; the affected view reloads in the background. If the stream drops, the client reconnects automatically and a 45-second polling fallback refreshes the workspace.

## Roles

| Role | Permissions |
|------|-------------|
| Warehouse Manager | All modules (`*`) |
| Administrator | All modules (`*`) |
| Inbound Clerk | Inbound, goods, inventory |
| Inventory Officer | Inventory, goods |
| Outbound Clerk | Outbound, shipment, inventory |
| Auditor | Reports, audit |

The sidebar and action buttons follow the same permissions returned by the API; the server enforces them independently.
