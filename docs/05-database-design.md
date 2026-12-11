# 5. Database Design

**Implementation:** MySQL 8.0 — `database/mysql/schema.sql`, loaded by `server/seed.js`  
The MySQL schema is the single source of truth for the running application. The data model below uses database-neutral table and column names. A few tables in this design, such as `outbox_events`, describe a future scaling option rather than the current schema; see [`00-as-built.md`](00-as-built.md).

---

## 5.1 Design goals

1. **Correctness first.** Stock can never go negative; allocations cannot exceed available quantity.
2. **Traceability.** Every stock change is recorded in an append-only ledger with actor, time, reference, and locations.
3. **Referential integrity.** Foreign keys protect all relationships; master data with history is deactivated rather than deleted.
4. **Auditability.** `audit_logs`, `stock_movements`, and `shipment_events` are immutable at the database level.
5. **Performance.** Indexes target the operational queries (scan by barcode, stock by product/location, queues by status/date).
6. **Reporting without a separate warehouse.** Read-only views provide daily/monthly aggregates while the OLTP schema stays normalised.
7. **Safe concurrency.** Row locking plus optimistic `version` columns prevent lost updates.

---

## 5.2 Entity-relationship overview

The schema is presented as four domains below; the Mermaid ERD shows the core operational relationships across products, stock, receipts, orders and shipments.

![Core inventory and order ERD](images/database-erd.png)

*Mermaid source: [`images/src/database-erd.mmd`](images/src/database-erd.mmd).*

### 5.2.1 Core and reference data


Covers users/roles/permissions, warehouse locations, products/categories, customers, inventory, and the movement ledger.

### 5.2.2 Inbound


Covers consignments, goods receipts, receipt lines, discrepancies, and put-away tasks.

### 5.2.3 Outbound and tracking


Covers outbound orders, allocations, pick tasks, packages, carriers, shipments, tracking events, and exceptions.

### 5.2.4 Administration, reporting, and reliability


Covers audit logs, notifications, report runs, settings, sessions and inventory history. Outbox events and idempotency keys are future scaling options.

---

## 5.3 Data dictionary

### 5.3.1 Organisation and locations

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `warehouses` | Physical warehouse | `code` unique, `timezone`, `is_active` |
| `zones` | Functional area inside a warehouse | `(warehouse_id, code)` unique; `zone_type` check |
| `storage_locations` | Bin/rack position | `(zone_id, code)` unique; capacity; `status` check |

### 5.3.2 Identity and access

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `roles` | Role catalogue | `code` unique, `is_system` |
| `permissions` | Permission catalogue | `code` unique, `module` |
| `role_permissions` | Role → permission mapping | Composite PK |
| `users` | Employee accounts | `employee_code` unique; unique lower(email); lockout fields |
| `user_roles` | User → role mapping | Composite PK; `assigned_by` |
| `refresh_tokens` | Rotating sessions | `token_hash` unique; `family_id`; `expires_at` |
| `password_reset_tokens` | One-time reset tokens | `token_hash` unique; `used_at` |

### 5.3.3 Goods master data

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `customers` | Goods owners | `code` unique; soft deactivate |
| `product_categories` | Category hierarchy | Unique sibling name; self-referencing `parent_id` |
| `products` | SKU master | `sku` unique; `barcode` unique; dimensions, hazmat, temperature, reorder level, unit cost |
| `attachments` | Files linked to any entity | `(entity_type, entity_id)` index; `storage_key` unique |

### 5.3.4 Inbound

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `consignments` | Customer goods movement | `consignment_no` unique; status check |
| `consignment_items` | Expected products | `quantity > 0`; FK product |
| `goods_receipts` | Receiving document | `receipt_no` unique; lifecycle status; dock, arrival, receiving timestamps |
| `receipt_lines` | Line-level receiving/QC | Generated `short_qty`; quantity checks; lot/expiry |
| `receipt_discrepancies` | Damage/shortage/overage record | Type and quantity checks; optional attachment |
| `putaway_tasks` | Move accepted goods to a location | `task_no` unique; source/destination; status |

### 5.3.5 Inventory

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `inventory_items` | Current stock bucket | Unique `(location, product, lot, status)`; `qty_allocated + qty_damaged <= qty_on_hand` |
| `stock_movements` | Immutable ledger | `movement_no` unique; from/to location; movement type; reference; actor; append-only trigger |
| `stock_transfers` | Location-to-location transfer | `transfer_no` unique; approval fields; status |
| `stock_transfer_lines` | Products in a transfer | Unique `(transfer, product, lot)`; quantity > 0 |
| `cycle_counts` | Count event | `count_no` unique; warehouse/zone; status |
| `cycle_count_lines` | Count snapshot and result | Generated `variance_qty = counted − system`; unique location/product/lot |
| `adjustments` | Manual stock correction | `quantity_delta <> 0`; reason; requester ≠ approver |

### 5.3.6 Outbound and shipment tracking

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `outbound_orders` | Customer order | `order_no` unique; destination; ship date; priority; status |
| `outbound_order_lines` | Ordered/allocated/picked/shipped quantities | Quantity progression checks |
| `inventory_allocations` | Reservation of stock | Unique `(line, inventory item)`; status |
| `pick_tasks` | Work instruction | `task_no` unique; one per allocation; quantity/picked checks |
| `carriers` | Carrier master | `code` unique; tracking URL template; API endpoint |
| `shipments` | Carrier-facing shipment | `shipment_no` unique; `outbound_order_id` unique; tracking number unique |
| `packages` | Physical package | `package_no` unique; order/shipment; type/weight/dimensions; status |
| `package_items` | Package contents | Unique `(package, order line)`; quantity > 0 |
| `shipment_events` | Append-only tracking timeline | Event time, status, source, external event ID; unique per external event |
| `shipment_exceptions` | Delivery problems | Type/status; resolution notes required to close |
| `carrier_webhook_events` | Webhook inbox/idempotency | Unique `(carrier, external_event_id)`; raw payload |

### 5.3.7 Maintenance, reporting, and reliability

| Table | Purpose | Key columns / constraints |
|-------|---------|---------------------------|
| `maintenance_tickets` | Support/equipment/facility issue | `ticket_no` unique; priority/status; resolution |
| `audit_logs` | Security/business audit trail | Actor, action, entity, before/after JSON, IP, trace ID; append-only |
| `notifications` | In-app messages | Read state consistency check |
| `report_runs` | Async report jobs | Type, parameters, format, status, file key |
| `system_settings` | Typed configuration | Key/value JSON |
| `backups` | Backup records | Type/status/size/storage key |
| `outbox_events` | Reliable event publication | Status, attempts, available time; partial pending index |
| `idempotency_keys` | Safe retries | Unique key; request hash; stored response; expiry |

---

## 5.4 Relationship rules and cardinality

| Relationship | Cardinality | Rule |
|--------------|-------------|------|
| Warehouse → Zone | 1 : N | A zone belongs to one warehouse |
| Zone → Storage location | 1 : N | A location belongs to one zone |
| Product → Inventory item | 1 : N | Stock is split by location, lot, status |
| Customer → Consignment | 1 : N | A customer can send many consignments |
| Consignment → Receipt | 1 : N | A consignment may be received in multiple deliveries |
| Receipt → Receipt line | 1 : N | At least one line to receive |
| Receipt line → Put-away task | 1 : N | One line can be split across locations |
| Outbound order → Order line | 1 : N | At least one line |
| Order line → Allocation | 1 : N | A line can draw from multiple lots/locations |
| Allocation → Pick task | 1 : 1 | One task per allocation in release 1 |
| Outbound order → Package | 1 : N | An order can ship in multiple packages |
| Outbound order → Shipment | 1 : 1 | One shipment per order in release 1 |
| Shipment → Tracking event | 1 : N | Append-only timeline |
| Shipment → Exception | 1 : N | Multiple problems can be tracked |
| Role ↔ Permission | M : N | Through `role_permissions` |
| User ↔ Role | M : N | Through `user_roles` |

---

## 5.5 Indexing strategy

| Query pattern | Index |
|---------------|-------|
| Login by email | `ux_users_email_lower` |
| Product lookup by barcode/SKU | Unique constraints on `products.barcode`, `products.sku` |
| Stock by product / location / expiry / status | `ix_inventory_product`, `ix_inventory_location`, `ix_inventory_expiry`, `ix_inventory_status` |
| Movement history by product/time | `ix_movements_product_time` |
| Movement by document | `ix_movements_reference` |
| Receipt queue by status/date | `ix_goods_receipts_status` |
| Outbound queue by status/ship date | `ix_outbound_orders_status` |
| Pick queue by assignee/status | `ix_pick_tasks_assignee` |
| Shipment tracking timeline | `ix_shipment_events_shipment` |
| Open exceptions | `ix_shipment_exceptions_status`, view `v_open_shipment_exceptions` |
| Unread notifications | Partial index `ix_notifications_unread` |
| Outbox polling | Partial index `ix_outbox_pending` |
| Audit search | `ix_audit_logs_time`, `ix_audit_logs_user`, `ix_audit_logs_entity` |

Partial indexes keep the hot queues small and avoid indexing completed history unnecessarily.

---

## 5.6 Transactions and concurrency

### 5.6.1 Stock update protocol

All stock-changing use cases follow this protocol in one transaction:

```sql
BEGIN;
-- 1. Lock the inventory bucket(s)
SELECT id, qty_on_hand, qty_allocated, qty_damaged, version
FROM inventory_items
WHERE id = :id
FOR UPDATE;

-- 2. Validate the business rule in the domain layer
--    (available = on_hand - allocated - damaged)

-- 3. Update the bucket and bump the version
UPDATE inventory_items
SET qty_on_hand = qty_on_hand + :delta,
    version = version + 1
WHERE id = :id;

-- 4. Append the movement
INSERT INTO stock_movements (...) VALUES (...);

-- 5. Append the audit entry
INSERT INTO audit_logs (...) VALUES (...);

-- 6. Queue side effects
INSERT INTO outbox_events (...) VALUES (...);
COMMIT;
```

### 5.6.2 Locking rules

| Operation | Lock |
|-----------|------|
| Put-away | `FOR UPDATE` on existing/new inventory bucket; unique constraint prevents duplicates |
| Allocation | `FOR UPDATE` on candidate buckets, ordered by `received_at, expiry_date` to reduce deadlocks |
| Pick / dispatch | `FOR UPDATE` on source and staging buckets |
| Transfer | `FOR UPDATE` on source and destination buckets in a deterministic order |
| Adjustment approval | `FOR UPDATE` on the affected bucket |

### 5.6.3 Optimistic concurrency

- Mutable aggregate roots carry `version`.
- The API accepts `If-Match` / `version` and returns `409 Conflict` when stale.
- JPA `@Version` or an explicit `WHERE version = :expected` update implements this.

### 5.6.4 Deadlock avoidance

- Always lock locations/buckets in ascending `id` order for multi-row operations.
- Keep transactions short; carrier/email calls happen after commit via the outbox.
- Use `FOR UPDATE SKIP LOCKED` only for queue-style workers, never for inventory allocation.

---

## 5.7 Integrity rules and database safeguards

| Rule | Enforcement |
|------|-------------|
| Unique business identifiers | Unique constraints on document numbers, SKU, barcode, tracking number, package number |
| No negative stock | `CHECK (qty_on_hand >= 0)` and `CHECK (qty_allocated + qty_damaged <= qty_on_hand)` |
| No invalid movement | `from_location_id IS NOT NULL OR to_location_id IS NOT NULL`, and source ≠ destination |
| No over-receipt | `received_qty + damaged_qty <= expected_qty` |
| No over-put-away | `putaway_qty <= accepted_qty` |
| No over-allocation | `quantity_allocated <= quantity_ordered`, `quantity_picked <= quantity_allocated` |
| Self-approval blocked | `approved_by <> requested_by` on adjustments |
| Immutable history | Triggers on `stock_movements`, `audit_logs`, `shipment_events` |
| Valid statuses | `CHECK` constraints on every status column |
| Updated timestamps | Trigger on all mutable tables |
| Resolution required | Check constraints on shipment exceptions and maintenance tickets |
| Webhook idempotency | Unique `(carrier_id, external_event_id)` and partial unique index on shipment events |

---

## 5.8 Reporting views

| View | Used by |
|------|---------|
| `v_inventory_availability` | Inventory list, available-to-promise checks, stock export |
| `v_low_stock` | Dashboard alerts and replenishment report |
| `v_daily_operations` | Daily operations report |
| `v_shipment_performance` | Carrier performance and on-time delivery |
| `v_open_shipment_exceptions` | Operations dashboard |
| `v_stock_accuracy` | Cycle-count accuracy KPI |

Views are read-only from the application's perspective. Reporting queries use a separate read-only database role and a statement timeout to protect OLTP workloads.

### Example: month-to-date operations

```sql
SELECT operation_date, metric, value
FROM v_daily_operations
WHERE operation_date >= date_trunc('month', current_date)
ORDER BY operation_date, metric;
```

### Example: inventory ageing

```sql
SELECT
    p.sku,
    p.name,
    sl.code AS location,
    ii.lot_no,
    ii.qty_on_hand,
    current_date - ii.received_at::date AS age_days,
    CASE
        WHEN current_date - ii.received_at::date <= 30 THEN '0-30'
        WHEN current_date - ii.received_at::date <= 60 THEN '31-60'
        WHEN current_date - ii.received_at::date <= 90 THEN '61-90'
        ELSE '90+'
    END AS ageing_bucket
FROM inventory_items ii
JOIN products p ON p.id = ii.product_id
JOIN storage_locations sl ON sl.id = ii.location_id
WHERE ii.qty_on_hand > 0
ORDER BY age_days DESC;
```

---

## 5.9 Retention and archival

| Data | Online retention | Archive / disposal |
|------|------------------|--------------------|
| Operational transactions | 5 years | Annual archive to cold storage after 2 years; keep aggregates |
| Audit logs | 2 years online | Encrypted archive for the remainder of the retention policy |
| Stock movements | 5 years | Same as transactions; needed for reconciliation |
| Refresh/reset tokens | Until expiry + 30 days | Purge job |
| Idempotency keys | 24 hours | Purge job |
| Outbox events | 30 days after processing | Purge job |
| Report files | 90 days | Object-storage lifecycle policy |
| Notifications | 1 year | Purge or archive |
| Attachments | Per linked entity | Follow entity retention |

Archival uses `COPY`/partitioning or a scheduled job that moves rows to archive tables; hard deletes require approval and are audited.

---

## 5.10 Backup and recovery

- **Full backup:** nightly `mysqldump --single-transaction` of the `transitflow` database.
- **Uploads:** copy `server/uploads/` with the database backup.
- **Retention:** 7 daily, 4 weekly, 12 monthly.
- **Encryption:** backups encrypted at rest; keys managed outside the database host.
- **Restore test:** restore into a separate database and verify row counts and key reports.
- **RPO:** depends on the backup schedule. **RTO:** time to restore the dump and uploads.
- **Configuration:** `.env` and certificates are not database backups and must be stored separately.

Example backup command:

```bash
mysqldump --single-transaction --routines --triggers transitflow > transitflow_$(date +%Y%m%d_%H%M).sql
```

---

## 5.11 Database security

- Application connects with a dedicated role that has DML on the schema but no DDL or superuser.
- Reporting uses a read-only role with access only to views.
- Migrations run with a separate migration role.
- Row-level security is not required for release 1 because access is enforced by the API; it can be added for multi-tenant deployments.
- Personal data: names, emails, phone numbers, addresses. Mask in logs and restrict exports to permitted roles.
- Passwords: application hashes with scrypt (working app) or bcrypt/Argon2id (reference design). Development seeds hash sample credentials only to make the accounts usable.
- Secrets (carrier API keys, SMTP credentials) are not stored in `system_settings`; store references in the secret manager.

---

## 5.12 Normalisation and controlled denormalisation

- Operational tables are in **third normal form**: master data is separated, statuses are constrained, and many-to-many relationships use junction tables.
- Controlled denormalisation:
  - `pick_tasks` repeats `outbound_order_id`, `product_id`, and `lot_no` for queue query performance and stable task snapshots.
  - `outbound_order_lines` stores allocated/picked/shipped quantities for fast progress display; the allocation table remains the detailed source.
  - Reporting views aggregate at query time; materialised views can be introduced if report volume grows.
- JSON is used only for flexible payloads (audit before/after, raw carrier payloads, report parameters, settings), not for core relational data.

---

## 5.13 Schema lifecycle

The course implementation uses a simple, repeatable lifecycle rather than a production migration server:

1. `npm run db:admin` creates the `transitflow` database and application user from `.env`.
2. `npm run db:seed` applies `database/mysql/schema.sql` and then loads the demo dataset.
3. `npm run db:setup` runs both steps for a fresh machine.
4. Schema changes are made directly in `schema.sql` while the project is in development. The seed script drops and recreates the application tables, so it is never run against data that must be preserved.
5. For a production deployment, the same schema can be moved into a versioned migration tool without changing the entity model.

---

## 5.14 Seed data

`npm run db:seed` drops and recreates the Waypoint tables, then loads:

- 6 role-scoped demo users.
- Warehouse, locations, customers and supplier master data.
- Products, opening stock buckets and the movement ledger.
- Receipts, orders, allocations, pick tasks, waves and shipments.
- Tracking events, positions, exceptions, notifications and audit rows.
- Reports, settings and seven days of throughput history.

The seeded dataset is intentionally small enough to inspect manually but covers every major relationship and the inventory approval, quarantine and partial-receipt workflows.

---

## 5.15 Design decisions

| Decision | Rationale |
|----------|-----------|
| `bigint` identity IDs instead of UUIDs | Smaller indexes, simpler debugging, human-readable order in a single database; external references use business numbers |
| Business status as `varchar + CHECK` instead of enums | Easier to evolve and read; no enum type migration complexity |
| Immutable movement ledger instead of only current stock | Enables reconciliation, audit, and historical reporting |
| Inventory bucket unique on `(location, product, lot, status)` | Makes stock aggregation deterministic and supports lot-level traceability |
| Allocations separate from pick tasks | Allocation is a financial/stock reservation; picking is a physical task that can be reassigned |
| One shipment per order in release 1 | Simplifies dispatch; schema can later allow split shipments by removing the unique constraint |
| Polymorphic `attachments` | One file mechanism for products, receipts, shipments, and tickets |
| Outbox table instead of direct messaging | Guarantees side effects are not lost; no broker required for release 1 |
| Soft delete for master data | Preserves historical document references |
| Reporting views, not a separate warehouse | Fits the project scale and keeps one source of truth |
