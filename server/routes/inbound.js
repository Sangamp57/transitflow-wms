"use strict";

const express = require("express");
const { query, one, withTransaction } = require("../db");
const { requirePermission } = require("../security");
const { nextNumber, apiError, required, integer, isoDate } = require("../util");
const { recordAudit, notify, logMovement } = require("../audit");

const router = express.Router();

function receiptLines(receiptId, rows) {
  return rows.map((line) => ({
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
  }));
}

router.get("/receipts", requirePermission("inbound"), async (req, res, next) => {
  try {
    const rows = await query("SELECT * FROM receipts ORDER BY created_at DESC");
    res.json({ content: rows });
  } catch (error) {
    next(error);
  }
});

router.post("/receipts", requirePermission("inbound"), async (req, res, next) => {
  try {
    const customer = required(req.body.customer, "Customer");
    const dock = required(req.body.dock, "Dock");
    const sku = required(req.body.sku, "SKU");
    const qty = integer(req.body.qty, "Quantity", 1);
    const lot = req.body.lot ? String(req.body.lot).trim() : `LOT-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const location = required(req.body.location, "Location");
    const expected = isoDate(req.body.expected || new Date());
    if (!expected) throw apiError(400, "VALIDATION_ERROR", "Expected date is invalid.");
    const product = await one("SELECT * FROM products WHERE sku = ? LIMIT 1", [sku]);
    if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");

    const receiptNo = await withTransaction(async (connection) => {
      const prefix = `RCV-${new Date().getFullYear()}-`;
      const no = await nextNumber(connection, "receipts", "receipt_no", prefix, 4);
      const [header] = await connection.query(
        `INSERT INTO receipts (receipt_no, customer_name, supplier, status, expected_date, arrived_at, dock, created_by)
         VALUES (?, ?, ?, 'ARRIVED', ?, NOW(), ?, ?)`,
        [no, customer, customer, expected, dock, req.user.id]
      );
      await connection.query(
        `INSERT INTO receipt_lines
          (receipt_id, line_no, product_id, sku, name, expected_qty, location_code, lot)
         VALUES (?, 1, ?, ?, ?, ?, ?, ?)`,
        [header.insertId, product.id, product.sku, product.name, qty, location, lot]
      );
      await recordAudit(connection, req.user, "RECEIPT_CREATED", no, `Created receipt for ${qty} × ${product.name}`);
      await notify(connection, `Receipt ${no} arrived`, `${customer} is waiting at dock ${dock}.`, "fa-truck-ramp-box");
      return no;
    });

    res.status(201).json({ no: receiptNo, message: "Receipt created." });
  } catch (error) {
    next(error);
  }
});

router.post("/receipts/:no/receive", requirePermission("inbound"), async (req, res, next) => {
  try {
    const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
    if (!lines.length) throw apiError(400, "VALIDATION_ERROR", "At least one line is required.");
    const result = await withTransaction(async (connection) => {
      const [headers] = await connection.query("SELECT * FROM receipts WHERE receipt_no = ? FOR UPDATE", [req.params.no]);
      const receipt = headers[0];
      if (!receipt) throw apiError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
      if (!["ARRIVED", "RECEIVING"].includes(receipt.status)) {
        throw apiError(409, "INVALID_STATE", "This receipt is not open for receiving.");
      }
      const [storedLines] = await connection.query("SELECT * FROM receipt_lines WHERE receipt_id = ? ORDER BY line_no", [receipt.id]);
      for (const input of lines) {
        const stored = storedLines.find((line) => Number(line.line_no) === Number(input.line));
        if (!stored) throw apiError(400, "VALIDATION_ERROR", "Unknown receipt line.", [{ field: "line", message: String(input.line) }]);
        const received = integer(input.received, "Received quantity", 0);
        const damaged = integer(input.damaged, "Damaged quantity", 0);
        const qc = ["PENDING", "PASSED", "FAILED"].includes(input.qc) ? input.qc : "PENDING";
        if (received + damaged > Number(stored.expected_qty)) {
          throw apiError(400, "VALIDATION_ERROR", "Received plus damaged cannot exceed the expected quantity.", [
            { field: `line ${stored.line_no}`, message: `Expected ${stored.expected_qty}, got ${received + damaged}.` }
          ]);
        }
        await connection.query(
          "UPDATE receipt_lines SET received_qty = ?, damaged_qty = ?, qc = ?, putaway_qty = ? WHERE id = ?",
          [received, damaged, qc, qc === "PASSED" ? Math.max(0, received - damaged) : 0, stored.id]
        );
        stored.received_qty = received;
        stored.qc = qc;
      }
      const [after] = await connection.query("SELECT received_qty FROM receipt_lines WHERE receipt_id = ?", [receipt.id]);
      const allReceived = after.length > 0 && after.every((line) => Number(line.received_qty) > 0);
      const status = allReceived ? "PUTAWAY" : "RECEIVING";
      await connection.query("UPDATE receipts SET status = ? WHERE id = ?", [status, receipt.id]);
      await recordAudit(connection, req.user, "RECEIPT_RECEIVED", receipt.receipt_no, `Recorded quantities and QC for ${lines.length} line(s)`);
      await notify(connection, `Receipt ${receipt.receipt_no} received`, `${receipt.customer_name} is ready for put-away.`, "fa-box-open");
      return { no: receipt.receipt_no, status };
    });
    res.json({ ...result, message: "Receiving saved." });
  } catch (error) {
    next(error);
  }
});

router.post("/receipts/:no/putaway", requirePermission("inbound"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [headers] = await connection.query("SELECT * FROM receipts WHERE receipt_no = ? FOR UPDATE", [req.params.no]);
      const receipt = headers[0];
      if (!receipt) throw apiError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
      if (receipt.status !== "PUTAWAY") {
        throw apiError(409, "INVALID_STATE", "This receipt is not ready for put-away.");
      }
      const [lines] = await connection.query("SELECT * FROM receipt_lines WHERE receipt_id = ? ORDER BY line_no", [receipt.id]);
      if (lines.some((line) => line.qc === "PENDING")) {
        throw apiError(409, "QC_PENDING", "Complete the quality check for every line before put-away.");
      }
      let moved = 0;
      for (const line of lines) {
        const accepted = line.qc === "PASSED" ? Math.max(0, Number(line.received_qty) - Number(line.damaged_qty)) : 0;
        const damaged = Number(line.damaged_qty);
        if (accepted > 0) {
          await connection.query(
            `INSERT INTO stock_buckets (product_id, location_code, lot, on_hand, allocated, damaged)
             VALUES (?, ?, ?, ?, 0, 0)
             ON DUPLICATE KEY UPDATE on_hand = on_hand + VALUES(on_hand)`,
            [line.product_id, line.location_code, line.lot, accepted]
          );
          await logMovement(connection, line.product_id, "PUTAWAY", accepted, {
            toLocation: line.location_code, lot: line.lot, referenceType: "RECEIPT",
            referenceNo: receipt.receipt_no, actorId: req.user.id, note: "Inbound put-away"
          });
          moved += accepted;
        }
        if (damaged > 0) {
          await connection.query(
            `INSERT INTO stock_buckets (product_id, location_code, lot, on_hand, allocated, damaged)
             VALUES (?, 'QUA-01', ?, ?, 0, ?)
             ON DUPLICATE KEY UPDATE damaged = damaged + VALUES(damaged)`,
            [line.product_id, line.lot, damaged, damaged]
          );
          await logMovement(connection, line.product_id, "DAMAGE_QUARANTINE", -damaged, {
            toLocation: "QUA-01", lot: line.lot, referenceType: "RECEIPT",
            referenceNo: receipt.receipt_no, actorId: req.user.id, note: "Damaged quantity quarantined"
          });
        }
        await connection.query("UPDATE receipt_lines SET putaway_qty = ? WHERE id = ?", [accepted, line.id]);
      }
      await connection.query("UPDATE receipts SET status = 'COMPLETED', completed_at = NOW() WHERE id = ?", [receipt.id]);
      await recordAudit(connection, req.user, "RECEIPT_PUTAWAY", receipt.receipt_no, `Completed put-away for ${moved} accepted units`);
      await notify(connection, `Put-away completed ${receipt.receipt_no}`, `${moved} units are now available in stock.`, "fa-warehouse");
      return { no: receipt.receipt_no, moved };
    });
    res.json({ ...result, message: "Put-away completed." });
  } catch (error) {
    next(error);
  }
});

router.get("/receipts/:no", requirePermission("inbound"), async (req, res, next) => {
  try {
    const receipt = await one("SELECT * FROM receipts WHERE receipt_no = ?", [req.params.no]);
    if (!receipt) throw apiError(404, "RECEIPT_NOT_FOUND", "Receipt not found.");
    const lines = await query("SELECT * FROM receipt_lines WHERE receipt_id = ? ORDER BY line_no", [receipt.id]);
    res.json({ ...receipt, lines: receiptLines(receipt.id, lines) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
