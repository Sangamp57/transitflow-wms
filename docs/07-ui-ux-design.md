# 7. UI/UX Design

**Product:** Waypoint WMS  
**Primary devices:** Desktop terminal (1366×768+), tablet/handheld (10-inch), barcode scanner (keyboard wedge)

---

## 7.1 UX goals

1. **Fast, error-resistant warehouse work.** Receiving and picking should be usable with a scanner and minimal typing.
2. **Answer “what do I do next?” immediately.** Every role sees a queue-oriented dashboard, not a generic analytics page.
3. **Make state obvious.** Status colours, counts, and timestamps are always visible; irreversible actions are confirmed.
4. **Prevent mistakes before they happen.** Disable invalid actions, show available quantities, validate scans inline, and require reasons for overrides.
5. **Traceable by design.** Detail screens show who did what and when, with links to source documents.
6. **Works on the warehouse floor.** Large touch targets, high contrast, no hover-only actions, keyboard-first flows.

---

## 7.2 Personas and primary tasks

| Persona | Environment | Primary tasks | Design implications |
|---------|-------------|---------------|---------------------|
| **Wang Fang — Inbound Clerk** | Receiving dock, tablet + scanner | Arrive receipt, scan lines, record damage, QC, print labels | Large scan field, auto-advance, one-hand layout, minimal modal dialogs |
| **Zhang Min — Inventory Officer** | Office + warehouse floor | Check stock, transfer, cycle count, adjust | Powerful filters, location context, variance highlighting |
| **Chen Jie — Outbound Clerk** | Packing bench, desktop | Allocate orders, print pick lists, pack, dispatch | Batch actions, shortage visibility, carrier selection, print-friendly views |
| **Li Wei — Warehouse Manager** | Office, desktop | Monitor KPIs, approve adjustments, handle exceptions | Dashboard, approval inbox, drill-down reports |
| **System Administrator** | Office, desktop | Manage users/roles, settings, backups, audit | Dense tables, clear permission matrix, dangerous-action confirmations |
| **Auditor** | Office, desktop | Review history and reports | Read-only badges, advanced filters, export |

---

## 7.3 Information architecture

```text
Login
└── Workspace (role-based)
    ├── Dashboard
    ├── Goods
    │   ├── Products
    │   ├── Categories
    │   ├── Customers
    │   └── Consignments
    ├── Inbound
    │   ├── Receipts
    │   ├── Receiving workspace
    │   └── Put-away tasks
    ├── Inventory
    │   ├── Stock on hand
    │   ├── Locations
    │   ├── Transfers
    │   ├── Cycle counts
    │   ├── Adjustments
    │   └── Movement history
    ├── Outbound
    │   ├── Orders
    │   ├── Allocation
    │   ├── Pick tasks
    │   ├── Packing
    │   └── Dispatch
    ├── Tracking
    │   ├── Shipments
    │   ├── Tracking timeline
    │   └── Exceptions
    ├── Reports
    │   ├── Daily operations
    │   ├── Monthly operations
    │   ├── Inventory valuation/aging
    │   ├── Shipment performance
    │   └── Report runs
    └── Administration
        ├── Users
        ├── Roles & permissions
        ├── Audit logs
        ├── Settings
        ├── Backups
        └── Maintenance tickets
```

Navigation items are hidden when the role lacks the corresponding read permission.

---

## 7.4 Screen inventory

| ID | Screen | Role(s) | Key elements |
|----|--------|---------|--------------|
| S-01 | Login | All | Email, password, error, lockout message |
| S-02 | Dashboard | Manager, Admin, Auditor | KPI cards, inbound/outbound queues, alerts, open exceptions |
| S-03 | Inbound queue | Inbound Clerk, Manager | Filters, status chips, arrival aging, scan receipt |
| S-04 | Receiving workspace | Inbound Clerk | Header, line list, scan input, quantity fields, QC, discrepancy |
| S-05 | Put-away queue | Inbound Clerk | Task list, suggested location, scan confirm |
| S-06 | Products | Admin, Manager, Inbound | Search, category filter, active toggle, label print |
| S-07 | Consignments | Inbound, Manager | Status, customer, expected arrival, lines |
| S-08 | Inventory list | Inventory, Manager, Auditor | Stock, available, location, lot, expiry, alerts |
| S-09 | Location map/list | Inventory | Zone tree, occupancy, block/unblock |
| S-10 | Transfer detail | Inventory, Manager | Source/destination, lines, approval, complete |
| S-11 | Cycle count | Inventory, Manager | Count sheet, variance, recount, approval |
| S-12 | Adjustment request | Inventory, Manager | Item, delta, reason, approval |
| S-13 | Movement history | All read roles | Date, product, location, type, reference, actor |
| S-14 | Outbound orders | Outbound, Manager | Status, ship date, priority, shortage badge |
| S-15 | Order detail/allocation | Outbound, Manager | Lines, availability, allocate, pick tasks |
| S-16 | Pick workspace | Outbound | Task card, location, quantity, scan, short pick |
| S-17 | Packing | Outbound | Picked items, package builder, weight/dimensions, seal |
| S-18 | Dispatch | Outbound, Manager | Validation checklist, carrier, tracking, handover |
| S-19 | Shipments | Outbound, Manager, Auditor | Status, carrier, ETA, exception indicator |
| S-20 | Tracking timeline | Outbound, Manager, Auditor | Chronological events, source, location, POD |
| S-21 | Exceptions | Manager, Outbound | Open/investigating, assignee, resolution |
| S-22 | Reports | Manager, Auditor | Date range, report cards, run/export |
| S-23 | Report runs | Manager, Auditor | Status, format, download, retry |
| S-24 | Users | Admin | Search, roles, status, reset password |
| S-25 | Roles & permissions | Admin | Permission matrix by module |
| S-26 | Audit logs | Admin, Auditor | Actor, action, entity, before/after, export |
| S-27 | Settings | Admin | Warehouse, thresholds, notifications |
| S-28 | Maintenance tickets | Admin, Manager | Priority, assignee, status, resolution |
| S-29 | Notifications | All | Unread badge, list, mark read |

---

## 7.5 Key wireframes

### 7.5.1 Dashboard (Warehouse Manager)

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ ☰ Waypoint WMS        Shanghai Transit Hub        🔔 4      Li Wei  ▼   │
├──────────────┬──────────────────────────────────────────────────────────────┤
│ Dashboard    │  Good morning, Li Wei                    Thu, 05 Nov 2026    │
│ Goods        │                                                              │
│ Inbound      │  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ │
│ Inventory    │  │ Receiving  │ │ Open       │ │ Dispatch   │ │ Exceptions │ │
│ Outbound     │  │ today      │ │ orders     │ │ due today  │ │ open       │ │
│ Tracking     │  │    18      │ │    27      │ │    12      │ │     3      │ │
│ Reports      │  │ 4 overdue  │ │ 3 shortage │ │ 2 at risk  │ │ 1 critical │ │
│ Admin        │  └────────────┘ └────────────┘ └────────────┘ └────────────┘ │
│              │                                                              │
│              │  ┌─ Inbound queue ─────────────┐ ┌─ Outbound at risk ──────┐ │
│              │  │ RCV-0041  ARRIVED   2h ago  │ │ SO-0052  HIGH  18:00    │ │
│              │  │ RCV-0042  RECEIVING 45m ago │ │ SO-0053  HIGH  overdue  │ │
│              │  │ RCV-0043  PUTAWAY   15m ago │ │ SO-0054  NORMAL 20:00   │ │
│              │  └─────────────────────────────┘ └─────────────────────────┘ │
│              │                                                              │
│              │  ┌─ Stock alerts ──────────────┐ ┌─ Shipment exceptions ───┐ │
│              │  │ SKU-EL-1001  below reorder  │ │ SHP-0091  DELAY         │ │
│              │  │ LOT-AP-2601  expires in 21d │ │ SHP-0094  ADDRESS_ISSUE │ │
│              │  └─────────────────────────────┘ └─────────────────────────┘ │
└──────────────┴──────────────────────────────────────────────────────────────┘
```

Design notes: cards are links; “at risk” uses amber, “overdue” red; the dashboard shows an “as of” timestamp and refreshes every 60 seconds.

### 7.5.2 Receiving workspace (Inbound Clerk)

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ ← Receipts            RCV-2026-0041  ARRIVED          Expected: 06 Nov     │
│ Customer: Shanghai E-Commerce Co.        Dock: D-03      18 lines          │
├─────────────────────────────────────────────────────────────────────────────┤
│ Scan product or receipt line: [ 8901001000011___________ ]  🔍            │
│                                                                             │
│ Line  Product             Expected  Received  Damaged  QC        Status     │
│ ─────────────────────────────────────────────────────────────────────────── │
│ 1     SKU-EL-1001         120       [ 120 ]   [  0 ]   [PASSED▼]  READY    │
│       Wireless Router      lot LOT-EL-2601   exp 2027-11-05                │
│ 2     SKU-EL-1002          80       [  78 ]   [  2 ]   [PASSED▼]  READY    │
│       USB-C Hub            lot LOT-EL-2602   ⚠ discrepancy required         │
│ 3     SKU-AP-2001          50       [   0 ]   [  0 ]   [PENDING▼] PENDING  │
│                                                                             │
│ ┌─ Discrepancy ───────────────────────────────────────────────────────────┐ │
│ │ Type: [DAMAGE ▼]  Qty: [ 2 ]  Note: [ Two boxes crushed at corner    ] │ │
│ │ Attachment: [ Upload photo ]                           [ Add ]          │ │
│ └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                             │
│ [ Save draft ]                      [ Cancel receipt ]  [ Complete receiving ]│
└─────────────────────────────────────────────────────────────────────────────┘
```

Design notes: the scan field is focused on entry; a successful scan highlights the matching line and moves to the quantity field; pressing Enter confirms the line and returns focus to scan. “Complete receiving” validates all lines and generates put-away tasks.

### 7.5.3 Put-away queue

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Put-away tasks                          [ Scan location ]   Filter: PENDING │
├─────────────────────────────────────────────────────────────────────────────┤
│ Task         Product          Qty   Suggested location   Assigned   Action  │
│ PUT-0071     SKU-EL-1001      120   STO-A-01-01 (A-01-1)   Wang Fang  [Start]│
│ PUT-0072     SKU-EL-1002       76   STO-A-01-02 (A-01-2)   Wang Fang  [Start]│
│ PUT-0073     SKU-AP-2001       50   STO-B-01-01 (B-01-1)   —          [Assign]│
└─────────────────────────────────────────────────────────────────────────────┘
```

Start opens a scanner-first confirmation card: scan location → scan product → enter quantity → confirm. Capacity and temperature/hazmat compatibility are shown; an override requires a reason.

### 7.5.4 Inventory list

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Inventory                                                       [ Export ]  │
│ Search: [ router              ]  Zone: [All ▼]  Status: [AVAILABLE ▼]      │
│ Alert: (•) All  ( ) Low stock  ( ) Expiring  ( ) Blocked                   │
├─────────────────────────────────────────────────────────────────────────────┤
│ SKU          Product          Location       Lot          On hand  Avail.  │
│ SKU-EL-1001  Wireless Router  STO-A-01-01    LOT-EL-2601  120       90     │
│ SKU-EL-1002  USB-C Hub        STO-A-01-02    LOT-EL-2602   76       76     │
│ SKU-AP-2001  Cotton T-Shirt   STO-B-01-01    LOT-AP-2601   35       35     │
│                                                                             │
│ Selected: SKU-EL-1001 / STO-A-01-01                                         │
│ [ Transfer ]  [ Adjust ]  [ View movements ]  [ Print label ]              │
└─────────────────────────────────────────────────────────────────────────────┘
```

Design notes: available quantity is visually distinct from on-hand; clicking a row opens a drawer with allocation and movement history.

### 7.5.5 Order allocation and pick tasks

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ SO-2026-0052  HIGH     Customer: Shenzhen Electronics     Ship: 06 Nov     │
│ Status: ALLOCATED       Destination: No. 8 Keji Road, Shenzhen              │
├─────────────────────────────────────────────────────────────────────────────┤
│ Line  Product         Ordered  Allocated  Picked  Shortage  Location        │
│ 1     SKU-EL-1001     30       30         0       0         STO-A-01-01      │
│ 2     SKU-EL-1002     10       10         0       0         STO-A-01-02      │
│                                                                             │
│ Pick tasks                                                                  │
│ Task       Location       Product        Qty   Assignee     Status          │
│ PK-0031    STO-A-01-01    SKU-EL-1001    30    Chen Jie     PENDING         │
│ PK-0032    STO-A-01-02    SKU-EL-1002    10    Chen Jie     PENDING         │
│                                                                             │
│ [ Print pick list ]  [ Assign wave ]              [ Start picking ]         │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 7.5.6 Pick workspace (handheld)

```text
┌───────────────────────────────┐
│ PK-0031        Task 1 of 2    │
│ Location  STO-A-01-01         │
│ Aisle A · Rack 01 · Bin 01    │
│                               │
│ SKU-EL-1001                   │
│ Wireless Router               │
│ Pick: 30                      │
│                               │
│ [ Scan location ]  ✓          │
│ [ Scan product  ]  ________   │
│ Qty picked: [ 30 ]            │
│                               │
│ [ Report short pick ]         │
│ [ Confirm pick ]              │
└───────────────────────────────┘
```

Design notes: thumb-friendly buttons, large type, offline-tolerant form state (retry on reconnect), no horizontal scrolling.

### 7.5.7 Shipment timeline

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ SHP-2026-0001    SF Express    Tracking: SF1234567890    [ Copy link ]     │
│ Status: DELIVERED        ETA: 04 Nov        Delivered: 04 Nov 14:20        │
├─────────────────────────────────────────────────────────────────────────────┤
│ ● Delivered            04 Nov 14:20   Beijing Retail Group   CARRIER_API    │
│ │  Delivered to recipient · POD [view]                                      │
│ ● Out for delivery     04 Nov 08:10   Beijing Chaoyang       CARRIER_API    │
│ ● In transit           03 Nov 20:05   Suzhou Sort Centre     CARRIER_API    │
│ ● Picked up            03 Nov 16:40   Shanghai Transit Hub   CARRIER_API    │
│ ● Label created        02 Nov 10:12   Shanghai Transit Hub   SYSTEM         │
│                                                                             │
│ [ Raise exception ]  [ Add manual event ]  [ Upload POD ]                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 7.5.8 Reports

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Reports                                                                     │
│ ┌ Daily operations ───────────┐ ┌ Monthly operations ────────┐             │
│ │ Receipts, put-aways,        │ │ Trends, SLA, exceptions    │             │
│ │ dispatches, exceptions      │ │ [ Oct 2026 ▼ ]  [ Run ]    │             │
│ │ [ 05 Nov 2026 ]   [ Run ]   │ └────────────────────────────┘             │
│ └─────────────────────────────┘                                             │
│ ┌ Inventory valuation/aging ──┐ ┌ Shipment performance ──────┐             │
│ │ Value, aging, expiry        │ │ On-time, transit time      │             │
│ │ [ Run ]                     │ │ [ Run ]                    │             │
│ └─────────────────────────────┘ └────────────────────────────┘             │
│                                                                             │
│ Recent runs                                                                 │
│ MONTHLY_OPERATIONS  Oct 2026  PDF  COMPLETED  [ Download ]                 │
│ DAILY_OPERATIONS    04 Nov    CSV  COMPLETED  [ Download ]                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 7.6 Design system

### 7.6.1 Colour tokens

| Token | Value | Use |
|-------|-------|-----|
| `--color-primary` | `#0F6B8F` | Primary buttons, active navigation |
| `--color-primary-dark` | `#0A4E69` | Hover, headings |
| `--color-accent` | `#F2A93B` | Warnings, attention |
| `--color-success` | `#2E7D32` | Completed, delivered, available |
| `--color-warning` | `#B26A00` | At risk, low stock, pending approval |
| `--color-danger` | `#C62828` | Overdue, damaged, exceptions, destructive actions |
| `--color-info` | `#1565C0` | Informational badges |
| `--color-bg` | `#F5F7F9` | App background |
| `--color-surface` | `#FFFFFF` | Cards, tables, dialogs |
| `--color-text` | `#1F2933` | Primary text |
| `--color-text-muted` | `#5F6B7A` | Secondary text |
| `--color-border` | `#D9E1E8` | Dividers, table borders |

Status is never communicated by colour alone; every badge includes a label and an icon where useful.

### 7.6.2 Typography

| Style | Size / weight | Use |
|-------|---------------|-----|
| Display | 28 px / 600 | Page title |
| H1 | 22 px / 600 | Section title |
| H2 | 18 px / 600 | Card title |
| Body | 14 px / 400 | Default |
| Body strong | 14 px / 600 | Emphasis, table headers |
| Caption | 12 px / 400 | Metadata, timestamps |
| Mono | 13 px / 400 | Barcodes, tracking numbers, IDs |

Use a system font stack; ensure tabular numerals for quantities.

### 7.6.3 Spacing and layout

- 4 px base grid; common spacing 8, 12, 16, 24, 32.
- Max content width 1440 px; tables use full width.
- Sidebar 240 px expanded, 64 px collapsed.
- Cards use 8 px radius, 1 px border, subtle shadow.
- Form controls 36–40 px high; touch targets ≥ 44 px on handheld layouts.

### 7.6.4 Components

| Component | Behaviour |
|-----------|-----------|
| `StatusBadge` | Colour + label; consistent mapping per document type |
| `ScanField` | Auto-focus, Enter submits, shows inline match/error, clears on success |
| `QuantityInput` | Decimal, unit suffix, validation against available/expected |
| `DataTable` | Sticky header, column chooser, server pagination, bulk selection |
| `FilterBar` | Saved filters, clear-all, active filter chips |
| `Drawer` | Detail without losing list context |
| `ConfirmDialog` | Destructive action requires reason where applicable |
| `EmptyState` | Explains why empty and offers the next action |
| `AuditTrail` | Before/after diff, actor, timestamp |
| `Timeline` | Chronological events with source and location |
| `KpiCard` | Value, delta, “as of”, link |

---

## 7.7 Interaction patterns

### 7.7.1 Scanner-first input

1. Scan field is focused by default.
2. Scanner sends the code plus Enter.
3. System looks up the code; success shows a green check and advances to quantity.
4. Unknown code shows an inline error and keeps the value selected for correction.
5. After quantity confirmation, focus returns to the scan field.

### 7.7.2 Validation

- Validate on blur and on submit; never block typing.
- Show field-level messages and a summary at the top for long forms.
- Server validation errors map back to fields by `field` path.
- Business-rule errors (e.g. insufficient stock) show the current value and the requested value.

### 7.7.3 Destructive and irreversible actions

- Cancel receipt/order, reject adjustment, deactivate user, dispatch override: confirmation dialog with consequences and a required reason for overrides.
- Show the affected document numbers and quantities.
- After success, show a toast with a link to the updated document.

### 7.7.4 Loading and background work

- Tables show skeleton rows.
- Report runs show a progress/status badge; the user can leave the page.
- Buttons enter a loading state and are disabled to prevent double submission.
- Long-running dispatch shows step progress: validate → release stock → create shipment → notify.

### 7.7.5 Empty, error, and permission states

| State | Design |
|-------|--------|
| Empty list | Illustration + “No receipts match these filters” + clear filters |
| No data yet | “Create your first receipt” with a primary action |
| Network error | Inline retry; keep unsaved form values |
| 403 | “You do not have permission for this action” + contact administrator |
| 409 stale version | “This record changed. Reload to see the latest version.” |
| 422 business rule | Specific message with the violating values |
| 503 dependency | “Carrier service is unavailable. The shipment was saved; tracking will retry.” |

---

## 7.8 Accessibility and responsiveness

- WCAG 2.1 AA contrast; focus rings visible on all interactive elements.
- All actions reachable by keyboard; tables support arrow-key navigation.
- Form labels are associated; errors use `aria-describedby`.
- No information conveyed by colour alone.
- Reduced-motion preference respected.
- Responsive breakpoints:
  - ≥ 1200 px: full sidebar, multi-column dashboard.
  - 768–1199 px: collapsed sidebar, two-column cards.
  - < 768 px: bottom navigation for picking/receiving, single-column forms, sticky action bar.
- Print styles for pick lists, receipts, labels, and reports.

---

## 7.9 Screen-to-requirement mapping

| Screen | Requirements |
|--------|--------------|
| S-01 Login | FR-UM-01, FR-UM-02 |
| S-02 Dashboard | FR-RM-06, FR-INV-09, FR-IB-10, FR-OB-09 |
| S-03/S-04 Receiving | FR-IB-01 … FR-IB-05, FR-IB-08, FR-IB-09 |
| S-05 Put-away | FR-IB-05 … FR-IB-07 |
| S-06/S-07 Goods | FR-GR-01 … FR-GR-09 |
| S-08/S-09 Inventory | FR-INV-01 … FR-INV-03, FR-INV-09, FR-INV-11 |
| S-10 Transfers | FR-INV-04, FR-INV-08 |
| S-11 Cycle count | FR-INV-05, FR-INV-06 |
| S-12 Adjustments | FR-INV-07, BR-06 |
| S-13 Movements | FR-INV-08 |
| S-14/S-15 Orders | FR-OB-01 … FR-OB-04 |
| S-16 Picking | FR-OB-05 |
| S-17 Packing | FR-OB-06 |
| S-18 Dispatch | FR-OB-07, FR-OB-08, FR-ST-01 |
| S-19/S-20 Tracking | FR-ST-02 … FR-ST-06 |
| S-21 Exceptions | FR-ST-05 |
| S-22/S-23 Reports | FR-RM-01 … FR-RM-05 |
| S-24/S-25 Users/roles | FR-UM-03, FR-UM-04 |
| S-26 Audit | FR-UM-06, FR-UM-07 |
| S-27 Settings | FR-UM-08 |
| S-28 Maintenance | FR-RM-07, FR-RM-08 |
| S-29 Notifications | FR-RM-09 |
