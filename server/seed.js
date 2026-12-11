"use strict";

/* Waypoint WMS — MySQL schema loader and production-style seed data.
 * Run: npm run db:setup  (drops and recreates the transitflow schema)
 */

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const config = require("./config");
const { hashPassword } = require("./security");
const { buildRoute, routeWithDistances, interpolate, ORIGIN } = require("./geo");

const PASSWORD = process.env.SEED_PASSWORD;
if (!PASSWORD) {
  throw new Error("SEED_PASSWORD is required. Add it to .env before running the seed.");
}

function pad(value) { return String(value).padStart(2, "0"); }
function sqlDate(date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function sqlDateTime(date) { return `${sqlDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`; }
function daysAgo(days, hours, minutes) {
  const date = new Date();
  date.setDate(date.getDate() - (days || 0));
  date.setHours(...[hours == null ? 12 : hours, minutes == null ? 0 : minutes, 0, 0]);
  return date;
}
function minutesAgo(minutes) { return new Date(Date.now() - minutes * 60000); }
function daysFromNow(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

async function main() {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    multipleStatements: true,
    dateStrings: true,
    decimalNumbers: true,
    allowPublicKeyRetrieval: true
  });

  try {
    console.log("Applying MySQL schema…");
    const schema = fs.readFileSync(path.join(config.projectRoot, "database", "mysql", "schema.sql"), "utf8");
    await connection.query(schema);
    await connection.beginTransaction();

    console.log("Seeding users, customers and master data…");
    const users = [
      ["EMP-001", "Li Wei", "manager@transitflow.local", "Warehouse Manager", "Operations lead", ["*"]],
      ["EMP-002", "Wang Fang", "inbound@transitflow.local", "Inbound Clerk", "Receiving dock", ["inbound", "goods", "inventory"]],
      ["EMP-003", "Zhang Min", "inventory@transitflow.local", "Inventory Officer", "Stock control", ["inventory", "goods"]],
      ["EMP-004", "Chen Jie", "outbound@transitflow.local", "Outbound Clerk", "Dispatch desk", ["outbound", "shipment", "inventory"]],
      ["EMP-005", "Liu Yang", "auditor@transitflow.local", "Auditor", "Read-only access", ["reports", "audit"]],
      ["EMP-006", "System Administrator", "admin@transitflow.local", "Administrator", "System owner", ["*"]]
    ];
    const userIds = {};
    for (const [code, name, email, role, title, permissions] of users) {
      const [result] = await connection.query(
        `INSERT INTO users (employee_code, name, email, password_hash, role, title, permissions)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [code, name, email, hashPassword(PASSWORD), role, title, JSON.stringify(permissions)]
      );
      userIds[role] = result.insertId;
    }
    const managerId = userIds["Warehouse Manager"];
    const inboundId = userIds["Inbound Clerk"];
    const outboundId = userIds["Outbound Clerk"];

    const customers = [
      ["CUS-001", "Shanghai E-Commerce Co.", "Jing Wu", "ops@sh-ecommerce.local", "+86 21 5555 0101", "No. 100 Century Avenue, Pudong, Shanghai", "Shanghai", 31.2304, 121.4737],
      ["CUS-002", "Beijing Retail Group", "Hui Zhang", "logistics@bj-retail.local", "+86 10 5555 0202", "No. 66 Chang'an Avenue, Dongcheng, Beijing", "Beijing", 39.9042, 116.4074],
      ["CUS-003", "Shenzhen Electronics Ltd.", "Ming Li", "supply@sz-electronics.local", "+86 755 5555 0303", "No. 8 Keji Road, Nanshan, Shenzhen", "Shenzhen", 22.5431, 114.0579],
      ["CUS-004", "Hangzhou Fashion House", "Yan Chen", "ops@hz-fashion.local", "+86 571 5555 0404", "No. 18 West Lake Road, Hangzhou", "Hangzhou", 30.2741, 120.1551],
      ["CUS-005", "Nanjing Fresh Foods", "Jun Wang", "coldchain@nj-fresh.local", "+86 25 5555 0505", "No. 30 Zhonghua Road, Nanjing", "Nanjing", 32.0603, 118.7969]
    ];
    const customerMap = {};
    for (const customer of customers) {
      await connection.query(
        `INSERT INTO customers (code, name, contact, email, phone, address, city, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        customer
      );
      customerMap[customer[1]] = {
        name: customer[1], address: customer[5], city: customer[6], lat: customer[7], lng: customer[8]
      };
    }

    const suppliers = [
      ["SUP-001", "Shanghai Supply Co.", "Chen Wei", "orders@shanghaisupply.example", "+86-21-5550-1100", 7],
      ["SUP-002", "Shenzhen Electronics Ltd.", "Lin Tao", "sales@szelectronics.example", "+86-755-5550-2200", 5],
      ["SUP-003", "Hangzhou Packaging Co.", "Zhao Min", "hello@hzpackaging.example", "+86-571-5550-3300", 10]
    ];
    for (const supplier of suppliers) {
      await connection.query(
        `INSERT INTO suppliers (code, name, contact_name, email, phone, lead_time_days)
         VALUES (?, ?, ?, ?, ?, ?)`,
        supplier
      );
    }

    const products = [
      ["SKU-EL-1001", "Wireless Router", "Electronics", "8901001000011", 20, 45.00],
      ["SKU-EL-1002", "USB-C Hub", "Electronics", "8901001000028", 30, 18.00],
      ["SKU-AP-2001", "Cotton T-Shirt", "Apparel", "8901001000035", 50, 8.00],
      ["SKU-DOC-3001", "Printed Manuals", "Documents", "8901001000042", 10, 5.00],
      ["SKU-GEN-4001", "Packaging Tape", "General", "8901001000059", 100, 2.00],
      ["SKU-EL-1003", "Bluetooth Scanner", "Electronics", "8901001000066", 15, 62.00],
      ["SKU-AP-2002", "Hooded Jacket", "Apparel", "8901001000073", 30, 22.00],
      ["SKU-DOC-3002", "Shipping Labels", "Documents", "8901001000080", 25, 3.00],
      ["SKU-EL-1004", "Rugged Tablet", "Electronics", "8901001000097", 12, 120.00],
      ["SKU-AP-2003", "Running Shoes", "Apparel", "8901001000103", 30, 35.00],
      ["SKU-GEN-4002", "Pallet Wrap", "General", "8901001000110", 40, 4.00],
      ["SKU-FO-5001", "Coffee Beans 1kg", "Food", "8901001000127", 20, 12.00],
      ["SKU-FO-5002", "Green Tea Case", "Food", "8901001000134", 15, 18.00]
    ];
    const productIds = {};
    const productName = {};
    for (const [sku, name, category, barcode, reorder, cost] of products) {
      const [result] = await connection.query(
        "INSERT INTO products (sku, name, category, barcode, reorder_level, unit_cost) VALUES (?, ?, ?, ?, ?, ?)",
        [sku, name, category, barcode, reorder, cost]
      );
      productIds[sku] = result.insertId;
      productName[sku] = name;
    }

    const bucketMap = {};
    async function bucket(sku, location, lot, onHand, allocated, damaged, expiry) {
      const [result] = await connection.query(
        `INSERT INTO stock_buckets (product_id, location_code, lot, on_hand, allocated, damaged, expiry_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [productIds[sku], location, lot, onHand, allocated || 0, damaged || 0, expiry || null]
      );
      bucketMap[`${sku}|${location}|${lot}`] = result.insertId;
      bucketMap[`${sku}|${location}`] = result.insertId;
    }

    await bucket("SKU-EL-1001", "STO-A-01-01", "LOT-EL-2601", 90, 30, 0, "2027-11-05");
    await bucket("SKU-EL-1001", "STO-A-02-01", "LOT-EL-2604", 30, 15, 0, "2028-01-15");
    await bucket("SKU-EL-1002", "STO-A-01-02", "LOT-EL-2602", 76, 10, 0, "2027-11-05");
    await bucket("SKU-AP-2001", "STO-B-01-01", "LOT-AP-2601", 35, 20, 0, "2029-11-05");
    await bucket("SKU-DOC-3001", "STO-A-02-01", "LOT-DOC-2601", 240, 0, 0, null);
    await bucket("SKU-GEN-4001", "STO-B-01-02", "LOT-GEN-2601", 420, 0, 0, null);
    await bucket("SKU-EL-1003", "STO-A-02-02", "LOT-EL-2603", 16, 0, 0, "2028-05-01");
    await bucket("SKU-EL-1003", "QUA-01", "LOT-EL-2603", 2, 0, 2, "2028-05-01");
    await bucket("SKU-AP-2002", "STO-B-01-01", "LOT-AP-2602", 64, 10, 0, "2029-01-01");
    await bucket("SKU-DOC-3002", "STO-B-01-02", "LOT-DOC-2602", 9, 0, 0, null);
    await bucket("SKU-EL-1004", "STO-A-01-03", "LOT-EL-2605", 42, 5, 0, "2028-09-01");
    await bucket("SKU-AP-2003", "STO-B-02-01", "LOT-AP-2605", 90, 0, 0, "2029-06-01");
    await bucket("SKU-GEN-4002", "STO-C-01-01", "LOT-GEN-2602", 150, 0, 0, null);
    await bucket("SKU-FO-5001", "STO-C-02-01", "LOT-FO-2601", 60, 0, 0, "2027-03-01");
    await bucket("SKU-FO-5002", "STO-C-02-02", "LOT-FO-2602", 28, 0, 0, sqlDate(daysFromNow(17)));

    console.log("Seeding receipts…");
    const receipts = [
      {
        no: "RCV-2026-0041", customer: "Shanghai E-Commerce Co.", status: "ARRIVED", expected: sqlDate(new Date()),
        arrived: sqlDateTime(minutesAgo(18)), dock: "D-03", created: sqlDateTime(minutesAgo(20)),
        lines: [
          ["SKU-EL-1001", 40, 0, 0, "PENDING", "STO-A-01-01", "LOT-EL-2601"],
          ["SKU-EL-1002", 20, 0, 0, "PENDING", "STO-A-01-02", "LOT-EL-2602"]
        ]
      },
      {
        no: "RCV-2026-0042", customer: "Beijing Retail Group", status: "RECEIVING", expected: sqlDate(new Date()),
        arrived: sqlDateTime(minutesAgo(55)), dock: "D-01", created: sqlDateTime(minutesAgo(60)),
        lines: [
          ["SKU-AP-2001", 60, 44, 2, "PENDING", "STO-B-01-01", "LOT-AP-2603"],
          ["SKU-AP-2002", 40, 40, 0, "PENDING", "STO-B-02-01", "LOT-AP-2604"]
        ]
      },
      {
        no: "RCV-2026-0043", customer: "Shenzhen Electronics Ltd.", status: "PUTAWAY", expected: sqlDate(daysAgo(1)),
        arrived: sqlDateTime(daysAgo(1, 16, 40)), dock: "D-02", created: sqlDateTime(daysAgo(1, 16, 30)),
        lines: [
          ["SKU-EL-1003", 24, 24, 0, "PASSED", "STO-A-02-02", "LOT-EL-2603"]
        ]
      },
      {
        no: "RCV-2026-0040", customer: "Shanghai E-Commerce Co.", status: "COMPLETED", expected: sqlDate(daysAgo(2)),
        arrived: sqlDateTime(daysAgo(2, 11, 20)), dock: "D-03", created: sqlDateTime(daysAgo(2, 11, 10)),
        lines: [
          ["SKU-EL-1001", 120, 120, 0, "PASSED", "STO-A-01-01", "LOT-EL-2601"],
          ["SKU-EL-1002", 80, 78, 2, "PASSED", "STO-A-01-02", "LOT-EL-2602"]
        ]
      }
    ];
    for (const receipt of receipts) {
      const [header] = await connection.query(
        `INSERT INTO receipts (receipt_no, customer_name, supplier, status, expected_date, arrived_at, completed_at, dock, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          receipt.no, receipt.customer, receipt.customer, receipt.status, receipt.expected,
          receipt.arrived, receipt.status === "COMPLETED" ? receipt.arrived : null,
          receipt.dock, inboundId, receipt.created
        ]
      );
      let lineNo = 1;
      for (const [sku, expected, received, damaged, qc, location, lot] of receipt.lines) {
        await connection.query(
          `INSERT INTO receipt_lines
            (receipt_id, line_no, product_id, sku, name, expected_qty, received_qty, damaged_qty, qc, putaway_qty, location_code, lot)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            header.insertId, lineNo, productIds[sku], sku, productName[sku], expected, received, damaged,
            qc, qc === "PASSED" ? Math.max(0, received - damaged) : 0, location, lot
          ]
        );
        lineNo += 1;
      }
    }

    console.log("Seeding outbound orders, allocations and pick tasks…");
    const orderIds = {};
    const today = new Date();
    const orders = [
      {
        no: "SO-2026-0052", customer: "Shenzhen Electronics Ltd.", status: "ALLOCATED", priority: "HIGH",
        shipDate: sqlDate(daysFromNow(1)), progress: 15, carrier: null, tracking: null, created: sqlDateTime(minutesAgo(95)),
        lines: [
          { sku: "SKU-EL-1001", ordered: 30, allocated: 30, picked: 0 },
          { sku: "SKU-EL-1002", ordered: 10, allocated: 10, picked: 0 }
        ]
      },
      {
        no: "SO-2026-0053", customer: "Beijing Retail Group", status: "PICKING", priority: "HIGH",
        shipDate: sqlDate(today), progress: 60, carrier: null, tracking: null, created: sqlDateTime(minutesAgo(180)),
        lines: [
          { sku: "SKU-AP-2001", ordered: 20, allocated: 20, picked: 12 },
          { sku: "SKU-AP-2002", ordered: 10, allocated: 10, picked: 6 }
        ]
      },
      {
        no: "SO-2026-0054", customer: "Shanghai E-Commerce Co.", status: "DRAFT", priority: "NORMAL",
        shipDate: sqlDate(daysFromNow(2)), progress: 0, carrier: null, tracking: null, created: sqlDateTime(minutesAgo(35)),
        lines: [{ sku: "SKU-DOC-3001", ordered: 25, allocated: 0, picked: 0 }]
      },
      {
        no: "SO-2026-0051", customer: "Shenzhen Electronics Ltd.", status: "READY_TO_DISPATCH", priority: "NORMAL",
        shipDate: sqlDate(today), progress: 92, carrier: "SF Express", tracking: null, created: sqlDateTime(daysAgo(1, 9, 30)),
        lines: [{ sku: "SKU-EL-1001", ordered: 15, allocated: 15, picked: 15 }]
      },
      {
        no: "SO-2026-0050", customer: "Beijing Retail Group", status: "DISPATCHED", priority: "NORMAL",
        shipDate: sqlDate(daysAgo(1)), progress: 100, carrier: "DHL Express", tracking: "DHL9988776655", created: sqlDateTime(daysAgo(3, 8, 45)),
        lines: [{ sku: "SKU-AP-2002", ordered: 20, allocated: 20, picked: 20 }]
      },
      {
        no: "SO-2026-0049", customer: "Hangzhou Fashion House", status: "DISPATCHED", priority: "NORMAL",
        shipDate: sqlDate(today), progress: 100, carrier: "SF Express", tracking: "SF5566778899", created: sqlDateTime(daysAgo(1, 7, 20)),
        lines: [{ sku: "SKU-AP-2003", ordered: 10, allocated: 10, picked: 10 }]
      },
      {
        no: "SO-2026-0048", customer: "Shenzhen Electronics Ltd.", status: "DISPATCHED", priority: "HIGH",
        shipDate: sqlDate(daysAgo(1)), progress: 100, carrier: "DHL Express", tracking: "DHL5566778899", created: sqlDateTime(daysAgo(2, 10, 15)),
        lines: [{ sku: "SKU-EL-1003", ordered: 6, allocated: 6, picked: 6 }]
      },
      {
        no: "SO-2026-0047", customer: "Nanjing Fresh Foods", status: "DISPATCHED", priority: "NORMAL",
        shipDate: sqlDate(today), progress: 100, carrier: "JD Logistics", tracking: "JD7788990011", created: sqlDateTime(daysAgo(0, 6, 10)),
        lines: [{ sku: "SKU-FO-5001", ordered: 8, allocated: 8, picked: 8 }]
      }
    ];

    for (const order of orders) {
      const customer = customerMap[order.customer];
      const [header] = await connection.query(
        `INSERT INTO outbound_orders
          (order_no, customer_name, destination, destination_city, dest_latitude, dest_longitude,
           status, priority, ship_date, progress, carrier, tracking_no, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          order.no, order.customer, customer.address, customer.city, customer.lat, customer.lng,
          order.status, order.priority, order.shipDate, order.progress, order.carrier, order.tracking,
          outboundId, order.created
        ]
      );
      orderIds[order.no] = header.insertId;
      let lineNo = 1;
      for (const line of order.lines) {
        const [lineResult] = await connection.query(
          `INSERT INTO outbound_order_lines (order_id, line_no, product_id, sku, name, ordered_qty, allocated_qty, picked_qty)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [header.insertId, lineNo, productIds[line.sku], line.sku, productName[line.sku], line.ordered, line.allocated, line.picked]
        );
        line.dbId = lineResult.insertId;
        lineNo += 1;
      }
    }

    async function allocate(orderNo, sku, bucketKey, qty, picked, taskNo, status, assignee) {
      const order = orders.find((item) => item.no === orderNo);
      const line = order.lines.find((item) => item.sku === sku);
      await connection.query(
        "INSERT INTO order_allocations (order_line_id, bucket_id, qty, picked_qty) VALUES (?, ?, ?, ?)",
        [line.dbId, bucketMap[bucketKey], qty, picked || 0]
      );
      if (taskNo) {
        await connection.query(
          `INSERT INTO pick_tasks (task_no, order_id, order_no, bucket_id, location_code, sku, name, lot, qty, status, assignee)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            taskNo, orderIds[orderNo], orderNo, bucketMap[bucketKey],
            bucketKey.split("|")[1], sku, productName[sku], bucketKey.split("|")[2] || "LOT", qty, status || "PENDING", assignee || "Pick queue"
          ]
        );
      }
    }

    await allocate("SO-2026-0052", "SKU-EL-1001", "SKU-EL-1001|STO-A-01-01|LOT-EL-2601", 30, 0, "PK-2026-0031", "PENDING");
    await allocate("SO-2026-0052", "SKU-EL-1002", "SKU-EL-1002|STO-A-01-02|LOT-EL-2602", 10, 0, "PK-2026-0032", "PENDING");
    await allocate("SO-2026-0053", "SKU-AP-2001", "SKU-AP-2001|STO-B-01-01|LOT-AP-2601", 12, 12, "PK-2026-0027", "PICKED");
    await allocate("SO-2026-0053", "SKU-AP-2001", "SKU-AP-2001|STO-B-01-01|LOT-AP-2601", 8, 0, "PK-2026-0028", "PENDING");
    await allocate("SO-2026-0053", "SKU-AP-2002", "SKU-AP-2002|STO-B-01-01|LOT-AP-2602", 6, 6, "PK-2026-0029", "PICKED");
    await allocate("SO-2026-0053", "SKU-AP-2002", "SKU-AP-2002|STO-B-01-01|LOT-AP-2602", 4, 0, "PK-2026-0030", "PENDING");
    await allocate("SO-2026-0051", "SKU-EL-1001", "SKU-EL-1001|STO-A-02-01|LOT-EL-2604", 15, 15, "PK-2026-0033", "PICKED");

    console.log("Seeding shipments and live telemetry…");
    const shipmentIds = {};
    async function seedShipment(options) {
      const route = buildRoute(options.city, options.lat, options.lng);
      const stats = routeWithDistances(route);
      const position = interpolate(route, options.progress);
      const remaining = stats.total * (1 - options.progress);
      const eta = options.eta
        ? options.eta
        : new Date(Date.now() + (remaining / (68 * config.tracking.timeScale)) * 3600000);
      const [result] = await connection.query(
        `INSERT INTO shipments
          (shipment_no, order_id, order_no, carrier, tracking_no, status,
           origin_name, origin_latitude, origin_longitude,
           destination_name, destination_address, destination_city, dest_latitude, dest_longitude,
           route_json, progress, distance_km, speed_kmh, heading, current_latitude, current_longitude,
           tracking_mode, eta, delivered_at, last_ping_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          options.no, orderIds[options.orderNo] || null, options.orderNo, options.carrier, options.tracking,
          options.status, ORIGIN.name, ORIGIN.lat, ORIGIN.lng,
          options.customer, options.address, options.city, options.lat, options.lng,
          JSON.stringify(route), options.progress, stats.total, options.speed || 68, position.heading,
          position.lat, position.lng, options.mode || "OFF", sqlDateTime(eta),
          options.delivered ? sqlDateTime(options.delivered) : null,
          sqlDateTime(options.lastPing || minutesAgo(8)), sqlDateTime(options.created || daysAgo(2))
        ]
      );
      shipmentIds[options.no] = result.insertId;

      for (const event of options.events) {
        await connection.query(
          `INSERT INTO shipment_events (shipment_id, event_time, status, title, description, location_name, source, done)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
          [result.insertId, sqlDateTime(event.time), event.status, event.title, event.description, event.location, event.source || "CARRIER_API"]
        );
      }
      if (options.podUrl) {
        await connection.query("UPDATE shipments SET pod_url = ? WHERE id = ?", [options.podUrl, result.insertId]);
      }

      const historyPoints = Math.max(2, Math.round(options.progress * 24));
      for (let index = 0; index <= historyPoints; index += 1) {
        const ratio = (options.progress * index) / historyPoints;
        const point = interpolate(route, ratio);
        await connection.query(
          `INSERT INTO shipment_positions (shipment_id, latitude, longitude, speed_kmh, heading, source, recorded_at)
           VALUES (?, ?, ?, ?, ?, 'SIMULATOR', ?)`,
          [
            result.insertId, point.lat, point.lng, options.speed || 68, point.heading,
            sqlDateTime(new Date((options.lastPing || minutesAgo(8)).getTime() - (historyPoints - index) * 60000))
          ]
        );
      }
      return result.insertId;
    }

    await seedShipment({
      no: "SHP-2026-0001", orderNo: "SO-2026-0050", customer: "Beijing Retail Group",
      address: customerMap["Beijing Retail Group"].address, city: "Beijing",
      lat: 39.9042, lng: 116.4074, carrier: "DHL Express", tracking: "DHL9988776655",
      status: "DELIVERED", progress: 1, mode: "OFF", speed: 0,
      created: daysAgo(3, 10, 12), lastPing: daysAgo(1, 14, 20), delivered: daysAgo(1, 14, 20),
      eta: daysAgo(1, 14, 0), podUrl: null,
      events: [
        { time: daysAgo(3, 10, 12), status: "CREATED", title: "Label created", description: "Shipment label created at Shanghai Transit Hub", location: "Shanghai", source: "SYSTEM" },
        { time: daysAgo(2, 16, 40), status: "PICKED_UP", title: "Picked up", description: "Package collected by DHL Express", location: "Shanghai", source: "CARRIER_API" },
        { time: daysAgo(2, 20, 5), status: "IN_TRANSIT", title: "In transit", description: "Arrived at Suzhou sort centre", location: "Suzhou", source: "CARRIER_API" },
        { time: daysAgo(1, 8, 10), status: "OUT_FOR_DELIVERY", title: "Out for delivery", description: "Courier is out for delivery", location: "Beijing Chaoyang", source: "CARRIER_API" },
        { time: daysAgo(1, 14, 20), status: "DELIVERED", title: "Delivered", description: "Delivered to recipient — POD captured", location: "Beijing", source: "CARRIER_API" }
      ]
    });

    await seedShipment({
      no: "SHP-2026-0002", orderNo: "SO-2026-0048", customer: "Shenzhen Electronics Ltd.",
      address: customerMap["Shenzhen Electronics Ltd."].address, city: "Shenzhen",
      lat: 22.5431, lng: 114.0579, carrier: "DHL Express", tracking: "DHL5566778899",
      status: "EXCEPTION", progress: 0.48, mode: "OFF", speed: 0,
      created: daysAgo(2, 9, 20), lastPing: daysAgo(1, 8, 10), eta: daysFromNow(1),
      events: [
        { time: daysAgo(2, 9, 20), status: "CREATED", title: "Label created", description: "Shipment label created at Shanghai Transit Hub", location: "Shanghai", source: "SYSTEM" },
        { time: daysAgo(2, 15, 10), status: "PICKED_UP", title: "Picked up", description: "Package collected by DHL Express", location: "Shanghai", source: "CARRIER_API" },
        { time: daysAgo(1, 7, 45), status: "IN_TRANSIT", title: "In transit", description: "Arrived at Wenzhou hub", location: "Wenzhou", source: "CARRIER_API" },
        { time: daysAgo(1, 8, 10), status: "EXCEPTION", title: "Delay exception", description: "Customs documentation missing for Shenzhen delivery", location: "Shenzhen", source: "CARRIER_API" }
      ]
    });

    await seedShipment({
      no: "SHP-2026-0003", orderNo: "SO-2026-0049", customer: "Hangzhou Fashion House",
      address: customerMap["Hangzhou Fashion House"].address, city: "Hangzhou",
      lat: 30.2741, lng: 120.1551, carrier: "SF Express", tracking: "SF5566778899",
      status: "IN_TRANSIT", progress: 0.42, mode: "SIMULATION", speed: 72,
      created: minutesAgo(320), lastPing: minutesAgo(1),
      events: [
        { time: minutesAgo(320), status: "CREATED", title: "Shipment created", description: "Shipment created from SO-2026-0049", location: "Shanghai", source: "SYSTEM" },
        { time: minutesAgo(280), status: "PICKED_UP", title: "Picked up", description: "Collected by SF Express courier", location: "Shanghai", source: "CARRIER_API" },
        { time: minutesAgo(170), status: "IN_TRANSIT", title: "In transit", description: "Departed Shanghai hub towards Jiaxing", location: "Shanghai", source: "CARRIER_API" }
      ]
    });

    await seedShipment({
      no: "SHP-2026-0004", orderNo: "SO-2026-0047", customer: "Nanjing Fresh Foods",
      address: customerMap["Nanjing Fresh Foods"].address, city: "Nanjing",
      lat: 32.0603, lng: 118.7969, carrier: "JD Logistics", tracking: "JD7788990011",
      status: "IN_TRANSIT", progress: 0.38, mode: "SIMULATION", speed: 64,
      created: minutesAgo(360), lastPing: minutesAgo(2),
      events: [
        { time: minutesAgo(360), status: "CREATED", title: "Shipment created", description: "Shipment created from SO-2026-0047", location: "Shanghai", source: "SYSTEM" },
        { time: minutesAgo(320), status: "PICKED_UP", title: "Picked up", description: "Collected by JD Logistics courier", location: "Shanghai", source: "CARRIER_API" },
        { time: minutesAgo(180), status: "IN_TRANSIT", title: "In transit", description: "Arrived at Suzhou sort centre", location: "Suzhou", source: "CARRIER_API" }
      ]
    });

    console.log("Seeding exceptions, notifications, reports and metrics…");
    const exceptions = [
      ["SHP-2026-0002", "CUSTOMS", "INVESTIGATING", "Customs documentation missing for Shenzhen delivery.", "Chen Jie", daysAgo(1, 8, 10), null],
      ["SHP-2026-0001", "DELAY", "RESOLVED", "Weather delay at Suzhou sort centre resolved.", "Li Wei", daysAgo(3, 18, 0), daysAgo(2, 9, 0)],
      ["SHP-2026-0004", "ADDRESS_ISSUE", "OPEN", "Recipient phone number needs confirmation before handover.", "Chen Jie", minutesAgo(55), null]
    ];
    for (const [shipmentNo, type, status, description, owner, created, resolved] of exceptions) {
      await connection.query(
        `INSERT INTO shipment_exceptions (shipment_id, type, status, description, owner, created_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [shipmentIds[shipmentNo], type, status, description, owner, sqlDateTime(created), resolved ? sqlDateTime(resolved) : null]
      );
    }

    const notifications = [
      ["Receipt RCV-2026-0041 arrived", "Shanghai E-Commerce Co. is waiting at dock D-03.", "fa-truck-ramp-box", 0, minutesAgo(18)],
      ["Shipment exception raised", "SHP-2026-0002 is delayed at customs documentation review.", "fa-triangle-exclamation", 0, minutesAgo(32)],
      ["Low stock alert", "SKU-AP-2001 is below its reorder level.", "fa-box", 0, minutesAgo(65)],
      ["Monthly operations report ready", "The latest operations report is ready to download.", "fa-chart-line", 1, minutesAgo(130)],
      ["Shipment moving", "SHP-2026-0004 passed Suzhou on the Nanjing corridor.", "fa-location-dot", 1, minutesAgo(4)]
    ];
    for (const [title, message, icon, isRead, createdAt] of notifications) {
      await connection.query(
        "INSERT INTO notifications (title, message, icon, is_read, created_at) VALUES (?, ?, ?, ?, ?)",
        [title, message, icon, isRead, sqlDateTime(createdAt)]
      );
    }

    const audit = [
      [inboundId, "Wang Fang", "RECEIPT_ARRIVED", "RCV-2026-0041", "Marked receipt arrived at dock D-03", minutesAgo(18)],
      [outboundId, "Chen Jie", "ORDER_ALLOCATED", "SO-2026-0052", "Allocated 40 units using FEFO", minutesAgo(95)],
      [managerId, "Li Wei", "STOCK_TRANSFER", "TRF-2026-0018", "Moved 12 units from STO-A-01-01 to STO-A-02-01", minutesAgo(125)],
      [managerId, "Li Wei", "ADJUSTMENT_APPROVED", "ADJ-2026-0006", "Approved damage adjustment for SKU-EL-1003", daysAgo(1, 8, 31)],
      [inboundId, "Wang Fang", "RECEIPT_RECEIVED", "RCV-2026-0042", "Recorded quantities and QC for 2 lines", minutesAgo(50)],
      [outboundId, "Chen Jie", "ORDER_PICKED", "SO-2026-0053", "Confirmed picks for 12 units", minutesAgo(40)],
      [managerId, "Li Wei", "SYSTEM_HEALTH", "WH-SH-01", "All subsystems operational; backup verified", daysAgo(0, 3, 0)]
    ];
    for (const [actorId, actorName, action, entity, detail, createdAt] of audit) {
      await connection.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [actorId, actorName, action, entity, detail, sqlDateTime(createdAt)]
      );
    }

    const reports = [
      ["DAILY_OPERATIONS", "03 Dec 2026", "CSV", "COMPLETED", 12288, 18, daysAgo(0, 7, 5)],
      ["MONTHLY_OPERATIONS", "November 2026", "CSV", "COMPLETED", 38912, 64, daysAgo(2, 8, 30)],
      ["INVENTORY_VALUATION", "03 Dec 2026", "CSV", "COMPLETED", 8601, 13, daysAgo(0, 6, 50)],
      ["SHIPMENT_PERFORMANCE", "Last 30 days", "CSV", "COMPLETED", 15728, 24, daysAgo(0, 9, 31)]
    ];
    for (const [type, period, format, status, size, rows, createdAt] of reports) {
      await connection.query(
        `INSERT INTO report_runs (report_type, period, format, status, file_size, row_count, created_by, created_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [type, period, format, status, size, rows, managerId, sqlDateTime(createdAt), sqlDateTime(createdAt)]
      );
    }

    const settings = [
      ["warehouse_code", "WH-SH-01"],
      ["warehouse_name", "Shanghai Transit Hub"],
      ["occupancy_percent", "68"],
      ["locations_total", "1240"],
      ["locations_used", "843"],
      ["stock_accuracy", "99.2"],
      ["carrier_webhooks", "true"],
      ["low_stock_alerts", "true"],
      ["nightly_backups", "true"]
    ];
    for (const [key, value] of settings) {
      await connection.query("INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)", [key, value]);
    }

    const metrics = [
      [6, 1420, 1240], [5, 1680, 1510], [4, 1550, 1620], [3, 1920, 1740],
      [2, 1710, 1660], [1, 2080, 1890], [0, 1820, 1640]
    ];
    for (const [offset, inbound, outbound] of metrics) {
      await connection.query(
        "INSERT INTO daily_metrics (metric_date, inbound_units, outbound_units) VALUES (?, ?, ?)",
        [sqlDate(daysAgo(offset)), inbound, outbound]
      );
    }

    const movements = [
      ["SKU-EL-1001", "PUTAWAY", 120, null, "STO-A-01-01", "LOT-EL-2601", "RECEIPT", "RCV-2026-0040", inboundId, "Inbound put-away", daysAgo(2, 12, 5)],
      ["SKU-EL-1002", "PUTAWAY", 76, null, "STO-A-01-02", "LOT-EL-2602", "RECEIPT", "RCV-2026-0040", inboundId, "Inbound put-away", daysAgo(2, 12, 8)],
      ["SKU-AP-2001", "CYCLE_COUNT", -2, null, null, "LOT-AP-2601", "CYCLE_COUNT", "CC-2026-0012", managerId, "Physical count variance", daysAgo(3, 17, 20)],
      ["SKU-EL-1003", "DAMAGE_QUARANTINE", -2, "STO-A-02-02", "QUA-01", "LOT-EL-2603", "ADJUSTMENT", "ADJ-2026-0006", managerId, "Damaged in handling", daysAgo(1, 8, 31)],
      ["SKU-AP-2003", "DISPATCH", -10, null, null, "LOT-AP-2605", "SHIPMENT", "SHP-2026-0003", outboundId, "Dispatched to Hangzhou", daysAgo(0, 6, 45)],
      ["SKU-EL-1001", "ALLOCATION", 30, "STO-A-01-01", null, "LOT-EL-2601", "ORDER", "SO-2026-0052", outboundId, "Reserved for outbound order", minutesAgo(95)]
    ];
    for (const movement of movements) {
      await connection.query(
        `INSERT INTO inventory_movements
          (product_id, movement_type, qty_change, from_location, to_location, lot, reference_type, reference_no, actor_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [productIds[movement[0]], ...movement.slice(1, 10), sqlDateTime(movement[10])]
      );
    }

    await connection.commit();
    const [[counts]] = await connection.query(
      `SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM products) AS products,
        (SELECT COUNT(*) FROM receipts) AS receipts,
        (SELECT COUNT(*) FROM outbound_orders) AS orders,
        (SELECT COUNT(*) FROM shipments) AS shipments,
        (SELECT COUNT(*) FROM shipment_positions) AS positions`
    );
    console.log("Seed complete:", counts);
    console.log("Sign in with a seeded account using SEED_PASSWORD from .env.");
  } catch (error) {
    try { await connection.rollback(); } catch (rollbackError) { /* ignore */ }
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  } finally {
    await connection.end();
  }
}

main();
