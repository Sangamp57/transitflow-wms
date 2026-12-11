# 2. Software Requirements Specification (SRS)

**Project:** Waypoint WMS — Logistics Transit Warehouse Operation and Maintenance System  
**Version:** 1.0  
**Status:** Design baseline  
**Standard:** Structured after IEEE 830 / ISO/IEC/IEEE 29148

---

## 2.1 Introduction

### 2.1.1 Purpose

This document specifies the functional and non-functional requirements for Waypoint WMS. It is the contractual baseline for architecture, UML design, database design, API design, UI design, implementation, and testing.

### 2.1.2 Scope

Waypoint manages the operations of a single logistics transit warehouse: goods registration, inbound receiving and quality control, put-away, inventory, outbound order fulfilment, dispatch, shipment tracking, reporting, user administration, and system maintenance.

### 2.1.3 Definitions

| Term | Meaning |
|------|---------|
| **Consignment** | A group of goods sent by one customer from an origin to a destination through the transit warehouse |
| **Receipt** | The warehouse record of goods expected from and received against a consignment |
| **Put-away** | Moving received goods from the receiving/staging area to a storage location |
| **SKU** | Stock Keeping Unit — a uniquely identified product variant |
| **Lot / batch** | A production or shipment batch with a shared expiry/manufacture date |
| **Allocation** | Reserving available stock for an outbound order before picking |
| **FIFO / FEFO** | First-In-First-Out / First-Expired-First-Out stock selection |
| **Pick task** | Instruction to collect a quantity of a product from a specific location |
| **Package** | A physical box/pallet containing one or more picked items |
| **Shipment** | The carrier-facing movement of packages to the destination |
| **Cycle count** | A scheduled partial stock count used to verify inventory accuracy |
| **Movement ledger** | An append-only record of every stock change |
| **Notification event** | A server-sent event published after a committed change (the outbox pattern is a future scaling option) |
| **RBAC** | Role-Based Access Control |

### 2.1.4 References

- Course brief: “Development of a Logistics Transit Warehouse Operation and Maintenance System”
- [`01-project-proposal.md`](01-project-proposal.md)
- [`03-software-architecture.md`](03-software-architecture.md)
- [`04-uml-design.md`](04-uml-design.md)
- [`05-database-design.md`](05-database-design.md)
- [`06-api-design.md`](06-api-design.md)

---

## 2.2 Overall description

### 2.2.1 Product perspective

Waypoint is a new, self-contained system. It replaces paper registers and spreadsheets and integrates with a carrier tracking feed, an SMTP provider and local proof-of-delivery uploads. It does not replace the customer's ERP or accounting system; a future integration can exchange consignments, orders and invoices through APIs.

### 2.2.2 Product functions

1. Authenticate users and enforce role/permission-based access.
2. Maintain warehouse, user, product, customer, carrier, and location master data.
3. Register consignments and create inbound receipts.
4. Receive goods, record quality results and discrepancies, and put goods away.
5. Maintain real-time inventory by product, lot, location, and status.
6. Transfer stock, perform cycle counts, and adjust inventory with approval.
7. Create outbound orders, allocate stock, pick, pack, and dispatch.
8. Create shipments, ingest tracking events, manage exceptions, and capture proof of delivery.
9. Produce operational and inventory reports with exports.
10. Monitor system health, manage maintenance tickets, record backups, and notify users.

### 2.2.3 User classes

| User class | Description | Frequency |
|------------|-------------|-----------|
| Administrator | Maintains accounts, roles, settings, backups, and audit review | Daily |
| Warehouse Manager | Oversees operations, approves adjustments, monitors KPIs, runs reports | Daily |
| Inbound Clerk | Receives and quality-checks goods, creates put-away tasks | Continuous |
| Inventory Officer | Maintains stock accuracy, locations, transfers, cycle counts | Daily |
| Outbound Clerk | Processes orders, picking, packing, dispatch, shipments | Continuous |
| Auditor | Read-only access to reports, movement history, audit logs | Periodic |
| Carrier System | External machine actor posting tracking events | Event-driven |

### 2.2.4 Operating environment

- Modern browsers: Chrome, Edge, Firefox (latest two versions).
- Desktop terminals (1366×768 or higher) and rugged handhelds/tablets (responsive layout).
- USB/Bluetooth barcode scanners in keyboard-wedge mode.
- Server: Windows or Linux host with Node.js 18+ and MySQL 8.0; local uploads directory.
- Network: warehouse LAN/Wi-Fi with internet access for carrier integration.

### 2.2.5 Design and implementation constraints

- All timestamps stored in UTC and rendered in the warehouse timezone.
- All stock changes must be transactional and auditable.
- The system must run on a single local machine with Node.js and MySQL for the prototype.
- Passwords must never be stored or logged in plaintext.
- Public endpoints must use HTTPS in non-development environments.
- The UI must remain usable on a 10-inch tablet.
- The API must be versioned under `/api/v1`.

### 2.2.6 Assumptions and dependencies

- Barcode scanners behave as keyboard input; camera scanning is optional.
- Carrier APIs support either polling or webhooks; manual tracking events are always available.
- Email/SMS delivery is best-effort and does not block warehouse transactions.
- The initial deployment serves one warehouse; the schema supports more.
- The reporting queries run against the same MySQL database in release 1.

---

## 2.3 Functional requirements

Priority: **M** = must have (release 1), **S** = should have, **C** = could have.

### 2.3.1 User and administration management (UM)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-UM-01 | The system shall authenticate users with email and password and create a server-side session token. | M | Valid credentials return a session token; invalid credentials return 401; the session expires after the configured lifetime (24 hours by default, extended when "remember me" is selected). |
| FR-UM-02 | The system shall lock an account after five consecutive failed logins within 15 minutes. | M | Sixth attempt returns a locked message; lock expires after 30 minutes or is cleared by an administrator. |
| FR-UM-03 | Administrators shall create, edit, deactivate, reactivate, and reset passwords for users. | M | Deactivated users cannot log in; email and employee code remain unique; password reset forces change at next login. |
| FR-UM-04 | Administrators shall assign one or more roles to a user and manage role-permission mappings. | M | Effective permissions are the union of role permissions; changes apply at next request/token refresh. |
| FR-UM-05 | Users shall view and update their own profile and change their password. | M | Current password is required; new password meets policy; other sessions are revoked after change. |
| FR-UM-06 | The system shall record an audit entry for every security-sensitive and stock-changing action. | M | Audit entry contains actor, action, entity, before/after values, IP, user agent, timestamp. |
| FR-UM-07 | Administrators and auditors shall search and export audit logs by user, action, entity, and date range. | M | Filtered results are paginated; CSV export contains the same rows as the filter. |
| FR-UM-08 | Administrators shall view and update system settings (warehouse identity, timezone, password policy, low-stock and expiry thresholds, carrier credentials reference). | S | Settings changes are validated and audited; secrets are not returned by the API. |
| FR-UM-09 | Administrators shall trigger and monitor database backup records. | S | Backup record shows type, status, start/end, size, storage location; failures show an error. |

### 2.3.2 Goods registration (GR)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-GR-01 | Users with permission shall create, edit, deactivate, and search product categories in a hierarchy. | M | Category names are unique among siblings; a category with active products cannot be deleted. |
| FR-GR-02 | Users with permission shall create, edit, deactivate, and search products/SKUs. | M | SKU and barcode are unique; required fields validated; deactivated products cannot be added to new receipts/orders. |
| FR-GR-03 | Product records shall store name, description, category, unit of measure, barcode, weight, dimensions, volume, hazmat flag, temperature requirement, shelf life, and reorder level. | M | Invalid dimensions/weights are rejected; barcode scan finds the product. |
| FR-GR-04 | Users with permission shall maintain customers (goods owners) with contact and address information. | M | Customer code and email are validated; deactivation preserves historical records. |
| FR-GR-05 | Users with permission shall register a consignment with origin, destination, transport mode, expected arrival, customer, and item lines. | M | Consignment number is unique; at least one line is required; quantity must be positive. |
| FR-GR-06 | Users shall attach documents/images to products, consignments, receipts, shipments, and maintenance tickets. | S | Allowed types and size limits enforced; files stored in the local uploads directory; metadata recorded. |
| FR-GR-07 | Users shall search and filter goods, customers, and consignments by code, name, status, and date. | M | Results paginated and sortable; filters combine correctly. |
| FR-GR-08 | Users shall generate and print a barcode/QR label for a product, receipt line, package, or shipment. | S | Label encodes the unique business code; printed label scans back to the same record. |
| FR-GR-09 | The system shall support CSV import of products and customers with row-level validation results. | C | Valid rows are imported; invalid rows are reported with line numbers and reasons. |

### 2.3.3 Inbound management (IB)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-IB-01 | Inbound clerks shall create a goods receipt manually or from a consignment. | M | Receipt number is unique; consignment lines pre-fill expected quantities; receipt starts in DRAFT. |
| FR-IB-02 | Clerks shall mark a receipt as ARRIVED when the truck/consignment reaches the dock. | M | State transition is valid; arrival timestamp and user are recorded. |
| FR-IB-03 | Clerks shall record received, damaged, and short quantities per receipt line. | M | Received + damaged cannot exceed expected; short quantity is derived/validated; discrepancies require a reason. |
| FR-IB-04 | Clerks shall perform a quality check per line: pass, fail, or quarantine. | M | Failed/quarantined quantity is excluded from available stock and routed to a quarantine location. |
| FR-IB-05 | The system shall create put-away tasks with a suggested storage location based on zone compatibility and available capacity. | M | Suggestion respects temperature/hazmat constraints and location status; clerk can override with a reason. |
| FR-IB-06 | Clerks shall confirm put-away by scanning the location and goods, completing the task. | M | On completion, inventory increases at the destination and a PUTAWAY movement is recorded. |
| FR-IB-07 | The system shall enforce the receipt lifecycle: DRAFT → ARRIVED → RECEIVING → QUALITY_CHECK → PUTAWAY → COMPLETED, with CANCELLED only before receiving starts. | M | Invalid transitions are rejected with a clear error. |
| FR-IB-08 | The system shall record discrepancies (damage, shortage, overage, wrong item) with notes and optional attachments. | M | Discrepancy is linked to receipt line and appears in the daily report. |
| FR-IB-09 | Clerks shall scan receipt, product, and location barcodes to perform receiving and put-away. | S | Scan populates the matching field; unknown codes show a non-blocking error and allow manual entry. |
| FR-IB-10 | Managers shall view inbound workload and overdue receipts on the dashboard. | S | Counts by status and aging are correct for the selected date range. |

### 2.3.4 Inventory management (INV)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-INV-01 | Users shall view real-time stock by product, warehouse, zone, location, lot, and status. | M | Quantities reflect committed transactions; filters and pagination work. |
| FR-INV-02 | The system shall calculate available quantity as on-hand minus allocated minus blocked/damaged. | M | Available never negative; API and UI show the same value. |
| FR-INV-03 | Inventory officers shall create, edit, block, unblock, and deactivate storage locations. | M | A location with stock cannot be deactivated; capacity fields validated. |
| FR-INV-04 | Inventory officers shall request stock transfers between locations and managers shall approve/complete them. | M | Source has sufficient unallocated stock; completion updates both locations atomically; transfer movements recorded. |
| FR-INV-05 | Inventory officers shall schedule cycle counts by warehouse, zone, or location range. | M | Count lines snapshot system quantity at generation; duplicate active counts for the same location are prevented. |
| FR-INV-06 | Counters shall record counted quantities; the system shall calculate variance and require recount above a configurable threshold. | M | Variance = counted − system; recount status enforced; completed count cannot be edited. |
| FR-INV-07 | Inventory officers shall request adjustments for damage, loss, found stock, expiry, or data correction; managers shall approve or reject. | M | Adjustment cannot make stock negative; approval applies the change and writes a movement; rejection requires a reason. |
| FR-INV-08 | Users shall view the movement history for a product, lot, location, or document. | M | Append-only ledger; entries cannot be edited or deleted through the API. |
| FR-INV-09 | The system shall generate low-stock, expiring-lot, aging, and blocked-stock alerts. | S | Alerts use configured thresholds; each alert links to the affected inventory. |
| FR-INV-10 | Users shall view current allocations and reservations by order and inventory item. | M | Released/cancelled allocations no longer reduce availability. |
| FR-INV-11 | Users shall export filtered inventory and movement data to CSV. | S | Export respects filters and does not expose data beyond the user's permissions. |

### 2.3.5 Outbound management (OB)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-OB-01 | Outbound clerks shall create, edit, cancel, and search outbound orders with customer, destination, requested ship date, priority, and lines. | M | Order number unique; at least one line; quantity positive; cancelled order releases allocations. |
| FR-OB-02 | The system shall check available stock when an order is submitted and report shortages per line. | M | Shortage report lists requested, available, and short quantity without changing stock. |
| FR-OB-03 | The system shall allocate stock using FIFO by default and FEFO when expiry dates exist. | M | Allocation consumes oldest eligible stock first; allocated quantity never exceeds available; partial allocation is supported with manager approval. |
| FR-OB-04 | The system shall generate pick tasks grouped by location and assign them to a user or wave. | M | One task per allocation/location; tasks are ordered by aisle/rack for efficient picking; assignment is auditable. |
| FR-OB-05 | Pickers shall confirm picked quantity and report short picks or damaged items. | M | Confirmed pick updates allocation and moves stock to dispatch staging; short pick creates an exception/backorder. |
| FR-OB-06 | Packers shall create packages, add picked items, record weight/dimensions, and seal packages. | M | A line cannot be packed beyond picked quantity; sealed package cannot be modified without an override. |
| FR-OB-07 | Dispatch shall be blocked until all order lines are picked and packed or explicitly short-closed by a manager. | M | Dispatch validation returns all blocking reasons; override requires manager permission and a reason. |
| FR-OB-08 | Dispatch shall create or link a shipment, assign a carrier and service level, and record handover. | M | Shipment number and tracking number unique; stock is removed from staging on dispatch; shipment status becomes PICKED_UP/IN_TRANSIT. |
| FR-OB-09 | Managers shall view outbound workload, ageing orders, and dispatch SLA compliance. | S | Dashboard counts and percentages match the underlying orders. |

### 2.3.6 Shipment tracking (ST)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-ST-01 | The system shall create a shipment record for every dispatched order with carrier, tracking number, service level, and destination. | M | Shipment is linked to exactly one outbound order; carrier is required. |
| FR-ST-02 | Authorised users shall add manual tracking events with status, location, time, and note. | M | Event is appended to the timeline; status transition rules are enforced; event cannot be edited after creation. |
| FR-ST-03 | The system shall ingest carrier tracking events via signed webhook and/or scheduled polling. | M | Signature is verified; duplicate external event IDs are ignored; raw payload is stored. |
| FR-ST-04 | Users shall view a shipment timeline showing all events in chronological order. | M | Timeline includes source and status; latest event determines current status. |
| FR-ST-05 | Users shall create, assign, investigate, and resolve shipment exceptions (delay, damage, loss, address, customs, refused). | M | Exception has owner and status; resolution notes required to close; open exceptions appear on dashboard. |
| FR-ST-06 | Users shall upload proof of delivery (image/PDF) and record recipient name and delivery time. | S | Delivered status requires either POD or a reason for missing POD; file is linked to shipment. |
| FR-ST-07 | The system shall notify the customer contact and relevant users when a shipment is dispatched, delayed, delivered, or returned. | S | Notification is published after commit; failure does not roll back the shipment update. |

### 2.3.7 Reports and maintenance (RM)

| ID | Requirement | Priority | Acceptance criteria |
|----|-------------|----------|---------------------|
| FR-RM-01 | Managers shall generate a daily operations report covering receipts, put-aways, dispatches, shipments, exceptions, and stock adjustments. | M | Report totals reconcile with source documents for the selected date. |
| FR-RM-02 | Managers shall generate a monthly operations report with trends and SLA metrics. | M | Month boundaries respect warehouse timezone; report can be exported. |
| FR-RM-03 | Managers shall generate inventory valuation, aging, expiry, and stock-accuracy reports. | M | Values use configured unit cost; aging buckets are configurable. |
| FR-RM-04 | Managers shall generate carrier/shipment performance reports (on-time dispatch, transit time, exception rate). | S | Metrics include sample size and date range. |
| FR-RM-05 | Users shall export reports to CSV, XLSX, or PDF and view the status of asynchronous report runs. | M | Export completes or fails with a visible status; download link expires. |
| FR-RM-06 | Managers shall view operational KPIs on a dashboard: inbound/outbound volume, open orders, stock alerts, open exceptions. | M | Dashboard refreshes at least every 60 seconds or on demand. |
| FR-RM-07 | Administrators shall view system health (API, database, disk, background jobs) and recent errors. | S | Health endpoint reports component status; no secrets are exposed. |
| FR-RM-08 | Users shall raise and track maintenance/support tickets for system, equipment, or facility issues. | S | Ticket has priority, assignee, status, and resolution notes. |
| FR-RM-09 | Users shall receive in-app notifications for approvals, low stock, exceptions, and report completion. | S | Unread count is shown; marking as read is persisted. |
| FR-RM-10 | The system shall retain audit logs and movement history for at least two years. | M | Retention policy documented; archival job does not delete within retention. |

---

## 2.4 Business rules

| ID | Rule |
|----|------|
| BR-01 | SKU, barcode, customer code, consignment number, receipt number, order number, shipment number, tracking number, and package number are unique. |
| BR-02 | Stock quantity can never become negative. Available quantity = on-hand − allocated − damaged/blocked. |
| BR-03 | Allocation cannot exceed available stock; partial allocation requires manager approval. |
| BR-04 | Stock selection uses FIFO by default and FEFO when an expiry date is present. |
| BR-05 | Goods cannot be put away until the relevant quantity passes quality check; failed quantity goes to quarantine. |
| BR-06 | Adjustments above the configured threshold require manager approval; the requester cannot approve their own adjustment. |
| BR-07 | Dispatch requires all order lines to be picked and packed, or a manager-authorized short-close with a reason. |
| BR-08 | Every stock change writes an immutable movement record and an audit entry in the same transaction. |
| BR-09 | Shipment events are append-only; corrections are new events, not edits. |
| BR-10 | Master data is deactivated, not hard-deleted, when referenced by history. |
| BR-11 | Users receive the least privilege required by their role; permissions are checked server-side on every request. |
| BR-12 | Carrier webhooks must be signed and idempotent by external event ID. |
| BR-13 | All business dates use the warehouse timezone for display and UTC for storage. |
| BR-14 | A shipment is overdue when its estimated delivery date has passed and status is not DELIVERED/RETURNED/CANCELLED. |
| BR-15 | Sensitive values (passwords, tokens, carrier secrets) are never written to logs or API responses. |

---

## 2.5 External interface requirements

### 2.5.1 User interfaces

- Responsive web SPA; desktop-first for data tables, tablet-friendly for receiving/picking.
- Role-based navigation and dashboards.
- Barcode input fields that accept scanner keyboard-wedge input and auto-submit.
- Consistent loading, empty, error, and permission-denied states.
- WCAG 2.1 AA contrast and keyboard navigation for core actions.

### 2.5.2 Software interfaces

| Interface | Direction | Protocol | Purpose |
|-----------|-----------|----------|---------|
| Carrier tracking feed | Outbound/inbound | HTTPS/JSON | Receive demo tracking events and status updates |
| SMTP mail provider | Outbound | SMTP | Send account and shipment notifications |
| Local upload storage | Outbound/inbound | File system | Store proof-of-delivery images under `server/uploads/` |
| MySQL | Internal | MySQL protocol | System of record for stock, orders, shipments, sessions and audit |

### 2.5.3 Hardware interfaces

- Barcode scanner (USB/Bluetooth HID) — no custom driver required.
- Label printer — browser print dialog or PDF label output.
- Optional camera scanner for handheld devices.

### 2.5.4 Communication interfaces

- HTTPS/TLS 1.2+ for all external traffic.
- JSON over REST for APIs.
- Server-Sent Events or polling for dashboard notifications (polling is sufficient for release 1).

---

## 2.6 Non-functional requirements

### 2.6.1 Performance and capacity

| ID | Requirement | Target |
|----|-------------|--------|
| NFR-PE-01 | Read API latency at normal load | p95 < 500 ms |
| NFR-PE-02 | Write API latency at normal load | p95 < 1.5 s |
| NFR-PE-03 | Inventory search response for 100k inventory rows | < 1 s with filters and pagination |
| NFR-PE-04 | Dashboard load | < 2 s on 10 Mbps |
| NFR-PE-05 | Report generation for one month of data | < 30 s; asynchronous beyond 10 s |
| NFR-PE-06 | Concurrent users | 150 active users |
| NFR-PE-07 | Daily package volume | 25,000 packages/day |
| NFR-PE-08 | Data retention | 5 years for transactions; 2 years for audit logs online |

### 2.6.2 Availability and reliability

| ID | Requirement | Target |
|----|-------------|--------|
| NFR-AV-01 | Availability during operating hours | 99.5% |
| NFR-AV-02 | Planned maintenance window | Outside 07:00–23:00 local time |
| NFR-AV-03 | RPO | ≤ 15 minutes |
| NFR-AV-04 | RTO | ≤ 4 hours |
| NFR-AV-05 | Failed carrier notification must not fail the warehouse transaction | Notification is published after commit; failures are logged and can be retried |
| NFR-AV-06 | Graceful degradation | Read-only inventory/report access if carrier integration is down |

### 2.6.3 Security

| ID | Requirement |
|----|-------------|
| NFR-SE-01 | Passwords hashed with bcrypt (cost ≥ 12) or Argon2id; never reversible. |
| NFR-SE-02 | Session tokens are stored server-side, hashed at rest and revocable at logout. |
| NFR-SE-03 | RBAC enforced on every API endpoint and reflected in UI route guards. |
| NFR-SE-04 | All input validated server-side; output encoded to prevent XSS; parameterised queries only. |
| NFR-SE-05 | Protection against OWASP Top 10; security scan with zero critical findings at release. |
| NFR-SE-06 | Rate limiting on login and webhook endpoints. |
| NFR-SE-07 | Audit trail for authentication, authorization failures, data changes, approvals, exports, and configuration changes. |
| NFR-SE-08 | Secrets stored in environment variables/secret manager; never in source control. |
| NFR-SE-09 | TLS for all non-local traffic; HSTS enabled at the edge. |
| NFR-SE-10 | Database access uses a least-privilege application account; reporting uses a read-only account. |

### 2.6.4 Usability and accessibility

| ID | Requirement |
|----|-------------|
| NFR-US-01 | A trained clerk can complete a standard receipt in under 3 minutes for 10 lines. |
| NFR-US-02 | Every destructive or irreversible action requires confirmation and, where applicable, a reason. |
| NFR-US-03 | Core workflows are keyboard-operable and scanner-friendly. |
| NFR-US-04 | WCAG 2.1 AA colour contrast for text and status badges. |
| NFR-US-05 | Error messages state what happened and what the user can do next. |

### 2.6.5 Maintainability and portability

| ID | Requirement |
|----|-------------|
| NFR-MA-01 | Modular codebase with enforced dependency rules and ≥ 70% unit-test line coverage on domain/application layers. |
| NFR-MA-02 | Database schema changes only through versioned migrations. |
| NFR-MA-03 | Structured JSON logs with correlation/trace IDs. |
| NFR-MA-04 | Configuration externalised per environment. |
| NFR-MA-05 | Application and database run in containers; no dependency on a specific cloud provider. |
| NFR-MA-06 | API changes follow semantic versioning; breaking changes require a new version. |

### 2.6.6 Compliance and data protection

| ID | Requirement |
|----|-------------|
| NFR-CO-01 | Collect only the personal data needed for warehouse operations (name, email, phone, address). |
| NFR-CO-02 | Mask personal data in exports where full details are not required. |
| NFR-CO-03 | Retain audit records per policy and support legal hold. |
| NFR-CO-04 | Document data access, backup, and deletion procedures. |

---

## 2.7 Data requirements

### 2.7.1 Core data entities

Users, roles, permissions, warehouses, zones, storage locations, customers, product categories, products, consignments, consignment items, goods receipts, receipt lines, put-away tasks, inventory items, stock movements, stock transfers, cycle counts, adjustments, outbound orders, outbound order lines, allocations, pick tasks, packages, carriers, shipments, shipment events, shipment exceptions, maintenance tickets, audit logs, notifications, report runs, attachments, settings, backups.

### 2.7.2 Data quality rules

- Every transaction references a valid master record (foreign keys enforced).
- Monetary values use `numeric(14,2)`; quantities use `numeric(14,3)`.
- Status values are validated by check constraints.
- Email addresses are syntactically validated and unique for users/customers where required.
- Dates are stored as `timestamptz`; date-only fields as `date`.
- Deletion is restricted or soft; historical transactions are never orphaned.

### 2.7.3 Reporting data

- Daily operations: receipts, lines, received/damaged/short quantities, put-aways, dispatches, shipments, exceptions, adjustments.
- Monthly: trend of volumes, SLA, exceptions, stock accuracy.
- Inventory: on-hand, available, allocated, value, aging buckets, expiry buckets, location utilisation.
- Shipment: on-time dispatch, transit time, delivery success, exception rate by carrier.

---

## 2.8 Acceptance and release criteria

Release 1 is accepted when:

1. All **M** requirements are implemented and pass their acceptance criteria.
2. End-to-end scenarios in [`08-test-plan.md`](08-test-plan.md) pass on the staging environment.
3. No open severity-1 or severity-2 defects.
4. Stock integrity tests show no negative inventory and no unexplained movement gaps.
5. Security scan has no critical findings; authentication and authorization tests pass.
6. Backup and restore drill succeeds within the RTO.
7. The traceability matrix shows every M requirement mapped to design, implementation, and a test.
8. User acceptance testing is signed off by the warehouse manager persona.

---

## 2.9 Requirements traceability

The full matrix is in [`09-traceability-matrix.md`](09-traceability-matrix.md). It maps each functional requirement to:

- the use case and UML diagrams,
- the API endpoint,
- the database tables,
- the test cases that verify it.
