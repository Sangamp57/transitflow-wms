# 3. Software Architecture

**System:** Waypoint WMS  
**Architecture style:** Modular monolith with clean layering and event-driven side effects

> **As-built note:** The delivered implementation uses a vanilla JavaScript client, Express 5, MySQL 8 and local file storage. Sections that mention React, Spring Boot, PostgreSQL, Redis, MinIO or an outbox worker describe the original reference architecture or future options, not required runtime dependencies. See [`00-as-built.md`](00-as-built.md).

---

## 3.1 Purpose and scope

This document describes the architecture that satisfies the requirements in [`02-srs.md`](02-srs.md). It covers:

- the architectural drivers and trade-offs,
- the system context, containers, components, and deployment,
- module boundaries and dependency rules,
- transaction, integration, security, and observability strategies,
- the decisions (ADRs) that shape the implementation.

The architecture is technology-neutral at the logical level; a reference implementation stack is used in examples.

---

## 3.2 Architectural drivers

### 3.2.1 Quality attribute scenarios

| ID | Quality attribute | Scenario | Response | Measure |
|----|-------------------|----------|----------|---------|
| QA-01 | Data integrity | Two clerks put away stock to the same inventory item at the same time | Both transactions are serialised; quantities add correctly; no lost update | Zero negative/lost updates in concurrency test |
| QA-02 | Performance | A clerk searches stock by product and location while 100 users are active | Indexed query returns paginated results | p95 < 500 ms |
| QA-03 | Traceability | An auditor asks who changed a quantity last week | Audit log shows actor, before/after, timestamp, reason | Complete chain for every stock change |
| QA-04 | Reliability | Carrier webhook endpoint is down during dispatch | Dispatch succeeds; event is retried later from carrier/outbox | No blocked warehouse operation |
| QA-05 | Security | A clerk tries to call an admin endpoint directly | Request is rejected by server-side permission check | 403 with audit entry |
| QA-06 | Modifiability | A new carrier is added | Implement a carrier adapter, no changes to order/pick modules | Change confined to shipment integration |
| QA-07 | Operability | Database backup fails | Health dashboard shows failure; admin is notified | Detection within 5 minutes |
| QA-08 | Usability | Inbound clerk receives 10 lines with barcode scanner | Scanner advances fields automatically; keyboard flow completes receipt | < 3 minutes for a trained user |

### 3.2.2 Constraints

- Single-warehouse release; 150 concurrent users; 25k packages/day.
- Small team and one semester, so operational complexity must stay low.
- ACID correctness of stock is more important than horizontal write scalability.
- Must run on a single local machine with Node.js and MySQL for the prototype.
- External carrier APIs are unreliable and heterogeneous.

### 3.2.3 Key trade-offs

| Decision | Benefit | Cost | Mitigation |
|----------|---------|------|------------|
| Modular monolith instead of microservices | Simple transactions, deployment and debugging | Modules share a process and database | Keep route and service boundaries explicit; extract later if needed |
| MySQL instead of NoSQL | ACID, constraints and relational reporting | Vertical write scaling limits | Indexing, read replicas later, archival |
| Synchronous REST for user actions | Immediate feedback and simple error handling | Coupling to API availability | Client validation and clear error messages |
| After-commit notifications | Failures do not roll back a stock transaction | A notification can be missed | Log and retry; the ledger remains authoritative |
| Single database for reporting | Simpler consistency | Reports may compete with OLTP | Indexed read queries and off-peak scheduling |

---

## 3.3 Architecture style

### 3.3.1 Selected style

Waypoint is a **modular monolith** organised around the six course-level business areas. For clearer boundaries, Outbound is split into **Outbound** and **Shipment**, and Reports & Maintenance is split into **Reporting** and **Maintenance**, giving eight internal modules. Each module uses a **clean/layered architecture**:

```text
┌─────────────────────────────────────────────────────────────┐
│ API / presentation        controllers, request/response DTO │
├─────────────────────────────────────────────────────────────┤
│ Application               use cases, transaction boundaries │
├─────────────────────────────────────────────────────────────┤
│ Domain                    entities, value objects, rules    │
│                           repository ports, domain services  │
├─────────────────────────────────────────────────────────────┤
│ Infrastructure            JPA repositories, carrier adapters│
│                           storage, messaging, security       │
└─────────────────────────────────────────────────────────────┘
```

Dependency rule: **route modules call shared services and data helpers; data helpers do not import routes, and browser code never imports server code.**

### 3.3.2 Alternatives considered

| Alternative | Why not selected for release 1 |
|-------------|-------------------------------|
| Microservices per module | Distributed transactions for stock, 7× operational overhead, too complex for the team and timeline |
| Serverless functions | Cold starts and connection limits are a poor fit for sustained warehouse scanning; harder local development |
| Layered monolith without module boundaries | Fast start but becomes a big ball of mud; violates maintainability goals |
| Event sourcing as the primary model | Powerful audit but steep learning curve and complex projections; the immutable movement ledger provides most of the benefit with less risk |
| CQRS with separate read database | Unnecessary for 25k packages/day; reporting views are sufficient |

### 3.3.3 Evolution path

If volume or team size grows:

1. Extract **Reporting** into a read service/replica (lowest risk, read-only).
2. Extract **Shipment Tracking** because it is integration-heavy and event-driven.
3. Extract **Inventory** last, only if write throughput requires it, using an outbox and idempotent stock commands.
4. Keep the modular boundaries and API contracts stable during extraction.

---

## 3.4 C4 model

### 3.4.1 Level 1 — System context


| Element | Description |
|---------|-------------|
| Warehouse staff | Administrators, managers, inbound/inventory/outbound clerks, auditors |
| Waypoint WMS | The system being designed |
| Carrier tracking platform | Provides tracking events and delivery status |
| Email/SMS gateway | Delivers shipment and account notifications |
| Object storage | Stores documents, proof-of-delivery images, report files |

Typical flow: staff use the SPA over HTTPS; the API calls carrier and notification services and stores files in object storage.

### 3.4.2 Level 2 — Containers


| Container | Responsibility | As-built technology |
|-----------|----------------|---------------------|
| Web app / PWA | Role-based UI, forms, scanner input, dashboards, offline shell | Vanilla JavaScript, Bootstrap 5, Leaflet |
| API application | REST endpoints, authentication, business modules, validation | Express 5 on Node.js 18+ |
| Live event layer | Notifications and tracking positions pushed to signed-in clients | Server-sent events in the API process |
| Tracking simulator | Demo route and position updates | In-process timer in `server/tracking.js` |
| MySQL | System of record, movement ledger, sessions, audit, reporting | MySQL 8.0 |
| Local uploads | Proof-of-delivery images | `server/uploads/` on the application host |
| HTTPS workspace | Optional secure context for camera, GPS and PWA installation | Node HTTPS with local certificates |

The API and tracking simulation run in the same Node process for the course demo, keeping deployment and debugging simple.

![As-built container architecture](images/architecture.png)

*Mermaid source: [`images/src/architecture.mmd`](images/src/architecture.mmd).*

### 3.4.3 Level 3 — API components


| Component | Responsibility |
|-----------|----------------|
| Security middleware | Session validation, RBAC, rate limits, body limits and CORS |
| User & Admin module | Users, roles, permissions, settings, audit, backups |
| Goods module | Categories, products, customers, consignments, attachments |
| Inbound module | Receipts, QC, discrepancy, put-away tasks |
| Inventory module | Stock, locations, transfers, cycle counts, adjustments, alerts |
| Outbound module | Orders, allocation, pick tasks, packing, dispatch |
| Shipment module | Shipments, tracking events, exceptions, carrier adapters |
| Reporting module | KPI queries, report runs, exports, scheduled reports |
| Maintenance module | Health, tickets, notifications |
| Shared kernel | Errors, pagination, auditing, domain events, outbox, clock, IDs |
| Outbox publisher | Polls pending events and dispatches them to handlers |
| Carrier gateway | Adapter + retry + circuit breaker per carrier |

### 3.4.4 Level 4 — Deployment


Course release deployment:

- One Windows or Linux machine running Node.js and MySQL 8.
- Express serves the browser client and the REST API on port `3000`.
- Optional HTTPS on port `3443` for camera, GPS and PWA installation.
- Local MySQL instance on `127.0.0.1:3307` (or an existing MySQL server).
- Proof-of-delivery images stored under `server/uploads/`.
- MySQL dump for backups; no Redis, MinIO or container orchestrator required.

Production scaling path: managed MySQL, multiple API instances behind a load balancer, shared file storage and a managed queue if notification volume grows.

---

## 3.5 Module design


### 3.5.1 Module responsibilities and interfaces

| Module | Owns tables | Exposes application services | Consumes |
|--------|-------------|------------------------------|----------|
| User & Admin | `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `refresh_tokens`, `system_settings`, `backups`, `audit_logs` | `UserService`, `RoleService`, `AuditService`, `SettingsService` | Shared kernel |
| Goods | `product_categories`, `products`, `customers`, `consignments`, `consignment_items`, `attachments` | `ProductService`, `CustomerService`, `ConsignmentService` | Shared kernel |
| Inbound | `goods_receipts`, `receipt_lines`, `putaway_tasks` | `ReceiptService`, `PutawayService` | Goods, Inventory, Shared |
| Inventory | `warehouses`, `zones`, `storage_locations`, `inventory_items`, `stock_movements`, `stock_transfers`, `cycle_counts`, `adjustments` | `InventoryService`, `TransferService`, `CycleCountService`, `AdjustmentService` | Goods, Shared |
| Outbound | `outbound_orders`, `outbound_order_lines`, `inventory_allocations`, `pick_tasks`, `packages`, `package_items` | `OutboundOrderService`, `AllocationService`, `PickService`, `PackingService`, `DispatchService` | Goods, Inventory, Shipment, Shared |
| Shipment | `carriers`, `shipments`, `shipment_events`, `shipment_exceptions`, `carrier_webhook_events` | `ShipmentService`, `TrackingService`, `ExceptionService` | Shared, Goods (read-only product info) |
| Reporting | Read-only views and `report_runs` | `ReportService`, `DashboardService` | All modules via read models/views |
| Maintenance | `maintenance_tickets`, `notifications`, `outbox_events` | `TicketService`, `NotificationService`, `OutboxService` | User, Shared |

### 3.5.2 Dependency rules


**Allowed dependencies**

```text
User & Admin   → Shared
Goods          → Shared
Inventory      → Goods, Shared
Inbound        → Goods, Inventory, Shared
Shipment       → Shared
Outbound       → Goods, Inventory, Shipment, Shared
Reporting      → read-only views / query ports of all modules
Maintenance    → User, Shared
```

**Forbidden**

- Domain or application layer importing another module's infrastructure or repositories.
- Cyclic module dependencies.
- Controllers calling repositories directly.
- Reporting writing to operational tables.
- Any module reading another module's tables directly (except reporting views explicitly owned by Reporting).

Cross-module collaboration uses application service interfaces or domain events. For example, inbound calls `InventoryService.putAway(...)`; outbound calls `InventoryService.allocate(...)`; shipment publishes `ShipmentDelivered` events consumed by notifications and reporting.

### 3.5.3 Internal package structure


```text
com.transitflow
├── shared
│   ├── api          (ApiError, PageResponse, correlation filter)
│   ├── domain       (DomainEvent, Money, Quantity, Clock)
│   ├── security     (CurrentUser, PermissionChecker)
│   └── persistence  (BaseEntity, OutboxWriter)
├── user
│   ├── api
│   ├── application
│   ├── domain
│   └── infrastructure
├── goods
├── inbound
├── inventory
├── outbound
├── shipment
├── reporting
└── maintenance
```

Each module's `api` package contains controllers, request DTOs, response DTOs, and mappers. `application` contains use-case services annotated `@Transactional`. `domain` contains entities, value objects, policies, and repository interfaces. `infrastructure` contains JPA repositories, adapters, and configuration.

### 3.5.4 Enforcement

Boundary rules in the delivered code:

1. Route modules validate input and call shared data/stock helpers.
2. SQL stays in the server; the browser never receives database credentials.
3. Stock changes go through explicit transactions and movement helpers.
4. Shared helpers do not import route modules, avoiding circular dependencies.
5. Unit tests cover the pure utility and security helpers; module boundaries are checked in code review.

---

## 3.6 Cross-cutting concerns

### 3.6.1 Authentication and authorization

- Login verifies a scrypt password hash and creates a server-side session token.
- Only the SHA-256 hash of the session token is stored in `sessions`; the browser holds the raw token.
- Each protected route declares a permission (for example `inventory`). The auth middleware checks the current user's effective permissions.
- Permission changes take effect on the next request; there is no separate token cache to invalidate.
- Sign-in attempts are rate-limited and failed attempts are recorded in the audit log.
- The UI hides unavailable actions but the server is always authoritative.

### 3.6.2 Validation and error handling

- Request DTOs use Bean Validation; domain invariants are enforced in entities/value objects.
- A global exception handler maps exceptions to a consistent error body with `code`, `message`, `details`, and `traceId`.
- Validation errors return 400; unauthenticated 401; forbidden 403; not found 404; conflict/state errors 409; business rule violations 422.
- No stack traces or SQL details are returned to clients.

### 3.6.3 Transactions

- One application service method = one transaction boundary.
- Stock updates, movement insertion, and audit insertion commit atomically.
- Inventory rows are locked with `SELECT … FOR UPDATE` during allocation, put-away, transfer, and adjustment.
- Mutable aggregate roots carry a `version` column for optimistic concurrency; conflicting updates return 409.
- Long-running work (reports, carrier calls, notifications) is outside the transaction via the outbox.

### 3.6.4 Audit

- `AuditService.record(...)` is called by application services for security-sensitive and stock-changing actions.
- Audit records contain actor, action, entity type/id, before/after JSON, IP, user agent, and correlation ID.
- Audit tables are append-only (database trigger blocks UPDATE/DELETE for the application role).
- Read access is restricted to Administrator and Auditor permissions.

### 3.6.5 Logging and tracing

- Structured JSON logs with `traceId`, `userId`, `module`, `action`, `durationMs`.
- Correlation ID generated at the edge and propagated through the API and outbox events.
- Sensitive fields (password, token, secrets, full address in logs) are masked.
- Errors include a stable error code for support.

### 3.6.6 Caching

- The current release reads permissions and reference data directly from MySQL; there is no separate cache service.
- Inventory quantities are **never** cached in the browser as an editable source of truth; correctness requires the database.
- Dashboard counters may be cached for 30–60 seconds with an explicit “as of” timestamp.

### 3.6.7 File handling

- Proof-of-delivery files are uploaded to the local `server/uploads/` directory after type and size validation.
- Metadata is stored in `attachments`.
- Downloads require permission and generate short-lived pre-signed URLs.
- Allowed MIME types and a 10 MB limit are enforced; images are scanned for malware in production.

### 3.6.8 Notifications

- Domain events are written to `outbox_events` in the same transaction as the business change.
- The worker polls pending events with `FOR UPDATE SKIP LOCKED`, dispatches them, and marks them processed.
- Handlers send email/SMS, create in-app notifications, and call carrier APIs.
- Failures are retried with exponential backoff and a maximum attempt count, then moved to a dead-letter state for inspection.

---

## 3.7 Data architecture

### 3.7.1 System of record

MySQL is the single system of record. The schema (see [`05-database-design.md`](05-database-design.md)) is normalised for operational data. Reporting reads from the same database with indexed queries; the movement ledger and current buckets provide the audit trail and the current balance.

### 3.7.2 Stock consistency model

Every stock change follows the same pattern inside one transaction:

1. Lock the affected `inventory_items` rows.
2. Validate the business rule (available quantity, location status, QC result).
3. Update `qty_on_hand`, `qty_allocated`, or `qty_damaged`.
4. Insert an immutable `stock_movements` row with from/to location, quantity, type, reference, and actor.
5. Insert the audit entry.
6. Write any domain event to the outbox.
7. Commit.

Database check constraints (`qty_on_hand >= 0`, `qty_allocated <= qty_on_hand`) provide a final safety net.

### 3.7.3 Eventual consistency boundaries

| Action | Synchronous | Asynchronous |
|--------|-------------|--------------|
| Receive/put-away | Inventory + movement + audit | Low-stock notification, dashboard refresh |
| Allocate | Reservation + pick task creation | Pick assignment notification |
| Dispatch | Stock removal + shipment creation | Carrier registration, customer notification |
| Tracking webhook | Event insert + status update | Customer notification, exception alert |
| Report request | `report_runs` row | Report generation and file upload |

### 3.7.4 Reporting model

- Operational queries use indexes and pagination.
- Daily/monthly reports use SQL views and aggregate queries over the selected date range.
- Large exports are generated asynchronously; the UI polls `report_runs`.
- A future read replica can serve reports without changing the API.

---

## 3.8 Integration architecture

### 3.8.1 Carrier adapter

```text
ShipmentService
      │
      ▼
CarrierGateway (interface)
      ├── CarrierAAdapter
      ├── CarrierBAdapter
      └── ManualCarrierAdapter
```

Each adapter implements:

- `createShipment(...)` / `cancelShipment(...)`
- `fetchTrackingEvents(trackingNo, since)`
- `parseWebhook(payload, signature)`

Cross-cutting behavior: timeouts, retries with backoff, circuit breaker, rate limiting, request/response logging with secrets masked.

### 3.8.2 Webhook processing

1. Verify HMAC signature using the carrier secret.
2. Store the raw event in `carrier_webhook_events` with a unique `(carrier_id, external_event_id)` constraint.
3. If duplicate, return 200 without reprocessing.
4. In a transaction, append `shipment_events`, update shipment status if the transition is valid, and write an outbox event.
5. Return 202/200 quickly; heavy work is asynchronous.

### 3.8.3 Idempotency

- `POST /receipts`, `/outbound-orders`, `/shipments`, and `/adjustments` accept an `Idempotency-Key` header.
- A table of idempotency keys stores the request hash and response for 24 hours.
- Replaying the same key returns the original response; a different payload with the same key returns 409.

---

## 3.9 Security architecture

| Layer | Control |
|-------|---------|
| Edge | TLS, HSTS, request size limits, rate limits, security headers |
| Authentication | Server-side sessions, scrypt password hashing, rate limits and password policy |
| Authorization | Permission-based RBAC on every endpoint; row-level ownership where needed |
| Input | Schema validation, parameterised queries, file type/size checks |
| Output | HTML encoding, no sensitive fields in DTOs, masked logs |
| Data at rest | Disk encryption, encrypted backups, secrets in a secret manager |
| Data in transit | TLS 1.2+ internally where supported |
| Audit | Authentication and authorization events, data changes, approvals, exports |
| Dependencies | Automated vulnerability scanning in CI |
| Database | Separate app and reporting accounts; no superuser in the application |

Threat model highlights:

- **Broken access control:** central permission checks + tests for every role/endpoint pair.
- **Stock manipulation:** immutable movements + audit + approval for adjustments.
- **Webhook spoofing:** HMAC signature + timestamp tolerance + IP allow-list where available.
- **Credential stuffing:** rate limiting + lockout + breached-password check (optional).
- **File upload attacks:** MIME sniffing, size limits, malware scan, no execution from storage.

---

## 3.10 Observability and operations

| Concern | Implementation |
|---------|----------------|
| Health | `GET /api/v1/health` checks the API and a database round-trip |
| Audit | `audit_log` records sign-ins, stock changes, approvals and administrative actions |
| Logs | Node console output for local development; centralised logs are a production option |
| Notifications | Server-sent events plus the in-app notification list |
| Alerts | Stock/expiry/integrity alerts are visible in the inventory workspace |
| Runbooks | Database seed/reset, certificate setup and restore instructions live in the README |

### Backup and recovery

- Use `mysqldump` for a logical backup of the `transitflow` database.
- Store backups outside the project folder; the local `.env` and certificates are not backups.
- Test a restore into a separate database before relying on it.
- Uploaded proof-of-delivery files live under `server/uploads/` and should be copied with the database backup.

---

## 3.11 Architecture decision records

| ADR | Decision | Rationale | Consequences |
|-----|----------|-----------|--------------|
| ADR-001 | Modular monolith, not microservices | Transactional stock correctness, small team, simple operations | Must enforce module boundaries; extraction later |
| ADR-002 | Clean layering per module | Testable domain, framework independence | More interfaces/mappers than a plain CRUD app |
| ADR-003 | MySQL 8 as system of record | ACID, constraints, row locks and a simple local setup | Vertical scaling limits; plan a read replica later |
| ADR-004 | Immutable stock movement ledger | Full traceability and reconciliation | Extra writes/storage; reporting must aggregate |
| ADR-005 | Notifications published after commit | No lost warehouse transaction; simple local runtime | A notification can be missed and is retried/logged |
| ADR-006 | Server-side session tokens | Revocable sessions without a separate token service | Session table lookups on each request |
| ADR-007 | Permission-based RBAC | Fine-grained least privilege | More permissions to manage; seed defaults |
| ADR-008 | Database constraints plus row locks | Safe concurrent stock changes | Explicit transaction discipline in services |
| ADR-009 | In-app reporting and CSV exports | Fast delivery from the operational database | Reporting shares OLTP resources |
| ADR-010 | Soft delete for master data | Preserve history and foreign keys | Queries must filter `is_active`; purge policy needed |
| ADR-011 | Local date/time display | Matches warehouse operations | Cross-timezone reporting needs explicit conversion |
| ADR-012 | Local upload storage | No external object-storage dependency for the demo | Back up `server/uploads/` with the database |

---

## 3.12 Architecture fitness functions

Current checks:

1. **Unit tests** — utility formatting, validation, password hashing and permissions (`npm test`).
2. **API/browser validation** — login, bootstrap, inventory workflows, mobile layout.
3. **Seed/reset check** — a fresh `db:setup` load verifies the schema and demo data.
4. **Future integration tests** — stock invariants under concurrent transactions.
5. **Future performance tests** — latency targets on critical inventory endpoints.
6. **Future security scan** — dependency review and ZAP baseline on staging.

---

## 3.13 Summary

The architecture prioritises **correctness and traceability of stock** over distributed scalability. A modular monolith keeps transactions simple, while explicit route and service boundaries preserve the option to extract services later. MySQL constraints, row locks, explicit transactions, an immutable ledger and an audit trail provide the reliability guarantees the warehouse needs. The design is intentionally boring in the best sense: proven patterns, few moving parts, and clear rules that a semester team can implement and defend.
