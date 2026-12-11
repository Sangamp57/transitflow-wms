# 1. Project Proposal

**Project title:** Development of a Logistics Transit Warehouse Operation and Maintenance System  
**Product name:** Waypoint WMS  
**Course:** Software Design and Architecture  
**Team / student:** _[to be completed]_  
**Supervisor:** _[to be completed]_  
**Date:** _[to be completed]_

---

## 1.1 Executive summary

A logistics transit warehouse temporarily stores goods while they move between an origin and a final destination. Unlike a distribution warehouse, its workload is dominated by fast receiving, short storage dwell times, cross-docking, and tight dispatch deadlines. When these operations are managed with paper registers or disconnected spreadsheets, staff lose visibility of what has arrived, where it is stored, what is ready to dispatch, and which shipments are delayed.

Waypoint WMS is a role-based, barcode-driven web system that digitises the complete transit warehouse cycle: goods registration, inbound receiving and quality checks, put-away and storage-location management, real-time inventory, outbound allocation, picking, packing, dispatch, and shipment tracking. It also provides the operational reports and maintenance controls needed to run the warehouse day to day.

The system is designed as a **modular monolith** with a React web client and a Spring Boot REST API over PostgreSQL. The design emphasises transactional accuracy of stock, full auditability, simple deployment for a single warehouse, and a clear path to multi-warehouse or service-based scaling.

---

## 1.2 Background and problem statement

The scenario in the course brief is representative of a real transit hub: 500 packages move from Shanghai to Beijing and pass through an intermediate warehouse. Staff must register the goods, record product and shipment data, assign storage locations, monitor inventory, manage outgoing shipments, track operations, and produce reports.

### Current pain points

| # | Problem | Operational impact |
|---|---------|--------------------|
| P1 | Receiving and dispatch are recorded on paper or in spreadsheets | Duplicate entries, lost records, slow reconciliation |
| P2 | Stock is not visible in real time | Overselling, missed dispatches, emergency recounts |
| P3 | Storage locations are assigned informally | Staff waste time searching for packages; space is under-used |
| P4 | No consistent quality-check or discrepancy process | Damaged/short shipments are discovered late and cannot be traced |
| P5 | Shipment status is updated manually, if at all | Customers and managers cannot answer “where is my package?” |
| P6 | Reports require manual consolidation | Daily/monthly reporting is late and error-prone |
| P7 | There is no audit trail of who changed what | Fraud, mistakes, and compliance issues cannot be investigated |
| P8 | User access is shared or uncontrolled | Unauthorised adjustments and data leaks |

### Problem statement

> The warehouse needs a single system of record that captures every goods movement in real time, enforces a controlled receiving-to-dispatch workflow, gives each role exactly the access it needs, and produces reliable operational reports without manual consolidation.

---

## 1.3 Objectives

The project objectives, mapped directly to the course brief:

| # | Objective | How Waypoint achieves it |
|---|-----------|-----------------------------|
| O1 | Manage warehouse information digitally | Central PostgreSQL master data for warehouses, zones, locations, products, customers, carriers |
| O2 | Record incoming and outgoing goods | Structured goods receipts, receipt lines, outbound orders, pick/pack/dispatch records |
| O3 | Monitor inventory and storage locations | Real-time stock by product/lot/location, reservations, transfers, cycle counts, alerts |
| O4 | Manage transportation and shipment information | Carrier records, shipment creation, tracking events, exceptions, proof of delivery |
| O5 | Maintain warehouse employee information | User accounts, roles, permissions, activity audit trail |
| O6 | Generate operational reports | Daily/monthly operations, inventory valuation, shipment performance, CSV/PDF/XLSX export |
| O7 | Improve efficiency, accuracy, and transparency | Barcode workflows, validation rules, immutable stock ledger, role-based dashboards |
| O8 | Operate and maintain the system | Audit logs, health monitoring, backup records, maintenance tickets, notifications |

---

## 1.4 Proposed solution

Waypoint is a browser-based system with three logical parts:

1. **Operations client** — a React single-page application used by warehouse staff on desktop terminals and barcode-equipped handheld devices.
2. **Waypoint API** — a Spring Boot application containing the six course-level business areas (implemented as eight internal modules), security, validation, workflow rules, and reporting.
3. **Data and integration layer** — PostgreSQL as the system of record, Redis for caching and token control, MinIO for documents and proof-of-delivery images, and adapters for carrier tracking APIs and email/SMS notifications.

### Core workflow

```text
Consignment registered
        │
        ▼
Receipt created ──► Goods arrive ──► Quality check ──► Put-away task
                                                             │
                                                             ▼
                                             Inventory updated + movement ledger
                                                             │
                                                             ▼
Outbound order ──► Stock allocation (FIFO/FEFO) ──► Pick ──► Pack
                                                             │
                                                             ▼
                                               Dispatch + shipment record
                                                             │
                                                             ▼
                                     Carrier events ──► Tracking timeline ──► Reports
```

### Design principles

- **Single source of truth:** every stock quantity is derived from transactionally maintained inventory records backed by an immutable movement ledger.
- **Least privilege:** every API operation is checked against a permission, not just a role name.
- **Traceability:** every state change of a receipt, order, shipment, or stock item is attributable to a user and a timestamp.
- **Fail safe:** stock can never go negative; allocation cannot exceed available quantity; dispatch cannot complete with unpicked lines.
- **Loose coupling:** modules communicate through application services and domain events, never by reaching into each other's tables.
- **Operational simplicity:** one deployable API and one database for the initial single-warehouse deployment.

---

## 1.5 Scope

### In scope

- Single transit warehouse with multiple zones and storage locations.
- User, role, and permission administration with audit logging.
- Product/SKU master data, customers, consignments, and barcode support.
- Inbound receiving, quality check, discrepancy capture, and put-away.
- Real-time inventory by product, lot, and location; transfers, cycle counts, adjustments, and alerts.
- Outbound order management, FIFO/FEFO allocation, picking, packing, dispatch.
- Shipment creation, manual and carrier-API tracking events, exception management, proof of delivery.
- Daily/monthly operational reports, inventory reports, shipment performance, exports.
- System maintenance: health checks, backups, support tickets, notifications.

### Out of scope (for the first release)

- Multi-warehouse transfer and cross-warehouse inventory pooling (schema supports multiple warehouses; UI workflow is single-warehouse).
- Financial accounting, invoicing, and payment settlement.
- Route optimisation and fleet management.
- Warehouse robotics, conveyor control, or IoT sensor integration.
- Payroll and HR management.
- Native mobile applications (the web client is responsive; barcode devices use the browser).
- Customer self-service portal (tracking link is read-only and can be added later).

### Assumptions

- The warehouse has network coverage and staff have browser-capable devices.
- Barcode scanners emulate a keyboard (USB/Bluetooth HID) or expose a standard SDK.
- Carrier APIs are available for the selected carriers; manual tracking remains a fallback.
- The initial deployment serves one warehouse with up to 150 concurrent users and 25,000 packages per day.
- English is the operating language; the data model stores UTC timestamps and displays a configurable local timezone.

### Constraints

- The academic timeline requires a working prototype within one semester.
- The solution must run on a modest single-server or Docker Compose environment.
- The design must use open-source technologies to avoid licence costs.
- The system must comply with standard data-protection expectations for employee and customer data.

---

## 1.6 Stakeholders and users

| Stakeholder | Interest / responsibility |
|-------------|---------------------------|
| Warehouse Manager | Throughput, SLA compliance, staffing, stock accuracy, approvals, reports |
| Administrator | User access, system configuration, backups, audit review |
| Inbound Clerk | Fast receiving, quality checks, discrepancy recording, put-away |
| Inventory Officer | Stock accuracy, location management, transfers, cycle counts, adjustments |
| Outbound Clerk | Order allocation, picking, packing, dispatch, handover to carrier |
| Auditor | Read-only access to reports and audit trails |
| Customer / goods owner | Timely dispatch and visibility of shipment status |
| Carrier | Receives packages, provides tracking events |
| Development team | Builds, tests, deploys, and maintains the system |
| Instructor / evaluator | Assesses requirements, design quality, UML, database, and prototype |

### Role summary

| Role | Primary permissions |
|------|---------------------|
| Administrator | Full system administration, user/role management, settings, backups, audit logs |
| Warehouse Manager | All operational data, approvals, reports, dashboards; no security administration |
| Inbound Clerk | Create/edit receipts, perform receiving and QC, create put-away tasks |
| Inventory Officer | View/adjust inventory, transfers, cycle counts, location management |
| Outbound Clerk | Create orders, allocate, pick, pack, dispatch, shipment updates |
| Auditor | Read-only reports, inventory history, audit logs |
| Carrier System | Submit tracking events through a signed webhook |

---

## 1.7 Modules and major features

| Module | Major features |
|--------|----------------|
| **1. User & Administration** | Login/logout, refresh tokens, user CRUD, role/permission management, password policy, account lockout, audit log viewer, system settings, backup records |
| **2. Goods Registration** | Product categories, products/SKUs, barcodes, dimensions and weight, hazmat/temperature flags, customers, consignments, documents |
| **3. Inbound Management** | Receipt creation from consignment, arrival, line-level receiving, quality check, damaged/short quantity capture, put-away task generation and confirmation |
| **4. Inventory Management** | Stock by location/lot/status, available vs allocated quantity, location occupancy, stock transfers, cycle counts, adjustments with approval, low-stock/aging/expiry alerts, movement history |
| **5. Outbound & Shipment Tracking** | Outbound orders, availability check, FIFO/FEFO allocation, pick tasks, packing, dispatch, carrier handover, shipment records, tracking events, exceptions, proof of delivery |
| **6. Reports & Maintenance** | Daily operations report, monthly report, inventory valuation/aging, shipment performance, CSV/PDF/XLSX export, system health, audit logs, maintenance tickets, notifications |

The six-module structure follows the course brief. **Shipment tracking** is implemented as a submodule of outbound operations because a shipment cannot exist without a dispatched outbound order, while remaining a distinct set of screens, APIs, and tables.

---

## 1.8 Reference technology stack

| Concern | Choice | Rationale |
|---------|--------|-----------|
| Web client | React 18, TypeScript, Vite, Ant Design | Mature component library for data-heavy warehouse screens; strong typing; fast builds |
| State/data | TanStack Query + React Hook Form + Zod | Server-state caching, form validation, predictable API integration |
| API | Java 21, Spring Boot 3, Spring Security, Spring Data JPA, Bean Validation | Mature transaction support, security, and test ecosystem |
| Database | PostgreSQL 16 | ACID transactions, strong constraints, JSONB for audit payloads, window functions for reports |
| Migrations | Flyway | Versioned, repeatable schema changes |
| Cache | Redis 7 | Token denylist, permission cache, dashboard counters |
| Files | MinIO (S3 API) | Proof-of-delivery images, import/export files |
| Reporting | JasperReports + CSV | PDF/XLSX templates, scheduled generation |
| Testing | JUnit 5, Mockito, Testcontainers, Playwright, k6, OWASP ZAP | Unit → integration → E2E → performance → security |
| Deployment | Docker Compose, Nginx, GitHub Actions | Reproducible local/prototype deployment, simple CI |

The logical design does not depend on this stack; a Node/NestJS or .NET implementation can follow the same modules, contracts, and schema.

---

## 1.9 Methodology and timeline

The project uses an **Agile Scrum** approach with two-week sprints and a design-first baseline. Each sprint produces a demonstrable increment and updates the test evidence.

| Phase | Weeks | Activities | Deliverables |
|-------|-------|------------|--------------|
| Inception | 1–2 | Stakeholder analysis, process observation, scope, risk register | Proposal, context diagram, backlog |
| Requirements | 3–4 | Elicitation, use cases, SRS, acceptance criteria | SRS v1.0, use case model |
| Architecture & design | 5–7 | Architecture drivers, C4 views, module design, ADRs | Architecture document, UML model |
| Data & API design | 7–8 | ERD, schema, constraints, API contract, UI flows | Database design, API spec, wireframes |
| Sprint 1 — Foundation | 9–10 | Auth, users, roles, products, customers, layout | Login, RBAC, master data screens |
| Sprint 2 — Inbound & inventory | 11–12 | Receipts, QC, put-away, stock, movements, transfers | Inbound and inventory increments |
| Sprint 3 — Outbound & tracking | 13–14 | Orders, allocation, picking, packing, dispatch, shipments | Outbound and tracking increments |
| Sprint 4 — Reports & hardening | 15 | Reports, maintenance, notifications, performance, security | Reports, test evidence |
| Finalisation | 16 | UAT, defect fixes, documentation, presentation | Final report, slide deck, demo |

### Milestones

| Milestone | Target |
|-----------|--------|
| M1 — Requirements baseline approved | End of week 4 |
| M2 — Architecture and database design approved | End of week 8 |
| M3 — Inbound + inventory demo | End of week 12 |
| M4 — Full operational workflow demo | End of week 14 |
| M5 — UAT and final submission | End of week 16 |

---

## 1.10 Risks and mitigation

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|-----------|--------|------------|
| R1 | Scope creep from “nice-to-have” features | High | High | Freeze must-have scope; log changes in a backlog; defer multi-warehouse and finance |
| R2 | Stock inaccuracies caused by concurrent updates | Medium | High | Transactions, row-level locks, optimistic versions, negative-stock constraints, movement ledger |
| R3 | Carrier APIs are unreliable or differ per carrier | High | Medium | Adapter interface, manual event entry, retries, circuit breaker, webhook idempotency |
| R4 | Team unfamiliar with the technology stack | Medium | Medium | Foundation sprint, pair programming, proof-of-concept spikes |
| R5 | Barcode hardware unavailable | Medium | Low | Keyboard-wedge support and manual code entry; test with a phone camera later |
| R6 | Report queries slow down operations | Medium | Medium | Read-only reporting views, indexes, scheduled off-peak generation, pagination |
| R7 | Security vulnerabilities | Medium | High | OWASP checklist, ZAP scan, dependency scanning, code review, least-privilege DB user |
| R8 | Data loss | Low | Critical | Daily backups + WAL archiving, restore drills, documented RPO/RTO |
| R9 | Academic timeline slips | Medium | High | Weekly milestone review, prioritise vertical slices, cut optional features first |

---

## 1.11 Success criteria

### Functional

- A consignment can be registered, received, quality-checked, put away, found in stock, allocated to an outbound order, picked, packed, dispatched, and tracked end to end without a spreadsheet.
- Every stock-changing action produces an inventory update and a movement record in the same transaction.
- Each role sees only the screens and actions permitted by its permissions.
- Daily and monthly reports can be produced from live data without manual consolidation.
- Carrier tracking events appear on the shipment timeline and update shipment status.

### Non-functional

| Metric | Target |
|--------|--------|
| Read API latency | p95 < 500 ms |
| Write API latency | p95 < 1.5 s |
| Dashboard load | < 2 s on a 10 Mbps connection |
| Concurrent users | 150 without degradation beyond targets |
| Daily package volume | 25,000 packages/day |
| Availability | 99.5% during operating hours (07:00–23:00) |
| Stock accuracy after cycle count | ≥ 99% |
| Recovery point objective (RPO) | ≤ 15 minutes |
| Recovery time objective (RTO) | ≤ 4 hours |
| Critical security findings at release | 0 |

### Academic

- All course deliverables are present and internally consistent.
- UML diagrams, architecture, database, API, and prototype use the same vocabulary and rules.
- Test evidence demonstrates the key workflows and edge cases.

---

## 1.12 Expected deliverables

1. Project proposal (this document).
2. Software Requirements Specification.
3. Software architecture document with C4 and UML views.
4. UML model: use case, class, sequence, activity, state, component, package, deployment.
5. Database design, ERD, executable schema, seed data.
6. REST API design.
7. UI/UX design and screen inventory.
8. Working software prototype.
9. Test plan and test execution report.
10. Requirements traceability matrix.
11. Final project report.
12. PowerPoint presentation and demo script.
