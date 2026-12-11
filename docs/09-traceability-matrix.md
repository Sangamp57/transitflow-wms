# 9. Requirements Traceability Matrix

This matrix links each functional requirement to its design, API, data, and verification.

**Legend:** UC = use case in [`04-uml-design.md`](04-uml-design.md); API = endpoint in [`06-api-design.md`](06-api-design.md); TC = test case in [`08-test-plan.md`](08-test-plan.md).

---

## 9.1 User and administration

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-UM-01 | Login with a server-side session | UC-10, seq-login | `POST /auth/login`, `/auth/logout` | `users`, `sessions` | TC-UM-01, TC-UM-02 |
| FR-UM-02 | Account lockout after 5 failures | UC-10, seq-login | `POST /auth/login` | `users` | TC-UM-03 |
| FR-UM-03 | User CRUD / deactivate / reset | UC-10, class-admin | `/users`, `/users/{id}/status` | `users`, `user_roles` | TC-UM-05 |
| FR-UM-04 | Role and permission management | UC-10, class-core | `/roles`, `/roles/{id}/permissions` | `roles`, `permissions`, `role_permissions`, `user_roles` | TC-UM-04, TC-SE-01 |
| FR-UM-05 | Profile and password change | seq-login | `/auth/me`, `/auth/change-password` | `users`, `refresh_tokens` | TC-UM-06 |
| FR-UM-06 | Audit all sensitive changes | class-admin, all sequences | Application service + `AuditService` | `audit_logs` | TC-UM-07, TC-INV-08 |
| FR-UM-07 | Audit search and export | class-admin | `GET /audit-logs` | `audit_logs` | TC-UM-08 |
| FR-UM-08 | System settings | class-admin | `/settings`, `/settings/{key}` | `system_settings` | TC-UM-09 |
| FR-UM-09 | Backup records and trigger | class-admin | `/backups`, `POST /backups` | `backups` | TC-UM-10 |

## 9.2 Goods registration

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-GR-01 | Category hierarchy | UC-01, class-core | `/product-categories` | `product_categories` | TC-GR-06 |
| FR-GR-02 | Product CRUD | UC-01, class-core | `/products`, `/products/{id}` | `products` | TC-GR-01, TC-GR-02 |
| FR-GR-03 | Product attributes and constraints | class-core | `/products` | `products` | TC-GR-01, TC-GR-03 |
| FR-GR-04 | Customer management | UC-01, class-core | `/customers` | `customers` | TC-GR-07 |
| FR-GR-05 | Consignment registration | UC-01, activity-inbound | `/consignments` | `consignments`, `consignment_items` | TC-GR-04, TC-GR-05 |
| FR-GR-06 | Attachments | class-inbound | `/attachments` | `attachments` | TC-GR-08 |
| FR-GR-07 | Search/filter goods | UI S-06/S-07 | `GET` list endpoints | Product/customer/consignment tables | TC-GR-01, TC-GR-04 |
| FR-GR-08 | Barcode/QR labels | UI S-06/S-08 | Label print view | `products`, `receipt_lines`, `packages` | TC-GR-09 |
| FR-GR-09 | CSV import | UI S-06 | Import endpoint (future) | `products`, `customers` | Backlog |

## 9.3 Inbound

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-IB-01 | Create receipt | UC-02, activity-inbound | `POST /receipts` | `goods_receipts`, `receipt_lines` | TC-IB-01 |
| FR-IB-02 | Mark arrived | UC-02, state-receipt | `POST /receipts/{id}/arrive` | `goods_receipts` | TC-IB-02 |
| FR-IB-03 | Record received/damaged/short | UC-02, seq-receive-putaway | `POST /receipts/{id}/receive` | `receipt_lines` | TC-IB-03, TC-IB-04 |
| FR-IB-04 | Quality check | UC-02, activity-inbound | `POST /receipts/{id}/receive` | `receipt_lines` | TC-IB-06 |
| FR-IB-05 | Generate put-away tasks | UC-03, seq-receive-putaway | Receipt response / `GET /putaway-tasks` | `putaway_tasks`, `storage_locations` | TC-IB-07 |
| FR-IB-06 | Confirm put-away | UC-03, seq-receive-putaway | `POST /putaway-tasks/{id}/complete` | `putaway_tasks`, `inventory_items`, `stock_movements` | TC-IB-08 |
| FR-IB-07 | Receipt lifecycle | state-receipt | Status transitions on actions | `goods_receipts` | TC-IB-09, TC-IB-11 |
| FR-IB-08 | Discrepancy capture | UC-02, class-inbound | `/receipts/{id}/discrepancies` | `receipt_discrepancies`, `attachments` | TC-IB-05 |
| FR-IB-09 | Barcode receiving | UI S-04 | Scanner lookup | `products`, `receipt_lines` | TC-IB-10 |
| FR-IB-10 | Inbound workload dashboard | UI S-02 | `GET /dashboard/summary` | `goods_receipts` | TC-RM-06 |

## 9.4 Inventory

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-INV-01 | Real-time stock by dimensions | UC-03/04, class-core | `GET /inventory` | `inventory_items`, views | TC-INV-01 |
| FR-INV-02 | Available quantity rule | class-core | `GET /inventory` | `inventory_items` | TC-INV-02, TC-PE-06 |
| FR-INV-03 | Location management | UI S-09 | `/locations` | `storage_locations` | UI/API test |
| FR-INV-04 | Stock transfer | UC-04, activity-cycle-count | `/transfers`, `/transfers/{id}/complete` | `stock_transfers`, `stock_transfer_lines`, `stock_movements` | TC-INV-03, TC-INV-04 |
| FR-INV-05 | Schedule cycle count | UC-05, activity-cycle-count | `/cycle-counts` | `cycle_counts`, `cycle_count_lines` | TC-INV-05 |
| FR-INV-06 | Count variance and recount | UC-05, seq-cycle-count | `/cycle-counts/{id}/lines` | `cycle_count_lines` | TC-INV-06, TC-INV-07 |
| FR-INV-07 | Adjustment request/approval | UC-05, seq-cycle-count | `/adjustments`, `/adjustments/{id}/approve` | `adjustments`, `inventory_items`, `stock_movements` | TC-INV-08, TC-INV-09, TC-INV-10 |
| FR-INV-08 | Movement history | class-core | `GET /inventory/movements` | `stock_movements` | TC-INV-11 |
| FR-INV-09 | Low-stock/expiry/aging alerts | UI S-02/S-08 | `GET /inventory/alerts` | `inventory_items`, `products`, `v_low_stock` | TC-INV-12 |
| FR-INV-10 | Allocations visibility | class-outbound | `GET /outbound-orders/{id}` | `inventory_allocations` | TC-INV-13 |
| FR-INV-11 | Inventory export | UI S-08 | Export endpoint | views | TC-RM-05 |

## 9.5 Outbound

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-OB-01 | Order CRUD/cancel | UC-06, activity-outbound | `/outbound-orders` | `outbound_orders`, `outbound_order_lines` | TC-OB-01, TC-OB-12 |
| FR-OB-02 | Availability check / shortages | UC-06, seq-allocate | `GET /outbound-orders/{id}/shortages` | `inventory_items`, lines | TC-OB-02 |
| FR-OB-03 | FIFO/FEFO allocation | UC-06, seq-allocate | `POST /outbound-orders/{id}/allocate` | `inventory_allocations`, `inventory_items` | TC-OB-03, TC-OB-04, TC-PE-06 |
| FR-OB-04 | Pick task generation/assignment | UC-07, seq-allocate | `/pick-tasks`, `/pick-tasks/{id}/assign` | `pick_tasks` | TC-OB-05 |
| FR-OB-05 | Pick confirmation / short pick | UC-07, seq-pick-pack-dispatch | `POST /pick-tasks/{id}/pick` | `pick_tasks`, `inventory_items`, `stock_movements` | TC-OB-06, TC-OB-07 |
| FR-OB-06 | Packing | UC-07, seq-pick-pack-dispatch | `/packages`, `/packages/{id}/seal` | `packages`, `package_items` | TC-OB-08 |
| FR-OB-07 | Dispatch validation | UC-07, state-outbound-order | `POST /outbound-orders/{id}/dispatch` | orders, lines, packages | TC-OB-09 |
| FR-OB-08 | Dispatch and shipment creation | UC-07, seq-pick-pack-dispatch | `POST /outbound-orders/{id}/dispatch` | `shipments`, `stock_movements` | TC-OB-10, TC-OB-11 |
| FR-OB-09 | Outbound workload dashboard | UI S-02 | `GET /dashboard/summary` | orders, shipments | TC-RM-06 |

## 9.6 Shipment tracking

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-ST-01 | Shipment record | UC-07, class-outbound | Dispatch response / `/shipments` | `shipments`, `carriers` | TC-ST-01 |
| FR-ST-02 | Manual tracking event | UC-08, state-shipment | `POST /shipments/{id}/events` | `shipment_events` | TC-ST-02 |
| FR-ST-03 | Carrier webhook/polling | UC-08, seq-carrier-webhook | `POST /webhooks/carriers/{code}` | `carrier_webhook_events`, `shipment_events` | TC-ST-03, TC-ST-04, TC-ST-05 |
| FR-ST-04 | Shipment timeline | UC-08, UI S-20 | `GET /shipments/{id}/events` | `shipment_events` | TC-ST-08 |
| FR-ST-05 | Exception management | UC-08, class-outbound | `/shipments/{id}/exceptions`, `/shipment-exceptions/{id}` | `shipment_exceptions` | TC-ST-06, E2E-04 |
| FR-ST-06 | Proof of delivery | UC-08 | `POST /shipments/{id}/pod` | `attachments`, `shipments` | TC-ST-07 |
| FR-ST-07 | Status notifications | UC-08, seq-carrier-webhook | SSE notification layer | `notifications` | TC-ST-09 |

## 9.7 Reports and maintenance

| Requirement | Summary | Design (UC / diagram) | API | Tables | Tests |
|-------------|---------|-----------------------|-----|--------|-------|
| FR-RM-01 | Daily operations report | UC-09, seq-report | `GET /reports/daily` | views, `report_runs` | TC-RM-01 |
| FR-RM-02 | Monthly operations report | UC-09, seq-report | `GET /reports/monthly`, `/reports/runs` | views, `report_runs` | TC-RM-02 |
| FR-RM-03 | Inventory valuation/aging | UC-09 | `GET /reports/inventory` | `inventory_items`, views | TC-RM-03 |
| FR-RM-04 | Shipment performance | UC-09 | `GET /reports/shipment-performance` | `v_shipment_performance` | TC-RM-04 |
| FR-RM-05 | Export and report runs | UC-09, seq-report | `/reports/runs`, `/download` | `report_runs`, `attachments` | TC-RM-05 |
| FR-RM-06 | Dashboard KPIs | UI S-02 | `GET /dashboard/summary` | views | TC-RM-06 |
| FR-RM-07 | System health | UI S-28 | `GET /api/v1/health` | health check + MySQL round-trip | TC-RM-07 |
| FR-RM-08 | Maintenance tickets | UI S-28 | `/maintenance/tickets` | `maintenance_tickets` | TC-RM-08 |
| FR-RM-09 | Notifications | UI S-29 | `/notifications`, `/events/stream` | `notifications` | TC-RM-09 |
| FR-RM-10 | Retention | Database design §5.9 | Scheduled jobs | all transaction tables | Backup/retention review |

---

## 9.8 Non-functional coverage

| NFR group | Design evidence | Verification |
|-----------|-----------------|--------------|
| Performance (NFR-PE) | Indexed MySQL queries, pagination, in-app reports and CSV exports | TC-PE-01 … TC-PE-06 |
| Availability/reliability (NFR-AV) | Health endpoint, database backups and a documented restore process | TC-AV-01 … TC-AV-05 |
| Security (NFR-SE) | Server-side sessions, scrypt passwords, RBAC, validation, audit and rate limits | TC-SE-01 … TC-SE-10 |
| Usability/accessibility (NFR-US) | Scanner-first UI, keyboard flows, focus states and responsive layout | TC-US-01 … TC-US-05 |
| Maintainability (NFR-MA) | Modular monolith, route modules, shared helpers, unit tests and CI | `npm test`, GitHub Actions |
| Compliance (NFR-CO) | Data minimisation, masking, retention policy | Audit/export review |

---

## 9.9 Coverage summary

| Module | Must requirements | Covered by design | Covered by tests |
|--------|-------------------|-------------------|------------------|
| User & Admin | 7 | 7 | 7 |
| Goods | 6 | 6 | 6 |
| Inbound | 8 | 8 | 8 |
| Inventory | 9 | 9 | 9 |
| Outbound | 8 | 8 | 8 |
| Shipment tracking | 5 | 5 | 5 |
| Reports & maintenance | 6 | 6 | 6 |
| **Total** | **49** | **49** | **49** |

The full SRS contains **65 functional requirements**: 49 must-have (M), 15 should-have (S), and 1 could-have (C). Every **M** requirement has at least one design artifact and one planned test; S and C items are scheduled after the release-1 baseline. The traceability matrix is updated whenever a requirement, endpoint, table, or test changes.
