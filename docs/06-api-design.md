# 6. REST API Design

**Base URL:** `/api/v1`  
**Format:** JSON (UTF-8), ISO-8601 timestamps where returned  
**Authentication:** `Authorization: Bearer <session-token>`  
**Authorization:** permission code required per endpoint (see [`02-srs.md`](02-srs.md) for the role model)

> **As-built note:** The delivered API uses server-side sessions, not JWT access/refresh tokens. Endpoints marked as future work in this document are not mounted in the current server. See [`00-as-built.md`](00-as-built.md).

---

## 6.1 Conventions

### 6.1.1 HTTP methods

| Method | Use |
|--------|-----|
| `GET` | Read, never changes state |
| `POST` | Create a resource or execute a domain action (`/allocate`, `/receive`) |
| `PATCH` | Partial update |
| `PUT` | Full replacement of a mapping (e.g. role permissions) |
| `DELETE` | Deactivate where history exists; otherwise remove |

### 6.1.2 Status codes

| Code | Meaning |
|------|---------|
| 200 | Success with body |
| 201 | Created; `Location` header points to the resource |
| 202 | Accepted for asynchronous processing (report run, dispatch handover) |
| 204 | Success without body |
| 400 | Malformed request or validation error |
| 401 | Missing/invalid/expired token |
| 403 | Authenticated but not permitted |
| 404 | Resource not found or not visible to the user |
| 409 | Conflict: duplicate, stale version, invalid state transition, idempotency mismatch |
| 422 | Business rule violation (e.g. insufficient stock) |
| 429 | Rate limited |
| 500 | Unexpected server error |
| 503 | Dependency unavailable (database/carrier), with `Retry-After` |

### 6.1.3 Error body

```json
{
  "timestamp": "2026-11-05T09:14:22Z",
  "status": 422,
  "code": "INSUFFICIENT_STOCK",
  "message": "Available quantity is lower than requested.",
  "details": [
    { "field": "lines[0].quantity", "message": "Requested 30, available 12." }
  ],
  "traceId": "4f1d8a3c9b7e4a0f"
}
```

`code` is a stable machine-readable value. The UI shows `message`; support uses `traceId` to find logs.

### 6.1.4 Pagination, sorting, filtering

```http
GET /api/v1/products?page=0&size=20&sort=name,asc&search=router&categoryId=3&active=true
```

```json
{
  "content": [ ... ],
  "page": 0,
  "size": 20,
  "totalElements": 137,
  "totalPages": 7,
  "first": true,
  "last": false
}
```

- Default `size=20`, maximum `100`.
- Sort format: `field,asc|desc`; multiple sorts allowed.
- Unknown filters return 400.
- Dates use `yyyy-MM-dd`; date-times use ISO-8601 with `Z` or offset.

### 6.1.5 Idempotency

`POST` endpoints that create a business document accept:

```http
Idempotency-Key: 7a1f0c2e-5b6d-4a21-9f8e-2d3c4b5a6f70
```

- Key is stored for 24 hours with the request hash and response.
- Same key + same payload → original response.
- Same key + different payload → `409 IDEMPOTENCY_KEY_REUSED`.

Applies to: receipts, outbound orders, adjustments, report runs, manual shipment events.

### 6.1.6 Optimistic concurrency

Mutable resources expose `version`. Updates may send:

```http
If-Match: "7"
```

A stale version returns `409 STALE_VERSION` with the current representation in `details`.

### 6.1.7 Rate limits

| Endpoint group | Limit |
|----------------|-------|
| `/auth/login` | 10 requests/minute/IP + account lockout |
| `/auth/forgot-password` | 3 requests/hour/email |
| General authenticated API | 600 requests/minute/user |
| Carrier webhook | 1,000 requests/minute/carrier |

Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`.

### 6.1.8 Permissions

Every endpoint is guarded by a permission code. Examples:

| Permission | Allows |
|------------|--------|
| `goods:read` | View products/categories |
| `inbound:receive` | Receive goods and record QC |
| `inventory:adjust` | Request an adjustment |
| `inventory:approve` | Approve an adjustment/transfer |
| `outbound:allocate` | Allocate stock |
| `outbound:dispatch` | Dispatch and create shipments |
| `shipment:exception` | Manage shipment exceptions |
| `report:run` | Generate reports |

The API returns `403` even if the UI hides the action.

---

## 6.2 Endpoint catalogue

### 6.2.1 Authentication

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| POST | `/auth/register` | public | Request a new account |
| GET | `/auth/registration-status` | public | Check whether an account was approved |
| POST | `/auth/login` | public | Authenticate and create a server-side session |
| POST | `/auth/logout` | authenticated | Destroy the current session |
| GET | `/auth/me` | authenticated | Current user, role and permissions |
| POST | `/auth/change-password` | authenticated | Change own password |

### 6.2.2 Users, roles, audit, settings, backups

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/users` | `user:read` | List/search users |
| POST | `/users` | `user:write` | Create user |
| GET | `/users/{id}` | `user:read` | User detail |
| PATCH | `/users/{id}` | `user:write` | Update profile/roles |
| PATCH | `/users/{id}/status` | `user:write` | Activate/deactivate |
| POST | `/users/{id}/reset-password` | `user:write` | Admin reset |
| GET | `/roles` | `role:read` | List roles |
| POST | `/roles` | `role:write` | Create role |
| PUT | `/roles/{id}/permissions` | `role:write` | Replace role permissions |
| GET | `/permissions` | `role:read` | Permission catalogue |
| GET | `/audit-logs` | `audit:read` | Search audit trail |
| GET | `/settings` | `settings:write` | List settings |
| PATCH | `/settings/{key}` | `settings:write` | Update a setting |
| GET | `/backups` | `backup:manage` | List backup records |
| POST | `/backups` | `backup:manage` | Trigger backup |
| GET | `/backups/{id}` | `backup:manage` | Backup detail |

### 6.2.3 Goods registration

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/product-categories` | `goods:read` | Category tree |
| POST | `/product-categories` | `goods:write` | Create category |
| PATCH | `/product-categories/{id}` | `goods:write` | Update category |
| GET | `/products` | `goods:read` | Search products |
| POST | `/products` | `goods:write` | Create product |
| GET | `/products/{id}` | `goods:read` | Product detail |
| PATCH | `/products/{id}` | `goods:write` | Update product |
| GET | `/products/barcode/{barcode}` | `goods:read` | Scanner lookup |
| GET | `/customers` | `customer:read` | Search customers |
| POST | `/customers` | `customer:write` | Create customer |
| GET | `/customers/{id}` | `customer:read` | Customer detail |
| PATCH | `/customers/{id}` | `customer:write` | Update customer |
| GET | `/consignments` | `consignment:read` | Search consignments |
| POST | `/consignments` | `consignment:write` | Register consignment |
| GET | `/consignments/{id}` | `consignment:read` | Consignment detail |
| PATCH | `/consignments/{id}` | `consignment:write` | Update consignment |
| POST | `/attachments` | relevant write permission | Upload a file |
| GET | `/attachments/{id}` | relevant read permission | Metadata |
| GET | `/attachments/{id}/download` | relevant read permission | Short-lived signed download |

### 6.2.4 Inbound

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/receipts` | `inbound:read` | Receipt queue/search |
| POST | `/receipts` | `inbound:write` | Create receipt (manual or from consignment) |
| GET | `/receipts/{id}` | `inbound:read` | Receipt with lines and tasks |
| PATCH | `/receipts/{id}` | `inbound:write` | Update header/lines while editable |
| POST | `/receipts/{id}/arrive` | `inbound:receive` | Mark arrived |
| POST | `/receipts/{id}/receive` | `inbound:receive` | Record quantities and QC |
| POST | `/receipts/{id}/cancel` | `inbound:write` | Cancel before receiving |
| GET | `/receipts/{id}/discrepancies` | `inbound:read` | Discrepancy list |
| POST | `/receipts/{id}/discrepancies` | `inbound:receive` | Add discrepancy |
| GET | `/putaway-tasks` | `inbound:read` | Put-away queue |
| POST | `/putaway-tasks/{id}/assign` | `inbound:putaway` | Assign task |
| POST | `/putaway-tasks/{id}/complete` | `inbound:putaway` | Confirm put-away |

### 6.2.5 Inventory

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/inventory` | `inventory:read` | Stock by product/location/lot/status |
| GET | `/inventory/{id}` | `inventory:read` | Inventory bucket detail |
| GET | `/inventory/movements` | `inventory:read` | Movement ledger search |
| GET | `/inventory/alerts` | `inventory:read` | Low stock, expiry, aging, blocked |
| GET | `/locations` | `inventory:read` | Location list/tree |
| POST | `/locations` | `inventory:write` | Create location |
| PATCH | `/locations/{id}` | `inventory:write` | Update/block location |
| GET | `/transfers` | `inventory:read` | Transfer list |
| POST | `/transfers` | `inventory:transfer` | Request transfer |
| GET | `/transfers/{id}` | `inventory:read` | Transfer detail |
| POST | `/transfers/{id}/approve` | `inventory:approve` | Approve |
| POST | `/transfers/{id}/complete` | `inventory:transfer` | Complete physical move |
| GET | `/cycle-counts` | `inventory:read` | Count list |
| POST | `/cycle-counts` | `inventory:count` | Schedule count |
| POST | `/cycle-counts/{id}/start` | `inventory:count` | Start count |
| POST | `/cycle-counts/{id}/lines` | `inventory:count` | Record counted quantities |
| POST | `/cycle-counts/{id}/submit` | `inventory:count` | Submit for approval |
| POST | `/cycle-counts/{id}/approve` | `inventory:approve` | Approve and reconcile |
| GET | `/adjustments` | `inventory:read` | Adjustment list |
| POST | `/adjustments` | `inventory:adjust` | Request adjustment |
| POST | `/adjustments/{id}/approve` | `inventory:approve` | Approve and apply |
| POST | `/adjustments/{id}/reject` | `inventory:approve` | Reject with reason |

### 6.2.6 Outbound

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/outbound-orders` | `outbound:read` | Order list/search |
| POST | `/outbound-orders` | `outbound:write` | Create order |
| GET | `/outbound-orders/{id}` | `outbound:read` | Order detail |
| PATCH | `/outbound-orders/{id}` | `outbound:write` | Update while DRAFT |
| POST | `/outbound-orders/{id}/allocate` | `outbound:allocate` | Reserve stock and generate pick tasks |
| GET | `/outbound-orders/{id}/shortages` | `outbound:read` | Current shortages |
| POST | `/outbound-orders/{id}/cancel` | `outbound:write` | Cancel and release allocations |
| GET | `/pick-tasks` | `outbound:read` | Pick queue |
| POST | `/pick-tasks/{id}/assign` | `outbound:pick` | Assign to a picker |
| POST | `/pick-tasks/{id}/pick` | `outbound:pick` | Confirm picked quantity |
| GET | `/outbound-orders/{id}/packages` | `outbound:read` | Package list |
| POST | `/outbound-orders/{id}/packages` | `outbound:pack` | Create package |
| POST | `/packages/{id}/items` | `outbound:pack` | Add picked items |
| POST | `/packages/{id}/seal` | `outbound:pack` | Seal package |
| POST | `/outbound-orders/{id}/dispatch` | `outbound:dispatch` | Validate, dispatch, create shipment |

### 6.2.7 Shipments and tracking

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/shipments` | `shipment:read` | Shipment list/search |
| GET | `/shipments/{id}` | `shipment:read` | Shipment detail |
| GET | `/shipments/{id}/events` | `shipment:read` | Tracking timeline |
| POST | `/shipments/{id}/events` | `shipment:write` | Manual tracking event |
| POST | `/shipments/{id}/exceptions` | `shipment:exception` | Raise exception |
| PATCH | `/shipment-exceptions/{id}` | `shipment:exception` | Assign/investigate/resolve |
| POST | `/shipments/{id}/pod` | `shipment:pod` | Upload proof of delivery |
| GET | `/tracking/{trackingNo}` | `shipment:read` | Lookup by tracking number |
| POST | `/webhooks/carriers/{carrierCode}` | signature | Carrier event ingestion |

### 6.2.8 Reports, dashboard, maintenance

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| GET | `/reports/daily?date=2026-11-05` | `report:read` | Daily operations |
| GET | `/reports/monthly?month=2026-11` | `report:read` | Monthly operations |
| GET | `/reports/inventory?type=valuation` | `report:read` | Inventory valuation/aging |
| GET | `/reports/shipment-performance` | `report:read` | Carrier/SLA metrics |
| POST | `/reports/runs` | `report:run` | Queue a report (PDF/CSV/XLSX) |
| GET | `/reports/runs` | `report:read` | My report runs |
| GET | `/reports/runs/{id}` | `report:read` | Run status |
| GET | `/reports/runs/{id}/download` | `report:export` | Signed download |
| GET | `/dashboard/summary` | `dashboard:read` | KPI summary |
| GET | `/maintenance/tickets` | `ticket:read` | Ticket list |
| POST | `/maintenance/tickets` | `ticket:write` | Create ticket |
| PATCH | `/maintenance/tickets/{id}` | `ticket:write` | Update/assign/resolve |
| GET | `/notifications` | `notification:read` | Inbox |
| POST | `/notifications/{id}/read` | `notification:read` | Mark read |
| POST | `/notifications/read-all` | `notification:read` | Mark all read |
| GET | `/health` | public | API and database health |
| GET | `/events/stream` | authenticated | Server-sent notifications |
| GET | `/tracking/stream` | shipment | Live shipment positions |

---

## 6.3 Key request/response examples

### 6.3.1 Login

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "inbound@transitflow.local",
  "password": "<demo-password>"
}
```

```json
{
  "token": "session-token-value",
  "user": {
    "id": 3,
    "name": "Wang Fang",
    "initials": "WF",
    "role": "Inbound Clerk",
    "email": "inbound@transitflow.local",
    "title": "Receiving dock",
    "permissions": ["inbound", "goods", "inventory"]
  },
  "permissions": ["inbound", "goods", "inventory"]
}
```

The token is stored by the browser and sent as `Authorization: Bearer <token>` on later requests. Logout destroys the server-side session.

### 6.3.2 Create a receipt

```http
POST /api/v1/receipts
Idempotency-Key: 7a1f0c2e-5b6d-4a21-9f8e-2d3c4b5a6f70
Content-Type: application/json

{
  "consignmentId": 1,
  "customerId": 1,
  "warehouseId": 1,
  "supplierName": "Shanghai E-Commerce Co.",
  "expectedDate": "2026-11-06",
  "dockDoor": "D-03",
  "lines": [
    { "lineNo": 1, "productId": 1, "expectedQty": 120, "lotNo": "LOT-EL-2601", "expiryDate": "2027-11-05" },
    { "lineNo": 2, "productId": 2, "expectedQty": 80,  "lotNo": "LOT-EL-2602", "expiryDate": "2027-11-05" }
  ]
}
```

```json
{
  "id": 41,
  "receiptNo": "RCV-2026-0041",
  "status": "DRAFT",
  "createdAt": "2026-11-05T09:20:11Z",
  "version": 0,
  "lines": [
    { "id": 101, "lineNo": 1, "productId": 1, "expectedQty": 120, "receivedQty": 0, "status": "PENDING" },
    { "id": 102, "lineNo": 2, "productId": 2, "expectedQty": 80,  "receivedQty": 0, "status": "PENDING" }
  ]
}
```

### 6.3.3 Receive and quality-check

```http
POST /api/v1/receipts/41/receive
Content-Type: application/json

{
  "version": 1,
  "lines": [
    {
      "lineId": 101,
      "receivedQty": 120,
      "damagedQty": 0,
      "qcStatus": "PASSED",
      "acceptedQty": 120,
      "quarantinedQty": 0,
      "discrepancies": []
    },
    {
      "lineId": 102,
      "receivedQty": 78,
      "damagedQty": 2,
      "qcStatus": "PASSED",
      "acceptedQty": 76,
      "quarantinedQty": 0,
      "discrepancies": [
        { "type": "DAMAGE", "quantity": 2, "description": "Two retail boxes crushed at the corner." }
      ]
    }
  ]
}
```

```json
{
  "id": 41,
  "receiptNo": "RCV-2026-0041",
  "status": "PUTAWAY",
  "shortQty": 2,
  "putawayTasks": [
    { "id": 71, "taskNo": "PUT-2026-0071", "receiptLineId": 101, "suggestedLocation": "STO-A-01-01", "quantity": 120, "status": "PENDING" },
    { "id": 72, "taskNo": "PUT-2026-0072", "receiptLineId": 102, "suggestedLocation": "STO-A-01-02", "quantity": 76,  "status": "PENDING" }
  ]
}
```

### 6.3.4 Complete put-away

```http
POST /api/v1/putaway-tasks/71/complete
Content-Type: application/json

{
  "locationId": 5,
  "scannedProductBarcode": "8901001000011",
  "scannedLocationCode": "STO-A-01-01",
  "quantity": 120,
  "version": 0
}
```

```json
{
  "taskNo": "PUT-2026-0071",
  "status": "COMPLETED",
  "inventoryItemId": 301,
  "qtyOnHand": 120,
  "movementNo": "MV-2026-0101",
  "receiptStatus": "PUTAWAY"
}
```

### 6.3.5 Inventory query

```http
GET /api/v1/inventory?productId=1&status=AVAILABLE&page=0&size=50&sort=expiryDate,asc
```

```json
{
  "content": [
    {
      "inventoryItemId": 301,
      "warehouseCode": "WH-SH-01",
      "locationCode": "STO-A-01-01",
      "sku": "SKU-EL-1001",
      "productName": "Wireless Router",
      "lotNo": "LOT-EL-2601",
      "expiryDate": "2027-11-05",
      "qtyOnHand": 120,
      "qtyAllocated": 30,
      "qtyDamaged": 0,
      "qtyAvailable": 90,
      "status": "AVAILABLE"
    }
  ],
  "page": 0,
  "size": 50,
  "totalElements": 1,
  "totalPages": 1
}
```

### 6.3.6 Create and allocate an order

```http
POST /api/v1/outbound-orders
Content-Type: application/json

{
  "customerId": 3,
  "warehouseId": 1,
  "destinationAddress": "Shenzhen Electronics Ltd., No. 8 Keji Road, Shenzhen",
  "requestedShipDate": "2026-11-06",
  "priority": "HIGH",
  "lines": [
    { "lineNo": 1, "productId": 1, "quantity": 30 }
  ]
}
```

```http
POST /api/v1/outbound-orders/52/allocate
Content-Type: application/json

{
  "strategy": "FEFO",
  "allowPartial": false,
  "version": 0
}
```

```json
{
  "orderId": 52,
  "status": "ALLOCATED",
  "lines": [
    {
      "lineId": 201,
      "productId": 1,
      "quantityOrdered": 30,
      "quantityAllocated": 30,
      "shortage": 0,
      "allocations": [
        { "inventoryItemId": 301, "locationCode": "STO-A-01-01", "lotNo": "LOT-EL-2601", "quantity": 30 }
      ]
    }
  ],
  "pickTasks": [
    { "taskNo": "PK-2026-0031", "locationCode": "STO-A-01-01", "sku": "SKU-EL-1001", "quantity": 30, "status": "PENDING" }
  ]
}
```

### 6.3.7 Confirm a pick

```http
POST /api/v1/pick-tasks/31/pick
Content-Type: application/json

{
  "pickedQty": 30,
  "condition": "OK",
  "version": 0
}
```

A short pick sends `pickedQty` less than requested and `condition: "SHORT"`, which creates a shortage/exception and may allow a manager short-close.

### 6.3.8 Dispatch

```http
POST /api/v1/outbound-orders/52/dispatch
Content-Type: application/json

{
  "carrierId": 1,
  "serviceLevel": "EXPRESS",
  "trackingNo": "SF1234567890",
  "packageIds": [81],
  "handoverNote": "Handed to SF courier at 16:40",
  "version": 4
}
```

```json
{
  "orderId": 52,
  "orderNo": "SO-2026-0052",
  "status": "DISPATCHED",
  "shipment": {
    "id": 91,
    "shipmentNo": "SHP-2026-0091",
    "trackingNo": "SF1234567890",
    "carrier": "SF Express",
    "status": "PICKED_UP",
    "shippedAt": "2026-11-05T08:40:00Z"
  }
}
```

### 6.3.9 Carrier webhook

```http
POST /api/v1/webhooks/carriers/SF
Content-Type: application/json
X-Carrier-Signature: sha256=5e2b...
X-Carrier-Timestamp: 1762334400

{
  "eventId": "SF-EVT-998877",
  "trackingNo": "SF1234567890",
  "eventTime": "2026-11-06T08:15:00Z",
  "status": "OUT_FOR_DELIVERY",
  "location": "Beijing Chaoyang Delivery Station",
  "description": "Courier is out for delivery"
}
```

Response `202 Accepted`:

```json
{ "received": true, "duplicate": false }
```

Signature = HMAC-SHA256 of `timestamp + "." + rawBody` using the carrier secret. Timestamps older than 5 minutes are rejected. Duplicate `eventId` values return `200` with `duplicate: true`.

### 6.3.10 Report run

```http
POST /api/v1/reports/runs
Idempotency-Key: 0d9e...
Content-Type: application/json

{
  "reportType": "MONTHLY_OPERATIONS",
  "parameters": { "month": "2026-10", "warehouseId": 1 },
  "format": "PDF"
}
```

```json
{
  "id": 12,
  "reportType": "MONTHLY_OPERATIONS",
  "status": "QUEUED",
  "createdAt": "2026-11-05T09:30:00Z"
}
```

Poll `GET /reports/runs/12` until `status` is `COMPLETED`; then `GET /reports/runs/12/download` returns a `302` to a signed URL valid for 60 minutes.

---

## 6.4 DTO conventions

| Field style | Example |
|-------------|---------|
| JSON property names | `camelCase` |
| IDs | numbers (bigint) exposed as JSON numbers; JavaScript clients treat IDs as strings if they exceed `2^53` |
| Dates | `yyyy-MM-dd` |
| Timestamps | ISO-8601 UTC, e.g. `2026-11-05T09:30:00Z` |
| Money | string decimal, e.g. `"45.00"` |
| Quantity | string decimal, e.g. `"120.000"` |
| Enums | uppercase strings, e.g. `"AVAILABLE"` |
| Booleans | real booleans, not `"true"` |
| Nulls | explicit `null` for optional values; omitted fields in PATCH mean “no change” |

Quantities and money are serialised as decimal strings to avoid floating-point rounding errors.

---

## 6.5 API security checklist

- [x] Access token in `Authorization` header, never in URLs.
- [x] Refresh token rotation and reuse detection.
- [x] Permission check on every endpoint, not only on routes.
- [x] Object-level checks (e.g. user can only see their own notifications; report file ownership).
- [x] Idempotency on create operations.
- [x] Request size limits and file type validation.
- [x] No sensitive fields in responses (`passwordHash`, carrier secrets, internal storage keys).
- [x] CORS restricted to the SPA origin.
- [x] Security headers: `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- [x] Webhook HMAC + timestamp + replay protection.
- [x] Structured audit log for authentication, authorization failures, exports, approvals, and configuration changes.
