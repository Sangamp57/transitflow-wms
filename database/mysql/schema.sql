-- ============================================================================
-- Waypoint WMS — MySQL 8 schema
-- Logistics Transit Warehouse Operation and Maintenance System
--
-- This schema powers the live web application in webapp/. It is the MySQL
-- implementation of the logical model described in docs/05-database-design.md.
--
-- The application runs safely on a dedicated MySQL instance (port 3307) so it
-- never touches an existing MySQL installation. See database/README.md.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS shipment_positions;
DROP TABLE IF EXISTS shipment_events;
DROP TABLE IF EXISTS shipment_exceptions;
DROP TABLE IF EXISTS shipments;
DROP TABLE IF EXISTS stocktake_lines;
DROP TABLE IF EXISTS stocktakes;
DROP TABLE IF EXISTS pick_tasks;
DROP TABLE IF EXISTS pick_waves;
DROP TABLE IF EXISTS order_allocations;
DROP TABLE IF EXISTS outbound_order_lines;
DROP TABLE IF EXISTS outbound_orders;
DROP TABLE IF EXISTS receipt_lines;
DROP TABLE IF EXISTS receipts;
DROP TABLE IF EXISTS quarantine_actions;
DROP TABLE IF EXISTS inventory_adjustments;
DROP TABLE IF EXISTS inventory_movements;
DROP TABLE IF EXISTS stock_buckets;
DROP TABLE IF EXISTS replenishment_requests;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS suppliers;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS number_sequences;
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS report_runs;
DROP TABLE IF EXISTS app_settings;
DROP TABLE IF EXISTS daily_metrics;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- Users, sessions and audit
-- ----------------------------------------------------------------------------
CREATE TABLE number_sequences (
  name       VARCHAR(120) NOT NULL PRIMARY KEY,
  value      BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE users (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_code   VARCHAR(30)  NOT NULL UNIQUE,
  name            VARCHAR(120) NOT NULL,
  email           VARCHAR(190) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  request_token   VARCHAR(64)  NULL,
  role            VARCHAR(60)  NOT NULL,
  title           VARCHAR(120),
  permissions     JSON         NOT NULL,
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  last_login_at   DATETIME     NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_request_token (request_token)
) ENGINE=InnoDB;

CREATE TABLE sessions (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL UNIQUE,
  expires_at  DATETIME     NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX ix_sessions_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE audit_log (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id    INT UNSIGNED NULL,
  actor_name  VARCHAR(120) NOT NULL,
  action      VARCHAR(60)  NOT NULL,
  entity      VARCHAR(80)  NOT NULL,
  detail      VARCHAR(500) NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_audit_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NULL,
  title       VARCHAR(160) NOT NULL,
  message     VARCHAR(400) NOT NULL,
  icon        VARCHAR(60)  NOT NULL DEFAULT 'fa-bell',
  is_read     BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX ix_notifications_created (created_at)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Customers, products and stock buckets
-- ----------------------------------------------------------------------------
CREATE TABLE customers (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(30)  NOT NULL UNIQUE,
  name        VARCHAR(150) NOT NULL,
  contact     VARCHAR(120),
  email       VARCHAR(190),
  phone       VARCHAR(30),
  address     VARCHAR(255),
  city        VARCHAR(80)  NOT NULL,
  latitude    DECIMAL(10,7) NOT NULL,
  longitude   DECIMAL(10,7) NOT NULL,
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE suppliers (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code           VARCHAR(30)  NOT NULL UNIQUE,
  name           VARCHAR(120) NOT NULL,
  contact_name   VARCHAR(120) NULL,
  email          VARCHAR(190) NULL,
  phone          VARCHAR(40)  NULL,
  lead_time_days INT          NOT NULL DEFAULT 7,
  active         BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_suppliers_name (name),
  INDEX ix_suppliers_active (active)
) ENGINE=InnoDB;

CREATE TABLE products (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sku            VARCHAR(50)  NOT NULL UNIQUE,
  name           VARCHAR(150) NOT NULL,
  category       VARCHAR(80)  NOT NULL,
  barcode        VARCHAR(60)  NULL,
  reorder_level  INT          NOT NULL DEFAULT 0,
  unit_cost      DECIMAL(12,2) NOT NULL DEFAULT 0,
  status         ENUM('AVAILABLE','BLOCKED') NOT NULL DEFAULT 'AVAILABLE',
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_products_category (category)
) ENGINE=InnoDB;

CREATE TABLE stock_buckets (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id     INT UNSIGNED NOT NULL,
  location_code  VARCHAR(30)  NOT NULL,
  lot            VARCHAR(60)  NOT NULL,
  on_hand        INT          NOT NULL DEFAULT 0,
  allocated      INT          NOT NULL DEFAULT 0,
  damaged        INT          NOT NULL DEFAULT 0,
  expiry_date    DATE         NULL,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bucket_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_bucket (product_id, location_code, lot),
  INDEX ix_bucket_location (location_code),
  INDEX ix_bucket_expiry (expiry_date)
) ENGINE=InnoDB;

CREATE TABLE inventory_movements (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id      INT UNSIGNED NOT NULL,
  movement_type   VARCHAR(40)  NOT NULL,
  qty_change      INT          NOT NULL,
  from_location   VARCHAR(30)  NULL,
  to_location     VARCHAR(30)  NULL,
  lot             VARCHAR(60)  NULL,
  reference_type  VARCHAR(30)  NULL,
  reference_no    VARCHAR(40)  NULL,
  actor_id        INT UNSIGNED NULL,
  note            VARCHAR(400) NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_movement_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_movement_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_movement_created (created_at),
  INDEX ix_movement_product (product_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE replenishment_requests (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id      INT UNSIGNED NOT NULL,
  sku             VARCHAR(50)  NOT NULL,
  requested_qty   INT          NOT NULL,
  status          ENUM('OPEN','ORDERED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED') NOT NULL DEFAULT 'OPEN',
  requested_by    INT UNSIGNED NULL,
  notes           VARCHAR(500) NULL,
  po_no           VARCHAR(40)  NULL UNIQUE,
  supplier_id     INT UNSIGNED NULL,
  supplier        VARCHAR(120) NULL,
  expected_date   DATE         NULL,
  ordered_qty     INT          NULL,
  received_qty    INT          NULL,
  ordered_at      DATETIME     NULL,
  received_at     DATETIME     NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_replenishment_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_replenishment_user FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_replenishment_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
  INDEX ix_replenishment_status (status, created_at),
  INDEX ix_replenishment_product (product_id),
  INDEX ix_replenishment_supplier (supplier_id)
) ENGINE=InnoDB;

CREATE TABLE inventory_adjustments (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  adjustment_no   VARCHAR(40)  NOT NULL UNIQUE,
  product_id      INT UNSIGNED NOT NULL,
  sku             VARCHAR(50)  NOT NULL,
  name            VARCHAR(150) NOT NULL,
  delta           INT          NOT NULL,
  reason          VARCHAR(40)  NOT NULL,
  notes           VARCHAR(300) NULL,
  status          ENUM('PENDING','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  requested_by    INT UNSIGNED NULL,
  reviewed_by     INT UNSIGNED NULL,
  review_note     VARCHAR(300) NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at     DATETIME     NULL,
  CONSTRAINT fk_adjustment_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_adjustment_requester FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_adjustment_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_adjustment_status (status, created_at),
  INDEX ix_adjustment_product (product_id)
) ENGINE=InnoDB;

CREATE TABLE quarantine_actions (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id      INT UNSIGNED NOT NULL,
  bucket_id       BIGINT UNSIGNED NULL,
  sku             VARCHAR(50)  NOT NULL,
  location_code   VARCHAR(30)  NOT NULL,
  lot             VARCHAR(60)  NOT NULL,
  qty             INT          NOT NULL,
  action          ENUM('QUARANTINE','RELEASE','DISPOSE') NOT NULL,
  reason          VARCHAR(120) NOT NULL,
  notes           VARCHAR(300) NULL,
  actor_id        INT UNSIGNED NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_quarantine_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_quarantine_bucket FOREIGN KEY (bucket_id) REFERENCES stock_buckets(id) ON DELETE SET NULL,
  CONSTRAINT fk_quarantine_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_quarantine_created (created_at),
  INDEX ix_quarantine_product (product_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Stocktake / cycle-count approval
-- ----------------------------------------------------------------------------
CREATE TABLE stocktakes (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  count_no        VARCHAR(40)  NOT NULL UNIQUE,
  scope           ENUM('ALL','ZONE','CATEGORY','PRODUCT') NOT NULL DEFAULT 'ALL',
  zone            VARCHAR(30)  NULL,
  category        VARCHAR(80)  NULL,
  status          ENUM('OPEN','SUBMITTED','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'OPEN',
  assigned_to     INT UNSIGNED NULL,
  created_by      INT UNSIGNED NULL,
  reviewed_by     INT UNSIGNED NULL,
  notes           VARCHAR(300) NULL,
  review_note     VARCHAR(300) NULL,
  due_date        DATE         NULL,
  submitted_at    DATETIME     NULL,
  reviewed_at     DATETIME     NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_stocktake_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_stocktake_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_stocktake_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_stocktakes_status (status, created_at),
  INDEX ix_stocktakes_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE stocktake_lines (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  stocktake_id    BIGINT UNSIGNED NOT NULL,
  bucket_id       BIGINT UNSIGNED NULL,
  product_id      INT UNSIGNED NOT NULL,
  sku             VARCHAR(50)  NOT NULL,
  name            VARCHAR(150) NOT NULL,
  location_code   VARCHAR(30)  NOT NULL,
  lot             VARCHAR(60)  NOT NULL,
  expiry_date     DATE         NULL,
  system_qty      INT          NOT NULL DEFAULT 0,
  allocated_qty   INT          NOT NULL DEFAULT 0,
  damaged_qty     INT          NOT NULL DEFAULT 0,
  counted_qty     INT          NULL,
  status          ENUM('PENDING','COUNTED','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  CONSTRAINT fk_stocktake_line_header FOREIGN KEY (stocktake_id) REFERENCES stocktakes(id) ON DELETE CASCADE,
  CONSTRAINT fk_stocktake_line_bucket FOREIGN KEY (bucket_id) REFERENCES stock_buckets(id) ON DELETE SET NULL,
  CONSTRAINT fk_stocktake_line_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_stocktake_bucket (stocktake_id, bucket_id),
  INDEX ix_stocktake_lines_header (stocktake_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Inbound
-- ----------------------------------------------------------------------------
CREATE TABLE receipts (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_no     VARCHAR(40)  NOT NULL UNIQUE,
  customer_name  VARCHAR(150) NOT NULL,
  supplier       VARCHAR(150) NOT NULL,
  status         ENUM('ARRIVED','RECEIVING','PUTAWAY','COMPLETED','CANCELLED') NOT NULL DEFAULT 'ARRIVED',
  expected_date  DATE         NOT NULL,
  arrived_at     DATETIME     NULL,
  completed_at   DATETIME     NULL,
  dock           VARCHAR(20)  NOT NULL,
  created_by     INT UNSIGNED NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_receipt_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_receipts_status (status),
  INDEX ix_receipts_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE receipt_lines (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_id    BIGINT UNSIGNED NOT NULL,
  line_no       INT          NOT NULL,
  product_id    INT UNSIGNED NOT NULL,
  sku           VARCHAR(50)  NOT NULL,
  name          VARCHAR(150) NOT NULL,
  expected_qty  INT          NOT NULL,
  received_qty  INT          NOT NULL DEFAULT 0,
  damaged_qty   INT          NOT NULL DEFAULT 0,
  qc            ENUM('PENDING','PASSED','FAILED') NOT NULL DEFAULT 'PENDING',
  putaway_qty   INT          NOT NULL DEFAULT 0,
  location_code VARCHAR(30)  NOT NULL,
  lot           VARCHAR(60)  NOT NULL,
  CONSTRAINT fk_receipt_line_receipt FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
  CONSTRAINT fk_receipt_line_product FOREIGN KEY (product_id) REFERENCES products(id),
  UNIQUE KEY uq_receipt_line (receipt_id, line_no)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Outbound
-- ----------------------------------------------------------------------------
CREATE TABLE pick_waves (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  wave_no        VARCHAR(40)  NOT NULL UNIQUE,
  status         ENUM('OPEN','PICKING','READY_TO_PACK','PACKED','CANCELLED') NOT NULL DEFAULT 'OPEN',
  carrier        VARCHAR(80)  NULL,
  notes          VARCHAR(300) NULL,
  package_count  INT          NULL,
  packing_note   VARCHAR(300) NULL,
  created_by     INT UNSIGNED NULL,
  packed_by      INT UNSIGNED NULL,
  started_at     DATETIME     NULL,
  packed_at      DATETIME     NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_wave_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_wave_packer FOREIGN KEY (packed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_waves_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE outbound_orders (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no         VARCHAR(40)  NOT NULL UNIQUE,
  customer_name    VARCHAR(150) NOT NULL,
  destination      VARCHAR(255) NOT NULL,
  destination_city VARCHAR(80)  NOT NULL,
  dest_latitude    DECIMAL(10,7) NOT NULL,
  dest_longitude   DECIMAL(10,7) NOT NULL,
  status           ENUM('DRAFT','ALLOCATED','PICKING','PACKED','READY_TO_DISPATCH','DISPATCHED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  priority         ENUM('LOW','NORMAL','HIGH','URGENT') NOT NULL DEFAULT 'NORMAL',
  ship_date        DATE         NOT NULL,
  progress         INT          NOT NULL DEFAULT 0,
  carrier          VARCHAR(80)  NULL,
  tracking_no      VARCHAR(80)  NULL,
  wave_id          BIGINT UNSIGNED NULL,
  package_count    INT          NULL,
  packed_at        DATETIME     NULL,
  packing_note     VARCHAR(300) NULL,
  created_by       INT UNSIGNED NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_order_wave FOREIGN KEY (wave_id) REFERENCES pick_waves(id) ON DELETE SET NULL,
  INDEX ix_orders_status (status),
  INDEX ix_orders_ship_date (ship_date),
  INDEX ix_orders_wave (wave_id)
) ENGINE=InnoDB;

CREATE TABLE outbound_order_lines (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id    BIGINT UNSIGNED NOT NULL,
  line_no     INT          NOT NULL,
  product_id  INT UNSIGNED NOT NULL,
  sku         VARCHAR(50)  NOT NULL,
  name        VARCHAR(150) NOT NULL,
  ordered_qty INT          NOT NULL,
  allocated_qty INT        NOT NULL DEFAULT 0,
  picked_qty  INT          NOT NULL DEFAULT 0,
  CONSTRAINT fk_order_line_order FOREIGN KEY (order_id) REFERENCES outbound_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_line_product FOREIGN KEY (product_id) REFERENCES products(id),
  UNIQUE KEY uq_order_line (order_id, line_no)
) ENGINE=InnoDB;

CREATE TABLE order_allocations (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_line_id  BIGINT UNSIGNED NOT NULL,
  bucket_id      BIGINT UNSIGNED NOT NULL,
  qty            INT          NOT NULL,
  picked_qty     INT          NOT NULL DEFAULT 0,
  CONSTRAINT fk_alloc_line FOREIGN KEY (order_line_id) REFERENCES outbound_order_lines(id) ON DELETE CASCADE,
  CONSTRAINT fk_alloc_bucket FOREIGN KEY (bucket_id) REFERENCES stock_buckets(id),
  INDEX ix_alloc_line (order_line_id)
) ENGINE=InnoDB;

CREATE TABLE pick_tasks (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  task_no     VARCHAR(40)  NOT NULL UNIQUE,
  order_id    BIGINT UNSIGNED NOT NULL,
  order_no    VARCHAR(40)  NOT NULL,
  bucket_id   BIGINT UNSIGNED NULL,
  location_code VARCHAR(30) NOT NULL,
  sku         VARCHAR(50)  NOT NULL,
  name        VARCHAR(150) NOT NULL,
  lot         VARCHAR(60)  NOT NULL,
  qty         INT          NOT NULL,
  status      ENUM('PENDING','PICKED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  assignee    VARCHAR(120) NULL,
  wave_id     BIGINT UNSIGNED NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pick_order FOREIGN KEY (order_id) REFERENCES outbound_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_pick_bucket FOREIGN KEY (bucket_id) REFERENCES stock_buckets(id),
  CONSTRAINT fk_pick_wave FOREIGN KEY (wave_id) REFERENCES pick_waves(id) ON DELETE SET NULL,
  INDEX ix_pick_order (order_id),
  INDEX ix_pick_wave (wave_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Shipments and live tracking
-- ----------------------------------------------------------------------------
CREATE TABLE shipments (
  id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shipment_no       VARCHAR(40)  NOT NULL UNIQUE,
  order_id          BIGINT UNSIGNED NULL,
  order_no          VARCHAR(40)  NULL,
  carrier           VARCHAR(80)  NOT NULL,
  tracking_no       VARCHAR(80)  NOT NULL UNIQUE,
  status            ENUM('CREATED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','EXCEPTION','RETURNED') NOT NULL DEFAULT 'CREATED',
  origin_name       VARCHAR(150) NOT NULL,
  origin_latitude   DECIMAL(10,7) NOT NULL,
  origin_longitude  DECIMAL(10,7) NOT NULL,
  destination_name  VARCHAR(150) NOT NULL,
  destination_address VARCHAR(255) NOT NULL,
  destination_city  VARCHAR(80)  NOT NULL,
  dest_latitude     DECIMAL(10,7) NOT NULL,
  dest_longitude    DECIMAL(10,7) NOT NULL,
  route_json        JSON         NOT NULL,
  progress          DECIMAL(6,4) NOT NULL DEFAULT 0,
  distance_km       DECIMAL(10,2) NOT NULL DEFAULT 0,
  speed_kmh         DECIMAL(6,1) NOT NULL DEFAULT 0,
  heading           DECIMAL(6,1) NOT NULL DEFAULT 0,
  current_latitude  DECIMAL(10,7) NOT NULL,
  current_longitude DECIMAL(10,7) NOT NULL,
  tracking_mode     ENUM('SIMULATION','DEVICE','CARRIER','OFF') NOT NULL DEFAULT 'SIMULATION',
  eta               DATETIME     NULL,
  delivered_at      DATETIME     NULL,
  pod_url           VARCHAR(255) NULL,
  last_ping_at      DATETIME(3)  NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_shipment_order FOREIGN KEY (order_id) REFERENCES outbound_orders(id) ON DELETE SET NULL,
  INDEX ix_shipments_status (status),
  INDEX ix_shipments_tracking (tracking_no)
) ENGINE=InnoDB;

CREATE TABLE shipment_events (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shipment_id   BIGINT UNSIGNED NOT NULL,
  event_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status        VARCHAR(40)  NOT NULL,
  title         VARCHAR(160) NOT NULL,
  description   VARCHAR(500) NOT NULL,
  location_name VARCHAR(160) NOT NULL,
  source        ENUM('SYSTEM','CARRIER_API','MANUAL','DEVICE') NOT NULL DEFAULT 'SYSTEM',
  done          BOOLEAN      NOT NULL DEFAULT TRUE,
  CONSTRAINT fk_event_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
  INDEX ix_events_shipment (shipment_id, event_time)
) ENGINE=InnoDB;

CREATE TABLE shipment_positions (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shipment_id BIGINT UNSIGNED NOT NULL,
  latitude    DECIMAL(10,7) NOT NULL,
  longitude   DECIMAL(10,7) NOT NULL,
  speed_kmh   DECIMAL(6,1) NOT NULL DEFAULT 0,
  heading     DECIMAL(6,1) NOT NULL DEFAULT 0,
  source      ENUM('SIMULATOR','DEVICE','CARRIER') NOT NULL DEFAULT 'SIMULATOR',
  recorded_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_position_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
  INDEX ix_positions_shipment (shipment_id, recorded_at)
) ENGINE=InnoDB;

CREATE TABLE shipment_exceptions (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shipment_id BIGINT UNSIGNED NOT NULL,
  type        VARCHAR(40)  NOT NULL,
  status      ENUM('OPEN','INVESTIGATING','RESOLVED') NOT NULL DEFAULT 'OPEN',
  description VARCHAR(500) NOT NULL,
  owner       VARCHAR(120) NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME     NULL,
  CONSTRAINT fk_exception_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Reports, settings and dashboard metrics
-- ----------------------------------------------------------------------------
CREATE TABLE report_runs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_type VARCHAR(50)  NOT NULL,
  period      VARCHAR(60)  NOT NULL,
  format      ENUM('CSV','PDF','XLSX') NOT NULL DEFAULT 'CSV',
  status      ENUM('RUNNING','COMPLETED','FAILED') NOT NULL DEFAULT 'RUNNING',
  file_name   VARCHAR(160) NULL,
  file_size   INT          NOT NULL DEFAULT 0,
  row_count   INT          NOT NULL DEFAULT 0,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME    NULL,
  CONSTRAINT fk_report_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX ix_reports_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE app_settings (
  setting_key   VARCHAR(80)  NOT NULL PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE daily_metrics (
  metric_date   DATE         NOT NULL PRIMARY KEY,
  inbound_units INT          NOT NULL DEFAULT 0,
  outbound_units INT         NOT NULL DEFAULT 0
) ENGINE=InnoDB;
