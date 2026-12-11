# 8. Software Test Plan and Report Template

**System:** Waypoint WMS  
**Test levels:** Unit → API/browser validation → User acceptance

> **As-built note:** The delivered repository has unit tests for the shared utility and security helpers (`npm test`) plus manual API and browser validation. The broader test strategy below is the target plan; Testcontainers, Playwright, k6 and OWASP ZAP are not installed in the current course release. See [`00-as-built.md`](00-as-built.md).

---

## 8.1 Objectives

1. Verify every **M** requirement in the SRS and its acceptance criteria.
2. Prove the core warehouse workflow end to end: consignment → receipt → put-away → stock → allocation → pick → pack → dispatch → tracking → report.
3. Prove stock integrity under normal and concurrent operations.
4. Verify role-based access control and auditability.
5. Validate performance, backup/restore, and security targets.
6. Provide evidence for the final project report and viva.

---

## 8.2 Scope

### In scope

- All six business areas (eight internal modules) and their APIs.
- Database constraints, transactions, migrations, and reporting views.
- UI workflows for desktop and handheld layouts.
- Security, performance, backup, and recovery.
- Integration adapters with carrier webhooks and email/SMS (mocked in test where external credentials are unavailable).

### Out of scope

- Third-party carrier internal systems.
- Load testing beyond the stated 150 concurrent users / 25k packages per day target.
- Penetration testing of the hosting infrastructure (a baseline OWASP ZAP scan is future work).
- Native mobile applications (not in release 1).

---

## 8.3 Test strategy

```text
                 ┌──────────────────────┐
                 │  User acceptance     │  few, business sign-off
                 ├──────────────────────┤
                 │  End-to-end (E2E)    │  critical journeys
                 ├──────────────────────┤
                 │  API / integration   │  contracts, database, adapters
                 ├──────────────────────┤
                 │  Unit                │  domain rules, calculations
                 └──────────────────────┘
```

| Level | Tool | Scope | Owner |
|-------|------|-------|-------|
| Unit | Node test runner (`node:test`) | Utility formatting, validation helpers, password hashing, permissions | Developers |
| API validation | Browser dev tools / curl-style requests | Status codes, validation, RBAC, stock workflows | Developers |
| Browser validation | Manual desktop and mobile checks | Critical user journeys and responsive inventory views | Developers |
| E2E automation | Future: Playwright | Critical journeys in CI | Future work |
| Performance | Future: k6 or autocannon | Read/write latency and concurrency | Future work |
| Security | Manual review plus dependency scan | Auth, access control, injection, headers | Developers |
| UAT | Manual scripted scenarios | Business acceptance with the manager persona | Product owner / instructor |

### Test data

- `npm run db:seed` loads the demo data from `server/seed.js` and `database/mysql/schema.sql`.
- Unit tests use fixed inputs and do not connect to MySQL.
- API and browser checks use the seeded manager account and the demo data.
- A full fixture factory and concurrency harness are future work.

### Environments

| Environment | Purpose | Data |
|-------------|---------|------|
| Local | Unit tests plus API/browser checks | Seeded local MySQL database |
| CI | Unit regression on every push | No database required; `npm test` only |
| Staging | Future E2E, performance and security testing | Anonymised copy of seeded data |
| Production | Live | Real data; smoke tests only |

---

## 8.4 Entry, exit, and suspension criteria

### Entry criteria

- Build deploys successfully to the test environment.
- Database migrations apply cleanly.
- Smoke test passes (login, health endpoint, one read and one write).
- Test data is loaded.
- No open blocker defect from the previous cycle.

### Exit criteria

- 100% of **M** requirements covered by at least one test.
- ≥ 95% of planned test cases executed.
- ≥ 98% pass rate; all failures triaged.
- No open severity-1 or severity-2 defects.
- Performance, security, and restore tests meet targets.
- UAT sign-off recorded.

### Suspension criteria

- Test environment unavailable > 4 hours.
- A blocker defect prevents more than 30% of test cases.
- Data corruption in the test database.
- Critical security finding requiring redesign.

---

## 8.5 Functional test cases

### 8.5.1 User and administration (UM)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-UM-01 | FR-UM-01 | Log in with valid credentials | 200, access + refresh tokens, user permissions returned |
| TC-UM-02 | FR-UM-01 | Log in with wrong password | 401, generic error, no token; failed attempt recorded |
| TC-UM-03 | FR-UM-02 | Five failed logins, then correct password | Account locked; correct password rejected until lock expires/admin unlocks |
| TC-UM-04 | FR-UM-04 | Inbound clerk calls `GET /users` | 403; audit entry for authorization failure |
| TC-UM-05 | FR-UM-03 | Administrator deactivates a user | User cannot log in; existing refresh tokens revoked |
| TC-UM-06 | FR-UM-05 | User changes password | Old password rejected afterwards; other sessions revoked |
| TC-UM-07 | FR-UM-06 | Update a product / adjust stock | Audit row with actor, before/after, timestamp |
| TC-UM-08 | FR-UM-07 | Filter audit logs by user and action | Only matching rows; export contains same rows |
| TC-UM-09 | FR-UM-08 | Update low-stock threshold | Setting persisted; inventory alert uses new value |
| TC-UM-10 | FR-UM-09 | Trigger backup and list backups | Record with RUNNING → COMPLETED/FAILED and metadata |

### 8.5.2 Goods registration (GR)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-GR-01 | FR-GR-02 | Create a product with valid data | 201, SKU searchable |
| TC-GR-02 | FR-GR-02 | Create duplicate SKU/barcode | 409 with duplicate field |
| TC-GR-03 | FR-GR-03 | Scan a product barcode | Exact product returned |
| TC-GR-04 | FR-GR-05 | Create consignment with two lines | 201, lines persisted, status PLANNED |
| TC-GR-05 | FR-GR-05 | Create consignment with quantity 0 | 400 validation error |
| TC-GR-06 | FR-GR-01 | Delete a category with active products | 409/business rule rejection |
| TC-GR-07 | FR-GR-04 | Deactivate a customer with history | Customer hidden from new orders; historical documents intact |
| TC-GR-08 | FR-GR-06 | Upload a PDF attachment | Metadata stored; download works for permitted role |
| TC-GR-09 | FR-GR-08 | Generate a receipt-line label | Label encodes the line/receipt code; scans back correctly |

### 8.5.3 Inbound (IB)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-IB-01 | FR-IB-01 | Create receipt from consignment | Lines pre-filled; status DRAFT; unique receipt number |
| TC-IB-02 | FR-IB-02 | Mark receipt arrived | Status ARRIVED; arrival timestamp/user stored |
| TC-IB-03 | FR-IB-03 | Receive exact expected quantities | Status advances; lines RECEIVED |
| TC-IB-04 | FR-IB-03 | Receive more than expected | 422/400; quantity not persisted |
| TC-IB-05 | FR-IB-08 | Record 2 damaged units with photo | Discrepancy stored; short/available quantities correct |
| TC-IB-06 | FR-IB-04 | QC fail 5 units | 5 quarantined; only accepted quantity available for put-away |
| TC-IB-07 | FR-IB-05 | Generate put-away tasks | Suggested location respects zone/temperature/capacity |
| TC-IB-08 | FR-IB-06 | Confirm put-away by scanning | Inventory increases at destination; PUTAWAY movement; task done |
| TC-IB-09 | FR-IB-07 | Try to put away before QC | Rejected with clear state error |
| TC-IB-10 | FR-IB-09 | Scan unknown barcode | Inline error; manual search still possible |
| TC-IB-11 | FR-IB-07 | Complete all lines | Receipt COMPLETED; no open tasks |

### 8.5.4 Inventory (INV)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-INV-01 | FR-INV-01 | Filter stock by product and location | Correct paginated rows |
| TC-INV-02 | FR-INV-02 | Compare on-hand/allocated/damaged/available | Available = on-hand − allocated − damaged |
| TC-INV-03 | FR-INV-04 | Transfer 10 units to another location | Source −10, destination +10, two movements, atomic |
| TC-INV-04 | FR-INV-04 | Transfer more than unallocated stock | 422; no partial update |
| TC-INV-05 | FR-INV-05 | Schedule and start a cycle count | Lines snapshot current system quantities |
| TC-INV-06 | FR-INV-06 | Count with variance above threshold | Status RECOUNT_REQUIRED; cannot submit without recount |
| TC-INV-07 | FR-INV-06 | Approve a completed count | Inventory reconciled; COUNT_CORRECTION movement |
| TC-INV-08 | FR-INV-07 | Approve an adjustment | Quantity changes; movement and audit written |
| TC-INV-09 | BR-06 | Requester approves own adjustment | 403/422; approval blocked |
| TC-INV-10 | BR-02 | Adjustment that would make stock negative | 422; stock unchanged |
| TC-INV-11 | FR-INV-08 | Attempt to update/delete a movement | Database/API rejects; ledger unchanged |
| TC-INV-12 | FR-INV-09 | Drop stock below reorder level | Low-stock alert appears |
| TC-INV-13 | FR-INV-10 | Cancel an allocated order | Allocation released; available quantity restored |

### 8.5.5 Outbound (OB)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-OB-01 | FR-OB-01 | Create order with two lines | 201, status DRAFT, unique order number |
| TC-OB-02 | FR-OB-02 | Submit order exceeding stock | Shortage per line; no allocation/reservation |
| TC-OB-03 | FR-OB-03 | Allocate with FIFO and FEFO data | Oldest/earliest-expiry lots selected first |
| TC-OB-04 | BR-03 | Allocate more than available | Rejected; no partial reservation unless `allowPartial` + manager permission |
| TC-OB-05 | FR-OB-04 | Generate pick tasks | Tasks grouped/ordered by location; one per allocation |
| TC-OB-06 | FR-OB-05 | Confirm full pick | Allocation PICKED; stock moved to staging; order progress updates |
| TC-OB-07 | FR-OB-05 | Short pick | Shortage recorded; dispatch blocked unless manager override |
| TC-OB-08 | FR-OB-06 | Pack items and seal package | Package contents correct; sealed package cannot be edited |
| TC-OB-09 | FR-OB-07 | Dispatch with an unpicked line | 422/409; no shipment, no stock removal |
| TC-OB-10 | FR-OB-08 | Dispatch valid order | Shipment created; staging stock removed; order DISPATCHED |
| TC-OB-11 | FR-OB-08 | Duplicate tracking number | 409 conflict |
| TC-OB-12 | FR-OB-01 | Cancel a DRAFT order | No stock effect; status CANCELLED |

### 8.5.6 Shipment tracking (ST)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-ST-01 | FR-ST-01 | Dispatch order | Shipment linked to order, carrier, tracking number |
| TC-ST-02 | FR-ST-02 | Add manual tracking event | Appended to timeline; current status updated if valid |
| TC-ST-03 | FR-ST-03 | Send valid signed webhook | 202; event stored; shipment status updated |
| TC-ST-04 | FR-ST-03 | Send invalid signature | 401; nothing stored |
| TC-ST-05 | BR-12 | Send duplicate event ID | 200, `duplicate: true`; no second event |
| TC-ST-06 | FR-ST-05 | Raise, assign, resolve exception | Status transitions; resolution note required to close |
| TC-ST-07 | FR-ST-06 | Upload POD and mark delivered | POD linked; recipient/delivery time stored |
| TC-ST-08 | FR-ST-04 | Open timeline | Events chronological with source/location |
| TC-ST-09 | FR-ST-07 | Dispatch notification fails | Shipment remains dispatched; failure is logged and retried; no rollback |

### 8.5.7 Reports and maintenance (RM)

| ID | Requirement | Scenario | Expected result |
|----|-------------|----------|-----------------|
| TC-RM-01 | FR-RM-01 | Generate daily report | Totals reconcile with receipts/dispatches for the date |
| TC-RM-02 | FR-RM-02 | Generate monthly report | Month boundaries use warehouse timezone |
| TC-RM-03 | FR-RM-03 | Inventory valuation/aging | Values and buckets match inventory data |
| TC-RM-04 | FR-RM-04 | Shipment performance | On-time/transit metrics match shipment events |
| TC-RM-05 | FR-RM-05 | Request a large PDF export | 202; run completes; download works; expired link rejected |
| TC-RM-06 | FR-RM-06 | Dashboard KPI check | Counts match underlying queues |
| TC-RM-07 | FR-RM-07 | Health endpoint/DB down simulation | Component reported DOWN; no secrets exposed |
| TC-RM-08 | FR-RM-08 | Create and resolve maintenance ticket | Status and resolution persisted |
| TC-RM-09 | FR-RM-09 | Receive and mark notification read | Unread count decreases; persisted after reload |

---

## 8.6 End-to-end scenarios

### E2E-01 — Consignment to available stock

1. Inbound clerk registers a consignment with 2 products.
2. Creates a receipt and marks it arrived.
3. Receives 120 + 78 units, records 2 damaged, passes QC.
4. Confirms put-away to the suggested locations.
5. Inventory officer searches stock and sees 120 + 76 available.
6. Movement history shows two PUTAWAY entries linked to the receipt.
7. Manager daily report includes the receipt and quantities.

**Pass:** inventory, movement ledger, audit, and report all reconcile.

### E2E-02 — Order to delivered shipment

1. Outbound clerk creates an order for 30 + 10 units.
2. Allocates stock; pick tasks appear in location order.
3. Picker confirms both tasks; stock moves to staging.
4. Packer creates one package, adds items, records weight, seals.
5. Clerk dispatches with a carrier and tracking number.
6. Shipment timeline receives a valid carrier webhook; status becomes IN_TRANSIT.
7. Carrier sends DELIVERED; clerk uploads POD.
8. Manager shipment report shows on-time delivery.
9. Customer notification is recorded in the in-app notification log.

**Pass:** no negative stock, correct shipment state, timeline complete, report accurate.

### E2E-03 — Cycle count to reconciled stock

1. Inventory officer schedules a count for a zone.
2. Counter records one line with a variance above threshold and one exact match.
3. System requires a recount for the variance.
4. Recount confirms the quantity; officer submits.
5. Manager approves.
6. Stock matches the count; COUNT_CORRECTION movement exists; accuracy KPI updates.

### E2E-04 — Shipment exception

1. Carrier webhook reports DELAY.
2. Exception is created and assigned to the outbound clerk.
3. Clerk investigates, adds notes, resolves.
4. Dashboard open-exception count decreases; audit trail shows the resolution.

---

## 8.7 Non-functional tests

### 8.7.1 Performance and load

| ID | Test | Target |
|----|------|--------|
| TC-PE-01 | 150 concurrent users for 30 minutes, mixed reads/writes | p95 read < 500 ms; p95 write < 1.5 s; error rate < 1% |
| TC-PE-02 | Inventory search over 100k rows with filters | < 1 s |
| TC-PE-03 | 25,000 package lifecycle events in a day (simulated) | No queue backlog > 5 min; no lost events |
| TC-PE-04 | Monthly report over 1M movement rows | < 30 s or asynchronous completion |
| TC-PE-05 | Dashboard load | < 2 s on 10 Mbps |
| TC-PE-06 | Concurrent allocation of the same inventory item | Exactly one winner per unit; no oversell |

### 8.7.2 Security

| ID | Test | Expected |
|----|------|----------|
| TC-SE-01 | Access every endpoint with each role | Only permitted endpoints return 2xx |
| TC-SE-02 | IDOR attempt (read another user's notification/report) | 403/404 |
| TC-SE-03 | SQL injection strings in search/filter fields | No error leakage; parameterised queries |
| TC-SE-04 | Stored XSS in product name/notes | Rendered encoded; no script execution |
| TC-SE-05 | Webhook replay and signature tampering | Rejected |
| TC-SE-06 | Expired/revoked access and refresh tokens | 401 |
| TC-SE-07 | Manual security review (ZAP baseline is future work) | No known high/critical issues in reviewed flows |
| TC-SE-08 | Dependency and container scan | No critical vulnerabilities |
| TC-SE-09 | Sensitive data in logs/responses | Passwords, tokens, secrets absent |
| TC-SE-10 | File upload with executable MIME type | Rejected |

### 8.7.3 Reliability and recovery

| ID | Test | Expected |
|----|------|----------|
| TC-AV-01 | Kill the API during a transaction | Transaction rolls back; no partial stock |
| TC-AV-02 | Database restart during a stock transaction | Transaction rolls back; no partial movement is written |
| TC-AV-03 | Restore latest backup into staging | Data consistent; RTO ≤ 4 h, RPO ≤ 15 min |
| TC-AV-04 | Carrier API timeout | Circuit breaker opens; dispatch still succeeds with manual tracking |
| TC-AV-05 | Disk usage alert | Health dashboard shows warning before failure |

### 8.7.4 Usability and compatibility

| ID | Test | Expected |
|----|------|----------|
| TC-US-01 | Trained clerk receives 10 lines with a scanner | < 3 minutes |
| TC-US-02 | Keyboard-only completion of receiving | All actions reachable |
| TC-US-03 | 10-inch tablet layout | No horizontal scroll on core screens |
| TC-US-04 | Chrome, Edge, Firefox latest two versions | Core journeys pass |
| TC-US-05 | Screen reader labels on forms | Inputs and errors announced |

---

## 8.8 Regression and automation

- Every defect fix adds a regression test.
- CI runs unit + integration + API tests on every pull request.
- Nightly runs E2E, migration, and contract tests.
- Weekly runs performance smoke and ZAP baseline on staging.
- Unit test output is produced by `npm test`; Playwright and performance reports are future work.

Suggested CI pipeline:

```text
install → unit tests (`node:test`) → package → smoke check
     → deploy staging → E2E → performance smoke → security scan → report
```

---

## 8.9 Defect management

| Severity | Definition | Example | Target fix |
|----------|------------|---------|------------|
| S1 — Critical | Data loss/corruption, security breach, system unusable | Stock goes negative; auth bypass | Same day, release blocker |
| S2 — High | Major workflow broken, no workaround | Cannot dispatch; webhook crashes | Within 2 days, release blocker |
| S3 — Medium | Workflow impaired with workaround | Incorrect sort order; missing filter | Within sprint |
| S4 — Low | Cosmetic or minor | Label alignment; typo | Backlog |

Defect workflow: New → Triaged → In Progress → Fixed → Ready for Retest → Verified → Closed (or Reopened). Each defect records severity, environment, steps, expected/actual, evidence, requirement ID, and linked test case.

---

## 8.10 Test metrics

| Metric | Formula | Target |
|--------|---------|--------|
| Requirement coverage | Requirements with ≥1 executed test / total M requirements | 100% |
| Test execution | Executed / planned | ≥ 95% |
| Pass rate | Passed / executed | ≥ 98% |
| Defect density | Defects / module | Tracked, decreasing |
| Defect removal efficiency | Defects found before UAT / total | ≥ 90% |
| Automation coverage | Automated tests / total regression tests | ≥ 70% |
| Mean time to detect (monitoring) | Alert to acknowledgement | < 5 min |

---

## 8.11 Test schedule

| Week | Activity |
|------|----------|
| 9 | Test environment, test data, unit test baseline |
| 10 | Auth/user/goods API + E2E smoke |
| 11 | Inbound + inventory integration tests |
| 12 | Concurrency and stock-integrity tests |
| 13 | Outbound + tracking E2E |
| 14 | Reports, performance, security |
| 15 | Regression, UAT, defect fixing |
| 16 | Final regression, evidence pack, demo rehearsal |

---

## 8.12 Risks and mitigations

| Risk | Mitigation |
|------|------------|
| Test data drifts from production behaviour | Anonymised production-like data for staging; fixture factories for unit tests |
| Carrier APIs unavailable in the lab | Mock server + recorded payloads; manual tracking path always tested |
| Concurrency bugs are intermittent | Repeated stress tests and deterministic lock-order tests |
| E2E tests are flaky | Stable selectors, seeded data, retries only for network flakiness |
| Time lost to environment issues | Documented local Node/MySQL setup; health endpoint; one-command seed |
| Security scan noise | Baseline + triage; focus on high/critical findings |

---

## 8.13 Test evidence pack (for submission)

1. Test plan (this document).
2. Requirement coverage report.
3. Automated unit-test results from `npm test`.
4. API test collection (Postman/Bruno or REST Assured report).
5. Performance test summary (future work; k6 or autocannon).
6. Security scan report (ZAP baseline).
7. Backup/restore drill record.
8. UAT sign-off sheet.
9. Defect log with status.
10. Screenshots/video of E2E-01 and E2E-02.
