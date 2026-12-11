"use strict";

const { query, parseJson } = require("./db");
const { listStocktakesWithLines } = require("./stocktakes");
const { listWavesWithDetails } = require("./waves");
const {
  formatDate, formatDateTime, friendlyDateTime, relativeTime,
  isoDate, round
} = require("./util");

const STATUS_ICONS = {
  ARRIVED: "fa-truck-ramp-box",
  RECEIVING: "fa-box-open",
  PUTAWAY: "fa-warehouse",
  COMPLETED: "fa-circle-check",
  ALLOCATED: "fa-boxes-stacked",
  PICKING: "fa-clipboard-list",
  PACKED: "fa-box",
  READY_TO_DISPATCH: "fa-truck-fast",
  DISPATCHED: "fa-paper-plane",
  CREATED: "fa-tag",
  PICKED_UP: "fa-truck",
  IN_TRANSIT: "fa-route",
  OUT_FOR_DELIVERY: "fa-location-dot",
  DELIVERED: "fa-circle-check",
  EXCEPTION: "fa-triangle-exclamation"
};

function productRows(rows, buckets, dispatchMap, incomingMap) {
  const grouped = new Map();
  buckets.forEach((bucket) => {
    if (!grouped.has(bucket.product_id)) grouped.set(bucket.product_id, []);
    grouped.get(bucket.product_id).push(bucket);
  });
  const today = isoDate(new Date());
  return rows.map((product) => {
    const items = grouped.get(product.id) || [];
    const totalOnHand = items.reduce((sum, item) => sum + Number(item.on_hand), 0);
    const totalAllocated = items.reduce((sum, item) => sum + Number(item.allocated), 0);
    const totalDamaged = items.reduce((sum, item) => sum + Number(item.damaged), 0);
    const available = Math.max(0, totalOnHand - totalAllocated - totalDamaged);
    const primary = items.slice().sort((a, b) => Number(b.on_hand) - Number(a.on_hand))[0] || null;
    const avgDailyUsage = round(Number((dispatchMap && dispatchMap.get(product.id)) || 0) / 30, 2);
    const incoming = Number((incomingMap && incomingMap.get(product.id)) || 0);
    const leadTimeDays = 7;
    const suggestedOrder = Math.max(0, Math.ceil(avgDailyUsage * leadTimeDays + Number(product.reorder_level) - available - incoming));
    let status = "AVAILABLE";
    if (product.status === "BLOCKED") status = "BLOCKED";
    else if (totalOnHand <= Number(product.reorder_level)) status = "LOW STOCK";
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      barcode: product.barcode || "—",
      location: primary ? primary.location_code : "—",
      lot: primary ? primary.lot : "—",
      onHand: totalOnHand,
      allocated: totalAllocated,
      damaged: totalDamaged,
      available,
      reorder: Number(product.reorder_level),
      unitCost: Number(product.unit_cost),
      expiry: primary && primary.expiry_date ? isoDate(primary.expiry_date) : "—",
      status,
      avgDailyUsage,
      incoming,
      leadTimeDays,
      suggestedOrder,
      buckets: items.map((item) => ({
        id: item.id,
        location: item.location_code,
        lot: item.lot,
        onHand: Number(item.on_hand),
        allocated: Number(item.allocated),
        damaged: Number(item.damaged),
        expiry: item.expiry_date ? isoDate(item.expiry_date) : null,
        expired: Boolean(item.expiry_date && isoDate(item.expiry_date) < today)
      }))
    };
  });
}

function shipmentPayload(row, events) {
  const route = parseJson(row.route_json, []);
  const progress = Number(row.progress) || 0;
  const distance = Number(row.distance_km) || 0;
  const eta = row.eta ? formatDateTime(row.eta) : "—";
  const current = { lat: Number(row.current_latitude), lng: Number(row.current_longitude) };
  return {
    id: row.id,
    no: row.shipment_no,
    orderNo: row.order_no,
    carrier: row.carrier,
    tracking: row.tracking_no,
    status: row.status,
    eta,
    etaIso: row.eta || null,
    delivered: row.delivered_at ? formatDateTime(row.delivered_at) : null,
    destination: row.destination_name,
    destinationAddress: row.destination_address,
    destinationCity: row.destination_city,
    origin: row.origin_name,
    progress: round(progress * 100, 0),
    progressRatio: progress,
    speed: Number(row.speed_kmh) || 0,
    heading: Number(row.heading) || 0,
    lastPing: row.last_ping_at ? relativeTime(row.last_ping_at) : "—",
    lastPingIso: row.last_ping_at || null,
    current,
    route,
    distanceKm: round(distance, 1),
    remainingKm: round(Math.max(0, distance * (1 - progress)), 1),
    trackingMode: row.tracking_mode,
    podUrl: row.pod_url || null,
    events: events.map((event) => ({
      time: friendlyDateTime(event.event_time),
      timeIso: event.event_time,
      status: event.status,
      title: event.title,
      desc: event.description,
      location: event.location_name,
      source: event.source,
      done: Boolean(event.done)
    }))
  };
}

async function loadShipments() {
  const rows = await query("SELECT * FROM shipments ORDER BY created_at DESC, id DESC");
  if (!rows.length) return [];
  const events = await query("SELECT * FROM shipment_events ORDER BY event_time ASC, id ASC");
  const grouped = new Map();
  events.forEach((event) => {
    if (!grouped.has(event.shipment_id)) grouped.set(event.shipment_id, []);
    grouped.get(event.shipment_id).push(event);
  });
  return rows.map((row) => shipmentPayload(row, grouped.get(row.id) || []));
}

async function loadShipmentByNo(no) {
  const rows = await query("SELECT * FROM shipments WHERE shipment_no = ? LIMIT 1", [no]);
  if (!rows.length) return null;
  const events = await query("SELECT * FROM shipment_events WHERE shipment_id = ? ORDER BY event_time ASC, id ASC", [rows[0].id]);
  return shipmentPayload(rows[0], events);
}

async function loadShipmentRow(no, connection) {
  const runner = connection || { query: (sql, params) => query(sql, params).then((rows) => [rows]) };
  const [rows] = await runner.query("SELECT * FROM shipments WHERE shipment_no = ? LIMIT 1", [no]);
  return rows[0] || null;
}

function notificationPayload(row) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    time: relativeTime(row.created_at),
    icon: row.icon || STATUS_ICONS[row.title] || "fa-bell",
    unread: !row.is_read
  };
}

function auditPayload(rows) {
  return rows.map((item) => ({
    id: item.id,
    time: friendlyDateTime(item.created_at),
    user: item.actor_name,
    action: item.action,
    entity: item.entity,
    detail: item.detail
  }));
}

function reportPayload(row) {
  return {
    id: row.id,
    type: row.report_type,
    period: row.period,
    format: row.format,
    status: row.status,
    created: relativeTime(row.created_at),
    size: row.status === "COMPLETED" ? formatBytes(row.file_size || row.row_count * 220) : "—",
    rowCount: row.row_count || 0
  };
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} B`;
}

async function buildBootstrap(user) {
  const permissions = Array.isArray(user.permissions) ? user.permissions : [];
  const allow = (permission) => permissions.includes("*") || permissions.includes(permission);
  const [
    productData, bucketData, receiptData, receiptLineData, orderData, orderLineData,
    pickData, shipmentData, exceptionData, notificationData, auditData, reportData,
    metricData, settingData, userData, customerData, replenishmentData,
    dispatchData, incomingData, supplierData, adjustmentData
  ] = await Promise.all([
    query("SELECT * FROM products ORDER BY sku"),
    query("SELECT * FROM stock_buckets ORDER BY product_id, on_hand DESC"),
    query("SELECT * FROM receipts ORDER BY created_at DESC, id DESC"),
    query("SELECT * FROM receipt_lines ORDER BY receipt_id, line_no"),
    query(`SELECT o.*, w.wave_no FROM outbound_orders o
           LEFT JOIN pick_waves w ON w.id = o.wave_id
           ORDER BY o.created_at DESC, o.id DESC`),
    query("SELECT * FROM outbound_order_lines ORDER BY order_id, line_no"),
    query(`SELECT t.*, w.wave_no FROM pick_tasks t
           LEFT JOIN pick_waves w ON w.id = t.wave_id
           ORDER BY t.created_at DESC, t.id DESC`),
    loadShipments(),
    query(`SELECT e.*, s.shipment_no FROM shipment_exceptions e
           JOIN shipments s ON s.id = e.shipment_id
           ORDER BY e.created_at DESC`),
    query("SELECT * FROM notifications WHERE user_id IS NULL OR user_id = ? ORDER BY created_at DESC LIMIT 30", [user.id]),
    query("SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT 60"),
    query("SELECT *, COALESCE(file_size, row_count * 220) AS file_size FROM report_runs ORDER BY created_at DESC, id DESC LIMIT 30"),
    query("SELECT * FROM daily_metrics ORDER BY metric_date DESC LIMIT 7"),
    query("SELECT * FROM app_settings"),
    query("SELECT id, employee_code, name, email, role, title, permissions, is_active, created_at, last_login_at FROM users ORDER BY id"),
    query("SELECT * FROM customers ORDER BY name"),
    query(`SELECT r.*, p.name, p.reorder_level, u.name AS requested_by_name, s.name AS supplier_name
           FROM replenishment_requests r
           JOIN products p ON p.id = r.product_id
           LEFT JOIN users u ON u.id = r.requested_by
           LEFT JOIN suppliers s ON s.id = r.supplier_id
           ORDER BY FIELD(r.status, 'OPEN','ORDERED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED'), r.created_at DESC LIMIT 50`),
    query(`SELECT product_id, SUM(-qty_change) AS units
           FROM inventory_movements
           WHERE movement_type = 'DISPATCH' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
           GROUP BY product_id`),
    query(`SELECT product_id, SUM(GREATEST(0, COALESCE(ordered_qty, requested_qty) - COALESCE(received_qty, 0))) AS qty
           FROM replenishment_requests
           WHERE status IN ('OPEN','ORDERED','PARTIALLY_RECEIVED')
           GROUP BY product_id`),
    query("SELECT * FROM suppliers ORDER BY active DESC, name"),
    query(`SELECT a.*, u.name AS requested_by_name, r.name AS reviewed_by_name
           FROM inventory_adjustments a
           LEFT JOIN users u ON u.id = a.requested_by
           LEFT JOIN users r ON r.id = a.reviewed_by
           ORDER BY FIELD(a.status, 'PENDING','APPROVED','REJECTED','CANCELLED'), a.created_at DESC
           LIMIT 40`)
  ]);

  const dispatchMap = new Map(dispatchData.map((row) => [row.product_id, Number(row.units)]));
  const incomingMap = new Map(incomingData.map((row) => [row.product_id, Number(row.qty)]));
  const products = productRows(productData, bucketData, dispatchMap, incomingMap);
  const suppliers = supplierData.map((supplier) => ({
    id: supplier.id,
    code: supplier.code,
    name: supplier.name,
    contact: supplier.contact_name || "",
    email: supplier.email || "",
    phone: supplier.phone || "",
    leadTimeDays: Number(supplier.lead_time_days),
    active: Boolean(supplier.active)
  }));
  const adjustments = adjustmentData.map((item) => ({
    id: item.id,
    no: item.adjustment_no,
    sku: item.sku,
    name: item.name,
    delta: Number(item.delta),
    reason: item.reason,
    notes: item.notes || "",
    status: item.status,
    requestedBy: item.requested_by_name || "System",
    reviewedBy: item.reviewed_by_name || null,
    reviewNote: item.review_note || "",
    created: relativeTime(item.created_at),
    reviewed: item.reviewed_at ? relativeTime(item.reviewed_at) : null
  }));
  const receiptLines = new Map();
  receiptLineData.forEach((line) => {
    if (!receiptLines.has(line.receipt_id)) receiptLines.set(line.receipt_id, []);
    receiptLines.get(line.receipt_id).push({
      line: line.line_no,
      sku: line.sku,
      name: line.name,
      expected: Number(line.expected_qty),
      received: Number(line.received_qty),
      damaged: Number(line.damaged_qty),
      qc: line.qc,
      putaway: Number(line.putaway_qty),
      location: line.location_code,
      lot: line.lot
    });
  });
  const receipts = receiptData.map((receipt) => ({
    id: receipt.id,
    no: receipt.receipt_no,
    customer: receipt.customer_name,
    supplier: receipt.supplier,
    status: receipt.status,
    expected: formatDate(receipt.expected_date),
    expectedIso: isoDate(receipt.expected_date),
    arrived: receipt.arrived_at ? friendlyDateTime(receipt.arrived_at) : "—",
    dock: receipt.dock,
    isNew: false,
    lines: receiptLines.get(receipt.id) || []
  }));

  const orderLines = new Map();
  orderLineData.forEach((line) => {
    if (!orderLines.has(line.order_id)) orderLines.set(line.order_id, []);
    orderLines.get(line.order_id).push({
      sku: line.sku,
      name: line.name,
      ordered: Number(line.ordered_qty),
      allocated: Number(line.allocated_qty),
      picked: Number(line.picked_qty)
    });
  });
  const orders = orderData.map((order) => ({
    id: order.id,
    no: order.order_no,
    customer: order.customer_name,
    destination: order.destination,
    status: order.status,
    priority: order.priority,
    shipDate: formatDate(order.ship_date),
    shipDateIso: isoDate(order.ship_date),
    progress: Number(order.progress),
    carrier: order.carrier,
    tracking: order.tracking_no,
    waveNo: order.wave_no || null,
    packageCount: order.package_count == null ? null : Number(order.package_count),
    lines: orderLines.get(order.id) || []
  }));

  const pickTasks = pickData.map((task) => ({
    id: task.id,
    no: task.task_no,
    orderNo: task.order_no,
    location: task.location_code,
    sku: task.sku,
    name: task.name,
    lot: task.lot,
    qty: Number(task.qty),
    status: task.status,
    assignee: task.assignee || "Unassigned",
    waveNo: task.wave_no || null
  }));

  const exceptions = exceptionData.map((exception) => ({
    id: exception.id,
    shipment: exception.shipment_no,
    type: exception.type,
    status: exception.status,
    description: exception.description,
    owner: exception.owner,
    age: relativeTime(exception.created_at)
  }));

  const settingsMap = {};
  settingData.forEach((setting) => { settingsMap[setting.setting_key] = setting.setting_value; });

  const openOrders = orders.filter((order) => !["DISPATCHED", "CANCELLED"].includes(order.status));
  const todayIso = isoDate(new Date());
  const dueToday = openOrders.filter((order) => order.shipDateIso === todayIso);
  const openExceptions = exceptions.filter((exception) => exception.status !== "RESOLVED");
  const lowStock = products.filter((product) => product.status === "LOW STOCK");
  const blocked = products.filter((product) => product.status === "BLOCKED");
  const expiring = products.filter((product) => product.expiry !== "—" && new Date(product.expiry) <= new Date(Date.now() + 45 * 86400000));
  const inventoryValue = products.reduce((sum, product) => sum + product.onHand * product.unitCost, 0);
  const totalOnHand = products.reduce((sum, product) => sum + product.onHand, 0);
  const healthyPercent = products.length ? Math.round(((products.length - lowStock.length - blocked.length) / products.length) * 100) : 0;
  const watchPercent = products.length ? Math.round((lowStock.length / products.length) * 100) : 0;
  const blockedPercent = Math.max(0, 100 - healthyPercent - watchPercent);

  const today = new Date();
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const metrics = metricData.slice().reverse();
  const throughput = {
    labels: metrics.map((metric) => weekday[new Date(`${isoDate(metric.metric_date)}T00:00:00`).getDay()]),
    inbound: metrics.map((metric) => Number(metric.inbound_units)),
    outbound: metrics.map((metric) => Number(metric.outbound_units))
  };
  if (!throughput.labels.length) {
    throughput.labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    throughput.inbound = [0, 0, 0, 0, 0, 0, 0];
    throughput.outbound = [0, 0, 0, 0, 0, 0, 0];
  }

  const alerts = [];
  lowStock.slice(0, 2).forEach((product) => {
    alerts.push({
      type: "LOW STOCK",
      severity: "warn",
      title: `${product.sku} below reorder level`,
      description: `${Math.max(0, product.onHand - product.allocated - product.damaged)} available, reorder level ${product.reorder}.`,
      link: "inventory"
    });
  });
  const expiryAlert = expiring.find((product) => product.expiry !== "—");
  if (expiryAlert) {
    alerts.push({
      type: "EXPIRY",
      severity: "info",
      title: `${expiryAlert.lot} expires soon`,
      description: `${expiryAlert.onHand} units at ${expiryAlert.location} should be prioritised.`,
      link: "inventory"
    });
  }
  const damaged = bucketData.filter((bucket) => Number(bucket.damaged) > 0);
  if (damaged.length) {
    alerts.push({
      type: "QUARANTINE",
      severity: "danger",
      title: "Damaged stock in quarantine",
      description: `${damaged.reduce((sum, bucket) => sum + Number(bucket.damaged), 0)} units are quarantined and awaiting disposition.`,
      link: "inventory"
    });
  }

  const todayReceipts = receiptData.filter((receipt) => receipt.arrived_at && isoDate(receipt.arrived_at) === todayIso);
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayReceipts = receiptData.filter((receipt) => receipt.arrived_at && isoDate(receipt.arrived_at) === isoDate(yesterday));
  const receivingDelta = yesterdayReceipts.length
    ? `${todayReceipts.length >= yesterdayReceipts.length ? "+" : ""}${Math.round(((todayReceipts.length - yesterdayReceipts.length) / yesterdayReceipts.length) * 100)}%`
    : "+0%";

  const notifications = notificationData.map(notificationPayload);
  const stocktakes = allow("inventory") || allow("admin") ? await listStocktakesWithLines(40) : [];
  const waves = allow("outbound") ? await listWavesWithDetails(40) : [];
  const visible = {
    products: allow("goods") || allow("inventory") || allow("inbound") || allow("outbound") || allow("admin"),
    receipts: allow("inbound") || allow("admin"),
    orders: allow("outbound") || allow("admin"),
    pickTasks: allow("outbound") || allow("admin"),
    shipments: allow("shipment") || allow("admin"),
    exceptions: allow("shipment") || allow("admin"),
    alerts: allow("inventory") || allow("admin"),
    replenishment: allow("inventory") || allow("admin"),
    suppliers: allow("inventory") || allow("goods") || allow("admin"),
    adjustments: allow("inventory") || allow("admin"),
    customers: allow("outbound") || allow("admin"),
    throughput: allow("reports") || allow("admin")
  };
  const audit = allow("audit") || allow("admin") ? auditPayload(auditData) : [];
  const reportRuns = allow("reports") || allow("admin") ? reportData.map(reportPayload) : [];
  const users = allow("admin") ? userData.map((item) => {
    const permissions = typeof item.permissions === "string" ? JSON.parse(item.permissions) : item.permissions;
    return {
      id: item.id,
      employeeCode: item.employee_code,
      name: item.name,
      initials: String(item.name || "?").split(/\s+/).map((part) => part.charAt(0)).join("").slice(0, 2).toUpperCase(),
      email: item.email,
      role: item.role,
      title: item.title,
      permissions: Array.isArray(permissions) ? permissions : [],
      active: Boolean(item.is_active),
      lastLogin: item.last_login_at || null,
      created: formatDate(item.created_at)
    };
  }) : [];

  const settings = allow("admin") ? [
    { key: "carrier_webhooks", label: "Carrier webhooks", value: settingsMap.carrier_webhooks === "true", type: "boolean" },
    { key: "low_stock_alerts", label: "Low-stock alerts", value: settingsMap.low_stock_alerts === "true", type: "boolean" },
    { key: "nightly_backups", label: "Nightly backups", value: settingsMap.nightly_backups === "true", type: "boolean" }
  ] : [];

  const customers = customerData.map((customer) => ({
    id: customer.id,
    code: customer.code,
    name: customer.name,
    contact: customer.contact,
    email: customer.email,
    phone: customer.phone,
    address: customer.address,
    city: customer.city,
    lat: Number(customer.latitude),
    lng: Number(customer.longitude)
  }));

  const replenishment = replenishmentData.map((item) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    qty: Number(item.requested_qty),
    status: item.status,
    notes: item.notes || "",
    requestedBy: item.requested_by_name || "System",
    created: relativeTime(item.created_at),
    updated: relativeTime(item.updated_at),
    reorder: Number(item.reorder_level),
    poNo: item.po_no || null,
    supplierId: item.supplier_id || null,
    supplier: item.supplier_name || item.supplier || null,
    expectedDate: item.expected_date ? isoDate(item.expected_date) : null,
    orderedQty: item.ordered_qty == null ? null : Number(item.ordered_qty),
    receivedQty: item.received_qty == null ? null : Number(item.received_qty),
    remainingQty: item.ordered_qty == null ? null : Math.max(0, Number(item.ordered_qty) - Number(item.received_qty || 0))
  }));

  const locationsTotal = Number(settingsMap.locations_total || 1240);
  const locationsUsed = Number(settingsMap.locations_used || 843);
  const occupancy = Number(settingsMap.occupancy_percent || Math.round((locationsUsed / locationsTotal) * 100));
  const warehouse = {
    code: settingsMap.warehouse_code || "WH-SH-01",
    name: settingsMap.warehouse_name || "Shanghai Transit Hub",
    city: "Shanghai",
    address: "Waigaoqiao Free Trade Zone, Pudong, Shanghai",
    occupancy,
    locations: locationsTotal,
    used: locationsUsed
  };

  return {
    user,
    products: visible.products ? products : [],
    receipts: visible.receipts ? receipts : [],
    orders: visible.orders ? orders : [],
    pickTasks: visible.pickTasks ? pickTasks : [],
    shipments: visible.shipments ? shipmentData : [],
    exceptions: visible.exceptions ? exceptions : [],
    alerts: visible.alerts ? alerts : [],
    notifications,
    audit,
    reportRuns,
    throughput: visible.throughput ? throughput : { labels: [], inbound: [], outbound: [] },
    warehouse,
    settings,
    users,
    customers: visible.customers ? customers : [],
    replenishment: visible.replenishment ? replenishment : [],
    suppliers: visible.suppliers ? suppliers : [],
    adjustments: visible.adjustments ? adjustments : [],
    stocktakes,
    waves,
    stats: {
      receivingToday: todayReceipts.length,
      receivingDelta,
      openOrders: openOrders.length,
      openOrdersMeta: `${orders.filter((order) => order.priority === "HIGH" && !["DISPATCHED", "CANCELLED"].includes(order.status)).length} high priority`,
      dispatchDue: dueToday.length,
      dispatchMeta: `${orders.filter((order) => order.status === "READY_TO_DISPATCH").length} at risk`,
      exceptions: openExceptions.length,
      exceptionsMeta: `${openExceptions.filter((exception) => exception.type === "CUSTOMS").length} critical`,
      stockAccuracy: Number(settingsMap.stock_accuracy || 99.2),
      inventoryValue: Math.round(inventoryValue),
      accuracyDelta: "+0.4%",
      onHand: totalOnHand,
      lowStock: lowStock.length,
      pendingAdjustments: adjustments.filter((item) => item.status === "PENDING").length,
      expiring: expiring.length,
      healthyPercent,
      watchPercent,
      blockedPercent,
      today: formatDate(today)
    },
    serverTime: new Date().toISOString()
  };
}

module.exports = {
  buildBootstrap, loadShipments, loadShipmentByNo, loadShipmentRow,
  shipmentPayload, productRows, reportPayload, notificationPayload,
  formatBytes
};
