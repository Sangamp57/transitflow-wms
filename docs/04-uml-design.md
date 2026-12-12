# 4. UML Design

**System:** Waypoint WMS  
This document describes the use case, class, sequence, activity, state, component, package, and deployment models.

---

## 4.1 Diagram set

The committed diagram set lives in [`images/`](images/) as Mermaid sources and 2× PNG exports:

1. Container architecture
2. Core database ERD
3. Inventory flow
4. UML class model
5. Order-to-dispatch sequence

The presentation file remains local. The written models in the sections below remain the detailed specification in source control.

### 4.1.1 As-built container view

```mermaid
flowchart LR
  B["Browser SPA<br/>desktop + floor mode"] -->|JSON / SSE| A["Express 5 API"]
  A -->|SQL · transactions| D[("MySQL 8")]
  A --> F["Local uploads<br/>POD images"]
  A --> C["Carrier / GPS adapter<br/>demo feed"]
  A -->|SMTP| M["Mail provider"]
```

### 4.1.2 Core inventory relationships

```mermaid
erDiagram
  customers ||--o{ outbound_orders : places
  customers ||--o{ receipts : owns
  products ||--o{ stock_buckets : stored_as
  products ||--o{ receipt_lines : appears_on
  products ||--o{ outbound_order_lines : appears_on
  receipts ||--|{ receipt_lines : contains
  outbound_orders ||--|{ outbound_order_lines : contains
  outbound_orders ||--o{ order_allocations : reserves
  stock_buckets ||--o{ order_allocations : supplies
  outbound_orders ||--o{ pick_tasks : creates
  outbound_orders ||--o{ shipments : dispatches
  shipments ||--o{ shipment_events : has
  users ||--o{ audit_log : acts_in
```

---

## 4.2 Actors

| Actor | Type | Goal |
|-------|------|------|
| Administrator | Human | Keep users, permissions, settings, and backups under control |
| Warehouse Manager | Human | Run the warehouse, approve exceptions, monitor KPIs |
| Inbound Clerk | Human | Receive, check, and put away goods quickly and correctly |
| Inventory Officer | Human | Keep stock and locations accurate |
| Outbound Clerk | Human | Fulfil orders and hand shipments to carriers |
| Auditor | Human | Inspect history and reports without changing data |
| Carrier System | External system | Deliver tracking events |

---

## 4.3 Use case model

### 4.3.1 Overview


The overview groups use cases by module. Detailed diagrams show the relationships between actors and use cases.

### 4.3.2 User and goods use cases


### 4.3.3 Inbound and inventory use cases


### 4.3.4 Outbound and tracking use cases


### 4.3.5 Reports and maintenance use cases


### 4.3.6 Detailed use case descriptions

#### UC-01 — Register goods and consignment

| Field | Detail |
|-------|--------|
| Primary actor | Inbound Clerk / Administrator |
| Stakeholders | Customer, Warehouse Manager, Inbound Clerk |
| Preconditions | User is authenticated and has `goods:write`; product category exists |
| Trigger | A customer books goods to pass through the warehouse |
| Main flow | 1. User creates or selects a customer. 2. User creates a consignment with origin, destination, mode, expected arrival. 3. User adds product lines with quantities. 4. System validates products, quantities, and uniqueness. 5. System saves the consignment in PLANNED status and returns the consignment number. |
| Extensions | 3a. Product missing → create product first. 3b. Invalid quantity → show field error. 4a. Duplicate consignment number → generate a new number. |
| Postconditions | Consignment and items persisted; can be used to create a receipt |
| Requirements | FR-GR-02, FR-GR-03, FR-GR-05, FR-GR-07 |

#### UC-02 — Receive inbound goods

| Field | Detail |
|-------|--------|
| Primary actor | Inbound Clerk |
| Stakeholders | Customer, Warehouse Manager, Inventory Officer |
| Preconditions | Receipt exists in DRAFT/ARRIVED; user has `inbound:receive` |
| Trigger | Truck arrives at the dock |
| Main flow | 1. Clerk opens the receipt and marks it ARRIVED. 2. Clerk scans/enters each product and records received, damaged, and short quantities. 3. System validates quantities against expected. 4. Clerk records QC result per line. 5. System saves lines, creates discrepancies where needed, and moves the receipt to QUALITY_CHECK/PUTAWAY. 6. System publishes a receipt event. |
| Extensions | 2a. Unknown barcode → manual product search. 3a. Received exceeds expected → overage requires a reason. 4a. QC fail → quantity is quarantined. |
| Postconditions | Receipt lines and discrepancies stored; accepted quantity available for put-away |
| Requirements | FR-IB-01, FR-IB-02, FR-IB-03, FR-IB-04, FR-IB-08 |

#### UC-03 — Put away goods

| Field | Detail |
|-------|--------|
| Primary actor | Inbound Clerk |
| Stakeholders | Inventory Officer, Warehouse Manager |
| Preconditions | Receipt line has passed QC; put-away task exists |
| Trigger | Clerk opens the put-away queue |
| Main flow | 1. System suggests a compatible location. 2. Clerk confirms or overrides the location with a reason. 3. Clerk scans location and product. 4. System verifies capacity/status. 5. System increments inventory at the location and writes a PUTAWAY movement. 6. Task and receipt line are completed; receipt completes when all lines are done. |
| Extensions | 1a. No compatible location → block and alert Inventory Officer. 4a. Location blocked/full → choose another location. 5a. Concurrency conflict → retry with fresh data. |
| Postconditions | Inventory updated; movement ledger and audit entries written |
| Requirements | FR-IB-05, FR-IB-06, FR-IB-07, FR-INV-01, FR-INV-02 |

#### UC-04 — Transfer stock

| Field | Detail |
|-------|--------|
| Primary actor | Inventory Officer |
| Stakeholders | Warehouse Manager |
| Preconditions | Source and destination locations exist; sufficient unallocated stock |
| Trigger | Stock needs relocation for space, consolidation, or damage |
| Main flow | 1. Officer selects source, destination, product, lot, quantity. 2. System checks availability and location compatibility. 3. Request is submitted for approval. 4. Manager approves. 5. Officer confirms physical transfer. 6. System decrements source and increments destination atomically; writes TRANSFER_OUT/TRANSFER_IN movements. |
| Extensions | 2a. Insufficient stock → reject with available quantity. 4a. Manager rejects → request closed with reason. |
| Postconditions | Stock relocated; both movements recorded; audit written |
| Requirements | FR-INV-04, FR-INV-08 |

#### UC-05 — Perform cycle count and adjustment

| Field | Detail |
|-------|--------|
| Primary actor | Inventory Officer |
| Stakeholders | Warehouse Manager, Auditor |
| Preconditions | Locations selected; no duplicate active count for them |
| Trigger | Scheduled count or suspected discrepancy |
| Main flow | 1. Officer creates a cycle count; system snapshots system quantities. 2. Counter enters counted quantities. 3. System calculates variance. 4. Variance above threshold triggers recount. 5. Officer submits count for approval. 6. Manager approves; system applies adjustments and writes COUNT_CORRECTION movements. |
| Extensions | 4a. Recount matches → continue. 6a. Manager rejects → count returns for investigation. |
| Postconditions | Inventory reconciled; variance history and audit preserved |
| Requirements | FR-INV-05, FR-INV-06, FR-INV-07 |

#### UC-06 — Create outbound order and allocate

| Field | Detail |
|-------|--------|
| Primary actor | Outbound Clerk |
| Stakeholders | Customer, Warehouse Manager |
| Preconditions | Customer and products exist; user has `outbound:write` |
| Trigger | Customer requests dispatch |
| Main flow | 1. Clerk creates an order with destination, ship date, priority, and lines. 2. System checks availability. 3. Clerk submits for allocation. 4. System allocates using FIFO/FEFO, creates allocations and pick tasks. 5. Order moves to ALLOCATED; shortage is reported if partial. |
| Extensions | 2a. Shortage → show per-line shortage; allow backorder or manager-approved partial allocation. 4a. Concurrent allocation → lock and recalculate. |
| Postconditions | Allocations reserved; pick tasks created; order ALLOCATED |
| Requirements | FR-OB-01, FR-OB-02, FR-OB-03, FR-OB-04 |

#### UC-07 — Pick, pack, and dispatch

| Field | Detail |
|-------|--------|
| Primary actor | Outbound Clerk |
| Stakeholders | Warehouse Manager, Carrier, Customer |
| Preconditions | Order ALLOCATED; pick tasks assigned |
| Trigger | Picking wave starts |
| Main flow | 1. Picker confirms quantity per task. 2. System moves stock to dispatch staging and updates allocation. 3. Packer creates packages, adds items, records weight/dimensions, seals. 4. System validates all lines picked/packed. 5. Clerk assigns carrier and dispatches. 6. System removes stock from staging, creates shipment, records handover, sets order DISPATCHED. |
| Extensions | 1a. Short pick → record shortage/exception; manager may short-close. 4a. Missing package → block dispatch. 5a. Carrier API down → create shipment with manual tracking number. |
| Postconditions | Shipment created; inventory reduced; customer notified |
| Requirements | FR-OB-05, FR-OB-06, FR-OB-07, FR-OB-08, FR-ST-01 |

#### UC-08 — Track shipment and manage exception

| Field | Detail |
|-------|--------|
| Primary actor | Outbound Clerk / Carrier System |
| Stakeholders | Customer, Warehouse Manager |
| Preconditions | Shipment exists |
| Trigger | Carrier sends a webhook, polling finds an event, or staff updates manually |
| Main flow | 1. System verifies signature/idempotency. 2. System appends the event and updates shipment status. 3. System notifies relevant users/customer. 4. On a problem event, system opens an exception. 5. Staff assigns, investigates, and resolves with notes. |
| Extensions | 1a. Invalid signature → 401, no event stored. 1b. Duplicate event → return 200, no change. 3a. Notification failure → log and retry without rolling back the shipment update. |
| Postconditions | Timeline updated; exception lifecycle recorded; shipment status current |
| Requirements | FR-ST-02, FR-ST-03, FR-ST-04, FR-ST-05, FR-ST-06, FR-ST-07 |

#### UC-09 — Generate operational report

| Field | Detail |
|-------|--------|
| Primary actor | Warehouse Manager / Auditor |
| Stakeholders | Management, Customer |
| Preconditions | User has report permission; data exists for the period |
| Trigger | Scheduled time or user request |
| Main flow | 1. User selects report type, date range, and format. 2. System validates the range. 3. System creates a report run and generates the report asynchronously if large. 4. System stores the file and marks the run complete. 5. User downloads or views the report. |
| Extensions | 3a. No data → produce an empty report with a clear message. 4a. Generation fails → status FAILED with reason; user can retry. |
| Postconditions | Report run and file available; download audited |
| Requirements | FR-RM-01, FR-RM-02, FR-RM-03, FR-RM-04, FR-RM-05 |

#### UC-10 — Manage users, roles, and permissions

| Field | Detail |
|-------|--------|
| Primary actor | Administrator |
| Stakeholders | All users, Auditor |
| Preconditions | Administrator authenticated with `admin:users` |
| Trigger | New employee, role change, or access review |
| Main flow | 1. Admin creates a user with employee code, email, role(s). 2. System validates uniqueness and password policy. 3. Admin assigns roles. 4. System computes effective permissions. 5. Admin can deactivate the user or reset the password. 6. All actions are audited. |
| Extensions | 1a. Duplicate email → reject. 3a. Remove last administrator → reject. 5a. Reset password → force change at next login. |
| Postconditions | User can authenticate with the intended permissions; audit trail exists |
| Requirements | FR-UM-03, FR-UM-04, FR-UM-06, FR-UM-07 |

---

## 4.4 Class model

![Core UML class model](images/uml-class.png)

*Mermaid source: [`images/src/uml-class.mmd`](images/src/uml-class.mmd).*

### 4.4.1 Core domain classes


| Class | Responsibility | Key rules |
|-------|----------------|-----------|
| `Warehouse` | Root for zones and operations | One warehouse per release; code unique |
| `Zone` | Functional area (receiving, storage, dispatch, quarantine) | Type determines allowed operations |
| `StorageLocation` | Physical bin/rack position | Capacity, status, compatible product constraints |
| `Product` | SKU master data | Barcode/SKU unique; temperature/hazmat constraints; reorder level |
| `ProductCategory` | Hierarchy for reporting and filtering | No cycles in parent hierarchy |
| `Customer` | Goods owner | Code unique; deactivation preserves history |
| `InventoryItem` | Stock of one product/lot at one location/status | `available = onHand − allocated − damaged`; never negative |
| `StockMovement` | Immutable ledger entry | Exactly one of from/to location; append-only |
| `User` | Employee account | Email/employee code unique; lockout state |
| `Role` / `Permission` | RBAC | Effective permissions are the union of assigned roles |

Key methods:

```text
InventoryItem.reserve(qty)        // qty <= available, increments allocated
InventoryItem.release(qty)        // decrements allocated
InventoryItem.putAway(qty)        // increments onHand, creates PUTAWAY movement
InventoryItem.pick(qty)           // validates allocation, decrements onHand
InventoryItem.adjust(delta, reason)
InventoryItem.availableQty()      // onHand - allocated - damaged
```

### 4.4.2 Inbound domain classes


| Class | Responsibility |
|-------|----------------|
| `Consignment` | Customer's goods movement through the warehouse |
| `ConsignmentItem` | Expected product and quantity |
| `GoodsReceipt` | Receiving document and lifecycle state |
| `ReceiptLine` | Expected/received/damaged/short quantity, QC result, lot/expiry |
| `PutawayTask` | Instruction to move accepted quantity to a location |
| `Discrepancy` | Recorded damage/shortage/overage with reason and attachment |

Lifecycle invariant: a receipt line cannot be put away until its accepted quantity is recorded and QC passed. Put-away completion increments inventory and writes a movement.

### 4.4.3 Outbound and tracking domain classes


| Class | Responsibility |
|-------|----------------|
| `OutboundOrder` | Customer demand and fulfilment state |
| `OutboundOrderLine` | Ordered/allocated/picked/shipped quantities |
| `InventoryAllocation` | Reservation of an inventory item for a line |
| `PickTask` | Work instruction for a location/product/lot |
| `Package` | Physical box/pallet; groups picked items |
| `PackageItem` | Quantity of an order line in a package |
| `Carrier` | Carrier master data and tracking URL template |
| `Shipment` | Carrier-facing movement and status |
| `ShipmentEvent` | Append-only tracking event |
| `ShipmentException` | Problem, owner, and resolution |

Allocation policy is implemented with the Strategy pattern: `FifoAllocationPolicy`, `FefoAllocationPolicy`. Shipment transitions use a state machine; invalid transitions raise a domain exception.

### 4.4.4 Administration and maintenance classes


| Class | Responsibility |
|-------|----------------|
| `AuditLog` | Immutable record of sensitive changes |
| `Notification` | In-app message for a user |
| `MaintenanceTicket` | Support/equipment/facility issue |
| `ReportRun` | Asynchronous report request and output |
| `Backup` | Backup execution record |
| `SystemSetting` | Typed configuration key/value |
| `OutboxEvent` | Reliable event publication record |

---

## 4.5 Sequence diagrams

![Order to dispatch sequence](images/sequence-order-dispatch.png)

*Mermaid source: [`images/src/sequence-order-dispatch.mmd`](images/src/sequence-order-dispatch.mmd).*

### 4.5.1 Login and token refresh


1. The SPA posts credentials to `/api/v1/auth/login`.
2. The auth route loads the user, checks active/pending status and verifies the scrypt password hash.
3. On success it creates a server-side session token; only the token hash is stored in `sessions`. Failed attempts are rate-limited and audited.
4. Subsequent requests carry `Authorization: Bearer …`; the auth middleware looks up the session and loads the user's permissions.
5. Logout deletes the session. Sessions expire after 24 hours by default, or 30 days when "remember me" is selected.

### 4.5.2 Receive and put away


Participants: Inbound UI → Express route → inventory service → MySQL → server-sent event stream.

The receipt and inventory updates commit in one MySQL transaction. The notification event is published after the commit, so stock is never updated without a matching audit and movement record.

### 4.5.3 Create outbound order and allocate


The allocation service locks candidate inventory rows, applies FIFO/FEFO, creates `inventory_allocations`, increments `qty_allocated`, and creates pick tasks. If available stock is insufficient, it rolls back the whole allocation and returns a shortage DTO.

### 4.5.4 Pick, pack, and dispatch


Picking moves stock from a storage location to dispatch staging (two inventory rows, two movements). Packing records package contents. Dispatch validates all lines, removes staging stock, creates a shipment, and publishes a `ShipmentDispatched` event.

### 4.5.5 Carrier tracking webhook


The tracking adapter validates the event, appends it to the shipment timeline, updates shipment status and publishes a notification. Duplicate external event IDs are ignored without side effects.

### 4.5.6 Cycle count and adjustment


The count snapshots system quantities, records physical counts, calculates variance, and requires approval. On approval, inventory is adjusted and a `COUNT_CORRECTION` movement is written. The requester cannot approve their own adjustment.

### 4.5.7 Report generation


Small reports run synchronously. Large reports create a `report_runs` row, return 202, and are generated by the worker. The SPA polls the run status and downloads the signed file URL when complete.

---

## 4.6 Activity diagrams

### 4.6.1 Inbound workflow


Covers: consignment arrival → receipt → line receiving → QC decision → quarantine or put-away → inventory update → completion.

### 4.6.2 Outbound workflow


Covers: order creation → availability check → allocation decision (full/partial/shortage) → picking → packing → dispatch validation → shipment → tracking.

### 4.6.3 Cycle count workflow


Covers: schedule → snapshot → count → variance decision → recount or approval → inventory adjustment → close.

---

## 4.7 State machine diagrams

### 4.7.1 Goods receipt


| From | Event | To |
|------|-------|----|
| DRAFT | markArrived | ARRIVED |
| DRAFT / ARRIVED | startReceiving | RECEIVING |
| RECEIVING | finishCounting | QUALITY_CHECK |
| QUALITY_CHECK | acceptAll / acceptPartial | PUTAWAY |
| PUTAWAY | allLinesPutAway | COMPLETED |
| DRAFT / ARRIVED | cancel | CANCELLED |

### 4.7.2 Outbound order


| From | Event | To |
|------|-------|----|
| DRAFT | submit | ALLOCATED (or PARTIALLY_ALLOCATED) |
| ALLOCATED | startPicking | PICKING |
| PICKING | allPickedAndPacked | PACKED |
| PACKED | dispatchDocumentsReady | READY_TO_DISPATCH |
| READY_TO_DISPATCH | dispatch | DISPATCHED |
| DRAFT / ALLOCATED | cancel | CANCELLED |

### 4.7.3 Shipment


| From | Event | To |
|------|-------|----|
| CREATED | labelPrinted | LABEL_PRINTED |
| LABEL_PRINTED | pickup | PICKED_UP |
| PICKED_UP | inTransit | IN_TRANSIT |
| IN_TRANSIT | outForDelivery | OUT_FOR_DELIVERY |
| OUT_FOR_DELIVERY | delivered | DELIVERED |
| any active | exception | EXCEPTION |
| EXCEPTION | resolved | previous/IN_TRANSIT |
| any active | returned | RETURNED |
| CREATED / LABEL_PRINTED | cancel | CANCELLED |

---

## 4.8 Component diagram


The component view shows the browser SPA, Express route modules, shared stock and audit helpers, the SSE event layer, the tracking simulator, MySQL 8, local uploads, and external systems. Each route module validates its own input and calls the shared data layer.

### Component responsibilities

| Component | Provided interface | Required interface |
|-----------|--------------------|--------------------|
| Web SPA | Dashboard, floor mode, tracking and admin UI | REST API, SSE |
| Express static server | HTML, CSS, JS, PWA assets | File system |
| Auth module | Login, logout, session and user bootstrap | MySQL, audit |
| Goods module | Products, customers and barcode lookup | MySQL, audit |
| Inbound module | Receipts, receiving, QC and put-away | Inventory, MySQL |
| Inventory module | Stock, transfers, stocktakes, suppliers, quarantine | MySQL, audit |
| Outbound module | Orders, FEFO allocation, waves, pick and pack | Inventory, MySQL |
| Shipment module | Dispatch, tracking, exceptions and proof of delivery | Outbound, carrier adapter |
| Reporting module | Report runs, CSV exports and dashboard metrics | MySQL read models |
| Admin module | Users, roles, settings and backups | Auth, MySQL |
| SSE event layer | Live notifications and tracking updates | MySQL, browser clients |
| Tracking simulator | Route and position updates for the demo | MySQL, SSE |

---

## 4.9 Package diagram


The Express API is split into route modules (`server/routes/`) over shared helpers for data access, stock operations, auditing, serialisation and timelines. The browser client uses one API module and one view shell. Dependencies point inward: routes call shared services, services call the MySQL pool, and nothing reaches into the browser directly.

---

## 4.10 Deployment view


See [`03-software-architecture.md`](03-software-architecture.md) for the deployment rationale and scaling path.

---

## 4.11 Diagram-to-requirement mapping

| Diagram | Primary requirements |
|---------|----------------------|
| Use case overview and detail diagrams | All functional requirements |
| Core class diagram | FR-GR-02, FR-GR-03, FR-INV-01, FR-INV-02, FR-INV-08, FR-UM-03 |
| Inbound class diagram | FR-IB-01 … FR-IB-08 |
| Outbound/tracking class diagram | FR-OB-01 … FR-OB-08, FR-ST-01 … FR-ST-06 |
| Admin/maintenance class diagram | FR-UM-06 … FR-UM-09, FR-RM-05 … FR-RM-09 |
| Login sequence | FR-UM-01, FR-UM-02, NFR-SE-01 … NFR-SE-04 |
| Receive/put-away sequence | FR-IB-03 … FR-IB-06, FR-INV-01, FR-INV-08 |
| Allocation sequence | FR-OB-02, FR-OB-03, FR-OB-04, BR-02, BR-03, BR-04 |
| Pick/pack/dispatch sequence | FR-OB-05 … FR-OB-08, FR-ST-01 |
| Webhook sequence | FR-ST-03, FR-ST-05, BR-12 |
| Cycle count sequence | FR-INV-05, FR-INV-06, FR-INV-07, BR-06 |
| Report sequence | FR-RM-01 … FR-RM-05 |
| Inbound activity | FR-IB-01 … FR-IB-08 |
| Outbound activity | FR-OB-01 … FR-OB-08 |
| Cycle count activity | FR-INV-05 … FR-INV-07 |
| State machines | FR-IB-07, FR-OB-07, FR-ST-02, FR-ST-05 |
| Component/package | All modules, NFR-MA-01, NFR-MA-02 |
