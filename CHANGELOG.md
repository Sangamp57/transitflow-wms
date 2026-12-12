# Changelog

All notable changes to Waypoint WMS are documented in this file. The project follows [Semantic Versioning](https://semver.org/).

## [2.0.0] - 2026-12-12

### Added

- Waypoint branding, a green operations dashboard and a responsive workspace for desktop and phone widths.
- Inventory workspace with stock by product, location, lot, expiry and status, plus low-stock, expiring and allocated filters.
- Stock card with bucket detail and the movement ledger behind every balance.
- Transfers, manager-approved adjustments and scoped stocktakes with stale-snapshot protection.
- Quarantine, release and disposal actions for damaged or expired stock.
- FEFO allocation, an expiry workbench and blocking of expired stock from outbound orders.
- Replenishment suggestions, supplier master data, purchase orders and partial receipts with over-receipt validation.
- Inventory integrity checks for negative, over-allocated, expired and inconsistent stock.
- Receiving, put-away, outbound orders, wave picking, packing, dispatch and shipment tracking.
- Public tracking page, server-sent notifications, CSV exports and an installable PWA shell.
- Mermaid documentation images for the architecture, database ERD, inventory flow, UML class model and order-to-dispatch sequence.
- Documentation index, application screenshot gallery and ready-to-run API request examples.
- Thirteen unit tests for shared utility and security helpers, plus a GitHub Actions CI workflow.

### Changed

- Aligned the design documents with the delivered Express 5, MySQL 8 and vanilla JavaScript stack.
- Improved keyboard focus styles, skip navigation and responsive behaviour in the web client.
- Expanded setup, demo, database, testing and troubleshooting notes in the README.

### Fixed

- Preserved stock consistency through explicit transactions, row locks and append-only movement records.
- Rejected expired allocation, over-receipt and stale stocktake submissions with clear error codes.
- Removed stale local diagram exports, duplicate presentation files and superseded outline material from the repository.

## [1.0.0]

Initial course release with authentication, receiving, inventory, outbound orders, wave picking, shipment tracking, reports and administration.
