"use strict";

const express = require("express");
const { query, one } = require("../db");
const { requirePermission } = require("../security");
const { apiError, formatDate, isoDate, MONTHS } = require("../util");

const router = express.Router();

const REPORT_TYPES = ["DAILY_OPERATIONS", "MONTHLY_OPERATIONS", "INVENTORY_VALUATION", "SHIPMENT_PERFORMANCE"];

function csv(rows) {
  return rows.map((row) => row.map((cell) => `"${String(cell == null ? "" : cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

function reportPeriod(type) {
  const now = new Date();
  if (type === "MONTHLY_OPERATIONS") return `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  if (type === "SHIPMENT_PERFORMANCE") return "Last 30 days";
  return formatDate(now);
}

async function buildReport(type) {
  const period = reportPeriod(type);
  const rows = [
    ["Waypoint WMS — " + type.replace(/_/g, " ").toLowerCase()],
    ["Period", period],
    ["Generated at", new Date().toISOString()],
    []
  ];

  if (type === "INVENTORY_VALUATION") {
    const products = await query(
      `SELECT p.sku, p.name, p.category, p.reorder_level, p.unit_cost,
        COALESCE(SUM(b.on_hand),0) AS on_hand, COALESCE(SUM(b.allocated),0) AS allocated,
        COALESCE(SUM(b.damaged),0) AS damaged
       FROM products p LEFT JOIN stock_buckets b ON b.product_id = p.id
       GROUP BY p.id ORDER BY p.sku`
    );
    rows.push(["SKU", "Product", "Category", "On hand", "Allocated", "Damaged", "Unit cost", "Stock value", "Reorder level", "Status"]);
    products.forEach((product) => {
      const available = Math.max(0, Number(product.on_hand) - Number(product.allocated) - Number(product.damaged));
      rows.push([
        product.sku, product.name, product.category, product.on_hand, product.allocated,
        product.damaged, Number(product.unit_cost).toFixed(2),
        (Number(product.on_hand) * Number(product.unit_cost)).toFixed(2),
        product.reorder_level, available <= Number(product.reorder_level) ? "LOW STOCK" : "AVAILABLE"
      ]);
    });
    return { period, rows };
  }

  if (type === "SHIPMENT_PERFORMANCE") {
    const shipments = await query("SELECT * FROM shipments ORDER BY created_at DESC");
    rows.push(["Shipment", "Order", "Carrier", "Tracking", "Status", "Progress %", "Distance km", "Remaining km", "Last ping", "ETA", "Delivered"]);
    shipments.forEach((shipment) => {
      rows.push([
        shipment.shipment_no, shipment.order_no || "", shipment.carrier, shipment.tracking_no,
        shipment.status, Math.round(Number(shipment.progress) * 100), Number(shipment.distance_km).toFixed(1),
        (Number(shipment.distance_km) * (1 - Number(shipment.progress))).toFixed(1),
        shipment.last_ping_at || "", shipment.eta || "", shipment.delivered_at || ""
      ]);
    });
    return { period, rows };
  }

  if (type === "MONTHLY_OPERATIONS") {
    const metrics = await query("SELECT * FROM daily_metrics ORDER BY metric_date");
    rows.push(["Date", "Inbound units", "Outbound units", "Net flow"]);
    metrics.forEach((metric) => {
      rows.push([
        isoDate(metric.metric_date), metric.inbound_units, metric.outbound_units,
        Number(metric.inbound_units) - Number(metric.outbound_units)
      ]);
    });
    const totals = metrics.reduce((sum, metric) => ({
      inbound: sum.inbound + Number(metric.inbound_units),
      outbound: sum.outbound + Number(metric.outbound_units)
    }), { inbound: 0, outbound: 0 });
    rows.push([], ["Total inbound", totals.inbound], ["Total outbound", totals.outbound], ["Net flow", totals.inbound - totals.outbound]);
    return { period, rows };
  }

  const today = isoDate(new Date());
  const receipts = await query("SELECT * FROM receipts WHERE DATE(arrived_at) = ? OR DATE(created_at) = ? ORDER BY id", [today, today]);
  const orders = await query("SELECT * FROM outbound_orders WHERE DATE(created_at) = ? OR ship_date = ? ORDER BY id", [today, today]);
  const exceptions = await query(
    "SELECT COUNT(*) AS count FROM shipment_exceptions WHERE status <> 'RESOLVED'"
  );
  const inventory = await query(
    "SELECT COALESCE(SUM(on_hand),0) AS on_hand, COALESCE(SUM(allocated),0) AS allocated, COALESCE(SUM(damaged),0) AS damaged FROM stock_buckets"
  );
  rows.push(["Metric", "Value"]);
  rows.push(["Receipts today", receipts.length]);
  rows.push(["Orders today", orders.length]);
  rows.push(["Units on hand", inventory[0].on_hand]);
  rows.push(["Units allocated", inventory[0].allocated]);
  rows.push(["Open exceptions", exceptions[0].count]);
  rows.push([], ["Receipt", "Customer", "Status", "Dock", "Expected"]);
  receipts.forEach((receipt) => rows.push([receipt.receipt_no, receipt.customer_name, receipt.status, receipt.dock, isoDate(receipt.expected_date)]));
  rows.push([], ["Order", "Customer", "Status", "Ship date", "Priority"]);
  orders.forEach((order) => rows.push([order.order_no, order.customer_name, order.status, isoDate(order.ship_date), order.priority]));
  return { period, rows };
}

router.post("/reports", requirePermission("reports"), async (req, res, next) => {
  try {
    const type = String(req.body.type || "").toUpperCase();
    if (!REPORT_TYPES.includes(type)) throw apiError(400, "VALIDATION_ERROR", "Unknown report type.");
    const report = await buildReport(type);
    const content = csv(report.rows);
    const size = Buffer.byteLength(content, "utf8");
    const result = await query(
      `INSERT INTO report_runs (report_type, period, format, status, file_size, row_count, created_by, completed_at)
       VALUES (?, ?, 'CSV', 'COMPLETED', ?, ?, ?, NOW())`,
      [type, report.period, size, Math.max(0, report.rows.length - 5), req.user.id]
    );
    await query(
      "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (?, ?, 'REPORT_REQUESTED', ?, ?)",
      [req.user.id, req.user.name, type, `Generated report for ${report.period}`]
    );
    res.status(201).json({
      id: result.insertId,
      type,
      period: report.period,
      format: "CSV",
      status: "COMPLETED",
      size,
      rows: report.rows.length,
      message: "Report generated."
    });
  } catch (error) {
    next(error);
  }
});

router.get("/reports/:id/download", requirePermission("reports"), async (req, res, next) => {
  try {
    const run = await one("SELECT * FROM report_runs WHERE id = ?", [req.params.id]);
    if (!run) throw apiError(404, "REPORT_NOT_FOUND", "Report not found.");
    if (run.status !== "COMPLETED") throw apiError(409, "REPORT_NOT_READY", "The report is still being generated.");
    const report = await buildReport(run.report_type);
    const content = csv(report.rows);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="transitflow-${run.report_type.toLowerCase()}-${run.id}.csv"`);
    res.send("\uFEFF" + content);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
