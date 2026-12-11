"use strict";

const express = require("express");
const { query, one, withTransaction } = require("../db");
const { requirePermission } = require("../security");
const { apiError, required, integer, formatDateTime, relativeTime, isoDate, round, nextNumber } = require("../util");
const { recordAudit, notify, logMovement } = require("../audit");

const router = express.Router();

async function productWithBuckets(sku, connection) {
  const runner = connection || { query: (sql, params) => query(sql, params).then((rows) => [rows]) };
  const [products] = await runner.query("SELECT * FROM products WHERE sku = ? LIMIT 1", [sku]);
  const product = products[0];
  if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
  const [buckets] = await runner.query(
    "SELECT * FROM stock_buckets WHERE product_id = ? ORDER BY (expiry_date IS NULL), expiry_date, id FOR UPDATE",
    [product.id]
  );
  return { product, buckets };
}

function availableOf(bucket) {
  return Math.max(0, Number(bucket.on_hand) - Number(bucket.allocated) - Number(bucket.damaged));
}

async function addToBucket(connection, productId, location, lot, qty, expiry, damaged) {
  await connection.query(
    `INSERT INTO stock_buckets (product_id, location_code, lot, on_hand, allocated, damaged, expiry_date)
     VALUES (?, ?, ?, ?, 0, ?, ?)
     ON DUPLICATE KEY UPDATE on_hand = on_hand + VALUES(on_hand), damaged = damaged + VALUES(damaged)`,
    [productId, location, lot, qty, damaged || 0, expiry || null]
  );
}

async function removeAvailable(connection, buckets, qty) {
  let remaining = qty;
  const moved = [];
  for (const bucket of buckets) {
    if (remaining <= 0) break;
    const available = availableOf(bucket);
    if (available <= 0) continue;
    const take = Math.min(available, remaining);
    await connection.query("UPDATE stock_buckets SET on_hand = on_hand - ? WHERE id = ?", [take, bucket.id]);
    moved.push({ bucket, qty: take });
    remaining -= take;
  }
  if (remaining > 0) {
    throw apiError(422, "INSUFFICIENT_STOCK", "There is not enough unallocated stock to complete this change.");
  }
  return moved;
}

router.get("/inventory/movements", requirePermission("inventory"), async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT m.*, p.sku, p.name FROM inventory_movements m
       JOIN products p ON p.id = m.product_id
       ORDER BY m.created_at DESC, m.id DESC LIMIT 100`
    );
    res.json({ content: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory/stock-card/:sku", requirePermission("inventory"), async (req, res, next) => {
  try {
    const product = await one("SELECT * FROM products WHERE sku = ? LIMIT 1", [req.params.sku]);
    if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
    const buckets = await query(
      "SELECT * FROM stock_buckets WHERE product_id = ? ORDER BY (expiry_date IS NULL), expiry_date, id",
      [product.id]
    );
    const movements = await query(
      `SELECT m.*, u.name AS actor_name FROM inventory_movements m
       LEFT JOIN users u ON u.id = m.actor_id
       WHERE m.product_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT 100`,
      [product.id]
    );
    const onHand = buckets.reduce((sum, bucket) => sum + Number(bucket.on_hand), 0);
    const allocated = buckets.reduce((sum, bucket) => sum + Number(bucket.allocated), 0);
    const damaged = buckets.reduce((sum, bucket) => sum + Number(bucket.damaged), 0);
    const available = Math.max(0, onHand - allocated - damaged);
    const lastMovement = movements[0] ? new Date(movements[0].created_at) : null;
    const daysSince = lastMovement ? Math.max(0, Math.floor((Date.now() - lastMovement.getTime()) / 86400000)) : null;
    const dispatch30 = movements
      .filter((m) => m.movement_type === "DISPATCH" && new Date(m.created_at).getTime() >= Date.now() - 30 * 86400000)
      .reduce((sum, m) => sum + Math.abs(Number(m.qty_change)), 0);
    res.json({
      product: {
        id: product.id, sku: product.sku, name: product.name, category: product.category,
        barcode: product.barcode || "—", reorder: Number(product.reorder_level),
        unitCost: Number(product.unit_cost), status: product.status
      },
      buckets: buckets.map((bucket) => ({
        id: bucket.id, location: bucket.location_code, lot: bucket.lot,
        onHand: Number(bucket.on_hand), allocated: Number(bucket.allocated),
        damaged: Number(bucket.damaged), available: Math.max(0, Number(bucket.on_hand) - Number(bucket.allocated) - Number(bucket.damaged)),
        expiry: bucket.expiry_date ? isoDate(bucket.expiry_date) : null
      })),
      movements: movements.map((movement) => ({
        id: movement.id, type: movement.movement_type, qty: Number(movement.qty_change),
        from: movement.from_location, to: movement.to_location, lot: movement.lot,
        reference: movement.reference_no, actor: movement.actor_name || "System",
        note: movement.note, time: formatDateTime(movement.created_at), relative: relativeTime(movement.created_at)
      })),
      metrics: {
        onHand, allocated, damaged, available,
        stockValue: round(onHand * Number(product.unit_cost), 2),
        movementCount: movements.length,
        dispatch30,
        turnover30: onHand ? round(dispatch30 / onHand, 2) : 0,
        daysSinceMovement: daysSince,
        lastMovement: lastMovement ? formatDateTime(lastMovement) : "No movements"
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory/replenishment", requirePermission("inventory"), async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT r.*, p.name, p.reorder_level FROM replenishment_requests r
       JOIN products p ON p.id = r.product_id
       ORDER BY FIELD(r.status, 'OPEN','ORDERED','RECEIVED','CANCELLED'), r.created_at DESC`
    );
    res.json({ content: rows });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/replenishment", requirePermission("inventory"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU");
    const qty = integer(req.body.qty, "Requested quantity", 1);
    const notes = req.body.notes ? String(req.body.notes).slice(0, 500) : "Low-stock replenishment";
    const product = await one("SELECT * FROM products WHERE sku = ? LIMIT 1", [sku]);
    if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
    const existing = await one(
      "SELECT id FROM replenishment_requests WHERE product_id = ? AND status IN ('OPEN','ORDERED') LIMIT 1",
      [product.id]
    );
    if (existing) throw apiError(409, "REPLENISHMENT_EXISTS", "A replenishment request is already open for this product.");
    const result = await withTransaction(async (connection) => {
      const [insert] = await connection.query(
        `INSERT INTO replenishment_requests (product_id, sku, requested_qty, status, requested_by, notes)
         VALUES (?, ?, ?, 'OPEN', ?, ?)`,
        [product.id, product.sku, qty, req.user.id, notes]
      );
      await recordAudit(connection, req.user, "REPLENISHMENT_REQUESTED", sku, `Requested ${qty} units for replenishment`);
      await notify(connection, "Replenishment requested", `${qty} × ${product.name} needs replenishment.`, "fa-cart-plus");
      return insert.insertId;
    });
    res.status(201).json({ id: result, sku, qty, status: "OPEN", message: "Replenishment request created." });
  } catch (error) {
    next(error);
  }
});

router.patch("/inventory/replenishment/:id", requirePermission("inventory"), async (req, res, next) => {
  try {
    const status = required(req.body.status, "Status").toUpperCase();
    if (status !== "CANCELLED") {
      throw apiError(409, "USE_PURCHASE_ORDER", "Only cancellation is allowed here. Use the purchase-order endpoints to order or receive stock.");
    }
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM replenishment_requests WHERE id = ? FOR UPDATE", [req.params.id]);
      const request = rows[0];
      if (!request) throw apiError(404, "REPLENISHMENT_NOT_FOUND", "Replenishment request not found.");
      if (["RECEIVED", "CANCELLED"].indexOf(request.status) !== -1) {
        throw apiError(409, "INVALID_STATE", "This replenishment request is already closed.");
      }
      await connection.query("UPDATE replenishment_requests SET status = 'CANCELLED' WHERE id = ?", [request.id]);
      await recordAudit(connection, req.user, "REPLENISHMENT_CANCELLED", request.sku, `Replenishment ${request.id} cancelled`);
      return { id: request.id, sku: request.sku, status: "CANCELLED" };
    });
    res.json({ ...result, message: "Replenishment request cancelled." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/replenishment/:id/order", requirePermission("inventory"), async (req, res, next) => {
  try {
    const supplierId = req.body.supplierId ? integer(req.body.supplierId, "Supplier", 1) : null;
    let supplier = req.body.supplier ? String(req.body.supplier).trim().slice(0, 120) : "";
    if (supplierId) {
      const record = await one("SELECT * FROM suppliers WHERE id = ? AND active = 1 LIMIT 1", [supplierId]);
      if (!record) throw apiError(422, "SUPPLIER_NOT_FOUND", "Choose an active supplier.");
      supplier = record.name;
    }
    if (!supplier) throw apiError(400, "VALIDATION_ERROR", "Supplier is required.");
    const expectedDate = isoDate(req.body.expectedDate || new Date(Date.now() + 7 * 86400000));
    if (!expectedDate) throw apiError(400, "VALIDATION_ERROR", "Expected date is invalid.");
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM replenishment_requests WHERE id = ? FOR UPDATE", [req.params.id]);
      const request = rows[0];
      if (!request) throw apiError(404, "REPLENISHMENT_NOT_FOUND", "Replenishment request not found.");
      if (request.status !== "OPEN") throw apiError(409, "INVALID_STATE", "Only an open request can become a purchase order.");
      const qty = req.body.qty == null ? Number(request.requested_qty) : integer(req.body.qty, "Order quantity", 1);
      const poNo = await nextNumber(connection, "replenishment_requests", "po_no", `PO-${new Date().getFullYear()}-`, 4);
      await connection.query(
        `UPDATE replenishment_requests
         SET status = 'ORDERED', po_no = ?, supplier_id = ?, supplier = ?, expected_date = ?, ordered_qty = ?, received_qty = 0, ordered_at = NOW()
         WHERE id = ?`,
        [poNo, supplierId, supplier, expectedDate, qty, request.id]
      );
      await recordAudit(connection, req.user, "PURCHASE_ORDER_CREATED", request.sku, `${poNo} · ${qty} units from ${supplier}`);
      await notify(connection, "Purchase order created", `${poNo} for ${qty} × ${request.sku} from ${supplier}.`, "fa-file-invoice");
      return { id: request.id, poNo, supplierId, supplier, expectedDate, qty, status: "ORDERED" };
    });
    res.status(201).json({ ...result, message: "Purchase order created." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/replenishment/:id/receive", requirePermission("inventory"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM replenishment_requests WHERE id = ? FOR UPDATE", [req.params.id]);
      const request = rows[0];
      if (!request) throw apiError(404, "REPLENISHMENT_NOT_FOUND", "Replenishment request not found.");
      if (["ORDERED", "PARTIALLY_RECEIVED"].indexOf(request.status) === -1) {
        throw apiError(409, "INVALID_STATE", "Only an ordered or partially received request can receive stock.");
      }
      const [products] = await connection.query("SELECT * FROM products WHERE id = ? LIMIT 1", [request.product_id]);
      const product = products[0];
      if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
      const [buckets] = await connection.query(
        "SELECT * FROM stock_buckets WHERE product_id = ? ORDER BY on_hand DESC, id LIMIT 1",
        [product.id]
      );
      const primary = buckets[0];
      const orderedQty = Number(request.ordered_qty || request.requested_qty);
      const alreadyReceived = Number(request.received_qty || 0);
      const remaining = Math.max(0, orderedQty - alreadyReceived);
      if (remaining <= 0) throw apiError(409, "ALREADY_RECEIVED", "This purchase order is fully received.");
      const qty = req.body.qty == null ? remaining : integer(req.body.qty, "Received quantity", 1);
      if (qty > remaining) throw apiError(422, "QUANTITY_EXCEEDS_PO", `Only ${remaining} units remain on this purchase order.`);
      const location = (req.body.location ? String(req.body.location) : (primary && primary.location_code) || "RCV-01").toUpperCase();
      const lot = req.body.lot ? String(req.body.lot).slice(0, 60) : (primary && primary.lot) || `LOT-PO-${new Date().getFullYear()}`;
      const expiry = primary && primary.expiry_date ? primary.expiry_date : null;
      await addToBucket(connection, product.id, location, lot, qty, expiry, 0);
      await logMovement(connection, product.id, "PURCHASE_RECEIPT", qty, {
        toLocation: location, lot, referenceType: "PURCHASE_ORDER", referenceNo: request.po_no,
        actorId: req.user.id, note: `Purchase order receipt from ${request.supplier || "supplier"}`
      });
      const totalReceived = alreadyReceived + qty;
      const status = totalReceived >= orderedQty ? "RECEIVED" : "PARTIALLY_RECEIVED";
      await connection.query(
        "UPDATE replenishment_requests SET status = ?, received_qty = ?, received_at = ? WHERE id = ?",
        [status, totalReceived, status === "RECEIVED" ? new Date() : request.received_at || null, request.id]
      );
      await recordAudit(connection, req.user, "PURCHASE_ORDER_RECEIVED", request.sku, `${request.po_no} - ${qty} units into ${location} (${totalReceived}/${orderedQty})`);
      await notify(connection, status === "RECEIVED" ? "Purchase order received" : "Purchase order partially received",
        `${qty} x ${product.name} added to ${location}. ${totalReceived}/${orderedQty} units received.`, "fa-boxes-stacked");
      return {
        id: request.id, sku: request.sku, qty, location, lot, poNo: request.po_no,
        status, receivedQty: totalReceived, orderedQty, remaining: orderedQty - totalReceived
      };
    });
    res.json({ ...result, message: result.status === "RECEIVED" ? "Purchase order received into stock." : "Partial receipt recorded." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/transfer", requirePermission("inventory"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU");
    const destination = required(req.body.destination, "Destination location").toUpperCase();
    const qty = integer(req.body.qty, "Quantity", 1);
    const note = req.body.note ? String(req.body.note).slice(0, 300) : "Stock transfer";

    const result = await withTransaction(async (connection) => {
      const { product, buckets } = await productWithBuckets(sku, connection);
      if (buckets.some((bucket) => bucket.location_code === destination) && buckets.length === 1) {
        throw apiError(400, "SAME_LOCATION", "Source and destination must be different.");
      }
      const totalAvailable = buckets.reduce((sum, bucket) => sum + availableOf(bucket), 0);
      if (totalAvailable < qty) {
        throw apiError(422, "INSUFFICIENT_STOCK", `Only ${totalAvailable} units are available to transfer.`);
      }
      const moves = await removeAvailable(connection, buckets, qty);
      for (const move of moves) {
        await connection.query(
          `INSERT INTO stock_buckets (product_id, location_code, lot, on_hand, allocated, damaged, expiry_date)
           VALUES (?, ?, ?, ?, 0, 0, ?)
           ON DUPLICATE KEY UPDATE on_hand = on_hand + VALUES(on_hand)`,
          [product.id, destination, move.bucket.lot, move.qty, move.bucket.expiry_date || null]
        );
        await logMovement(connection, product.id, "TRANSFER", -move.qty, {
          fromLocation: move.bucket.location_code, toLocation: destination, lot: move.bucket.lot,
          referenceType: "TRANSFER", actorId: req.user.id, note
        });
      }
      await recordAudit(connection, req.user, "STOCK_TRANSFER", sku, `Moved ${qty} units to ${destination} (${note})`);
      await notify(connection, "Stock transferred", `${qty} × ${product.name} moved to ${destination}.`, "fa-right-left");
      return { sku, qty, destination, moves: moves.length };
    });
    res.json({ ...result, message: "Transfer recorded." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/cycle-count", requirePermission("inventory"), async (req, res, next) => {
  next(apiError(410, "ENDPOINT_DEPRECATED", "Direct cycle counts are retired. Use POST /inventory/stocktakes and the manager approval workflow."));
});

function mapAdjustment(row) {
  return {
    id: row.id,
    no: row.adjustment_no,
    sku: row.sku,
    name: row.name,
    delta: Number(row.delta),
    reason: row.reason,
    notes: row.notes || "",
    status: row.status,
    requestedBy: row.requested_by_name || "System",
    reviewedBy: row.reviewed_by_name || null,
    reviewNote: row.review_note || "",
    created: relativeTime(row.created_at),
    reviewed: row.reviewed_at ? relativeTime(row.reviewed_at) : null
  };
}

async function applyAdjustment(connection, adjustment, user) {
  const { product, buckets } = await productWithBuckets(adjustment.sku, connection);
  const total = buckets.reduce((sum, bucket) => sum + Number(bucket.on_hand), 0);
  if (total + Number(adjustment.delta) < 0) {
    throw apiError(422, "INVALID_ADJUSTMENT", "The adjustment would make on-hand stock negative.");
  }
  let movementLocation = null;
  let movementLot = null;
  if (Number(adjustment.delta) > 0) {
    const primary = buckets.slice().sort((a, b) => Number(b.on_hand) - Number(a.on_hand))[0]
      || { location_code: "RCV-01", lot: `LOT-${new Date().getFullYear()}`, expiry_date: null };
    movementLocation = primary.location_code;
    movementLot = primary.lot;
    await addToBucket(connection, product.id, primary.location_code, primary.lot, Number(adjustment.delta), primary.expiry_date, 0);
  } else {
    const moved = await removeAvailable(connection, buckets, Math.abs(Number(adjustment.delta)));
    if (moved.length) {
      movementLocation = moved[0].bucket.location_code;
      movementLot = moved[0].bucket.lot;
    }
  }
  await logMovement(connection, product.id, "ADJUSTMENT", Number(adjustment.delta), {
    fromLocation: Number(adjustment.delta) < 0 ? movementLocation : null,
    toLocation: Number(adjustment.delta) > 0 ? movementLocation : null,
    lot: movementLot,
    referenceType: "ADJUSTMENT",
    referenceNo: adjustment.adjustment_no,
    actorId: user.id,
    note: `${adjustment.reason}${adjustment.notes ? " - " + adjustment.notes : ""}`
  });
}

router.get("/inventory/adjustments", requirePermission("inventory"), async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT a.*, u.name AS requested_by_name, r.name AS reviewed_by_name
       FROM inventory_adjustments a
       LEFT JOIN users u ON u.id = a.requested_by
       LEFT JOIN users r ON r.id = a.reviewed_by
       ORDER BY FIELD(a.status, 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'), a.created_at DESC
       LIMIT 40`
    );
    res.json({ content: rows.map(mapAdjustment) });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/adjust", requirePermission("inventory"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU");
    const delta = integer(req.body.delta, "Quantity delta");
    if (delta === 0) throw apiError(400, "VALIDATION_ERROR", "Quantity delta cannot be zero.");
    const reason = required(req.body.reason, "Reason").slice(0, 40);
    const notes = req.body.notes ? String(req.body.notes).slice(0, 300) : "";
    const product = await one("SELECT * FROM products WHERE sku = ? LIMIT 1", [sku]);
    if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
    const result = await withTransaction(async (connection) => {
      const no = await nextNumber(connection, "inventory_adjustments", "adjustment_no", `ADJ-${new Date().getFullYear()}-`, 4);
      const [insert] = await connection.query(
        `INSERT INTO inventory_adjustments
          (adjustment_no, product_id, sku, name, delta, reason, notes, requested_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [no, product.id, product.sku, product.name, delta, reason, notes, req.user.id]
      );
      await recordAudit(connection, req.user, "ADJUSTMENT_REQUESTED", no, `${reason} - ${delta > 0 ? "+" : ""}${delta} ${sku}${notes ? " - " + notes : ""}`);
      await notify(connection, "Adjustment awaiting approval", `${no}: ${product.name} ${delta > 0 ? "+" : ""}${delta} units.`, "fa-sliders");
      return { id: insert.insertId, no, status: "PENDING" };
    });
    res.status(201).json({ ...result, message: "Adjustment submitted for manager approval." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/adjustments/:no/approve", requirePermission("admin"), async (req, res, next) => {
  try {
    const note = req.body.note ? String(req.body.note).slice(0, 300) : "";
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM inventory_adjustments WHERE adjustment_no = ? FOR UPDATE", [req.params.no]);
      const adjustment = rows[0];
      if (!adjustment) throw apiError(404, "ADJUSTMENT_NOT_FOUND", "Adjustment not found.");
      if (adjustment.status !== "PENDING") throw apiError(409, "INVALID_STATE", "This adjustment is already closed.");
      await applyAdjustment(connection, adjustment, req.user);
      await connection.query(
        "UPDATE inventory_adjustments SET status = 'APPROVED', reviewed_by = ?, reviewed_at = NOW(), review_note = ? WHERE id = ?",
        [req.user.id, note, adjustment.id]
      );
      await recordAudit(connection, req.user, "ADJUSTMENT_APPROVED", adjustment.adjustment_no, `${adjustment.delta > 0 ? "+" : ""}${adjustment.delta} ${adjustment.sku}`);
      await notify(connection, "Inventory adjustment approved", `${adjustment.adjustment_no} posted ${adjustment.delta > 0 ? "+" : ""}${adjustment.delta} units.`, "fa-circle-check");
      return { no: adjustment.adjustment_no, sku: adjustment.sku, delta: Number(adjustment.delta) };
    });
    res.json({ ...result, message: "Adjustment approved and stock updated." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/adjustments/:no/reject", requirePermission("admin"), async (req, res, next) => {
  try {
    const note = req.body.note ? String(req.body.note).slice(0, 300) : "Rejected after review";
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM inventory_adjustments WHERE adjustment_no = ? FOR UPDATE", [req.params.no]);
      const adjustment = rows[0];
      if (!adjustment) throw apiError(404, "ADJUSTMENT_NOT_FOUND", "Adjustment not found.");
      if (adjustment.status !== "PENDING") throw apiError(409, "INVALID_STATE", "This adjustment is already closed.");
      await connection.query(
        "UPDATE inventory_adjustments SET status = 'REJECTED', reviewed_by = ?, reviewed_at = NOW(), review_note = ? WHERE id = ?",
        [req.user.id, note, adjustment.id]
      );
      await recordAudit(connection, req.user, "ADJUSTMENT_REJECTED", adjustment.adjustment_no, note);
      return { no: adjustment.adjustment_no };
    });
    res.json({ ...result, message: "Adjustment rejected." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/adjustments/:no/cancel", requirePermission("inventory"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM inventory_adjustments WHERE adjustment_no = ? FOR UPDATE", [req.params.no]);
      const adjustment = rows[0];
      if (!adjustment) throw apiError(404, "ADJUSTMENT_NOT_FOUND", "Adjustment not found.");
      if (adjustment.status !== "PENDING") throw apiError(409, "INVALID_STATE", "This adjustment is already closed.");
      await connection.query("UPDATE inventory_adjustments SET status = 'CANCELLED' WHERE id = ?", [adjustment.id]);
      await recordAudit(connection, req.user, "ADJUSTMENT_CANCELLED", adjustment.adjustment_no, "Adjustment cancelled");
      return { no: adjustment.adjustment_no };
    });
    res.json({ ...result, message: "Adjustment cancelled." });
  } catch (error) {
    next(error);
  }
});

function quarantineBucket(buckets, location, lot) {
  return buckets.find(function (bucket) {
    return String(bucket.location_code).toUpperCase() === String(location).toUpperCase() && String(bucket.lot) === String(lot);
  });
}

router.post("/inventory/quarantine", requirePermission("inventory"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU");
    const location = required(req.body.location, "Location").toUpperCase();
    const lot = required(req.body.lot, "Lot");
    const qty = integer(req.body.qty, "Quantity", 1);
    const reason = required(req.body.reason, "Reason").slice(0, 120);
    const notes = req.body.notes ? String(req.body.notes).slice(0, 300) : "";
    const result = await withTransaction(async (connection) => {
      const { product, buckets } = await productWithBuckets(sku, connection);
      const bucket = quarantineBucket(buckets, location, lot);
      if (!bucket) throw apiError(404, "BUCKET_NOT_FOUND", "That stock bucket does not exist.");
      const available = availableOf(bucket);
      if (qty > available) throw apiError(422, "INSUFFICIENT_STOCK", `Only ${available} units are available to quarantine.`);
      await connection.query("UPDATE stock_buckets SET damaged = damaged + ? WHERE id = ?", [qty, bucket.id]);
      const [action] = await connection.query(
        `INSERT INTO quarantine_actions
          (product_id, bucket_id, sku, location_code, lot, qty, action, reason, notes, actor_id)
         VALUES (?, ?, ?, ?, ?, ?, 'QUARANTINE', ?, ?, ?)`,
        [product.id, bucket.id, product.sku, bucket.location_code, bucket.lot, qty, reason, notes, req.user.id]
      );
      await logMovement(connection, product.id, "QUARANTINE", 0, {
        fromLocation: bucket.location_code, toLocation: "QUA-01", lot: bucket.lot,
        referenceType: "QUARANTINE", referenceNo: `QA-${action.insertId}`, actorId: req.user.id,
        note: `${reason}${notes ? " - " + notes : ""}`
      });
      await recordAudit(connection, req.user, "QUARANTINE_CREATED", product.sku, `${qty} units at ${bucket.location_code} / ${bucket.lot} - ${reason}`);
      await notify(connection, "Stock quarantined", `${qty} x ${product.name} moved to quarantine.`, "fa-triangle-exclamation");
      return { sku: product.sku, qty, location: bucket.location_code, lot: bucket.lot };
    });
    res.json({ ...result, message: "Stock quarantined." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/quarantine/release", requirePermission("inventory"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU");
    const location = required(req.body.location, "Location").toUpperCase();
    const lot = required(req.body.lot, "Lot");
    const qty = integer(req.body.qty, "Quantity", 1);
    const reason = req.body.reason ? String(req.body.reason).slice(0, 120) : "Released after inspection";
    const result = await withTransaction(async (connection) => {
      const { product, buckets } = await productWithBuckets(sku, connection);
      const bucket = quarantineBucket(buckets, location, lot);
      if (!bucket) throw apiError(404, "BUCKET_NOT_FOUND", "That stock bucket does not exist.");
      if (qty > Number(bucket.damaged)) throw apiError(422, "INSUFFICIENT_QUARANTINE", "The release quantity exceeds quarantined stock.");
      await connection.query("UPDATE stock_buckets SET damaged = damaged - ? WHERE id = ?", [qty, bucket.id]);
      const [action] = await connection.query(
        `INSERT INTO quarantine_actions
          (product_id, bucket_id, sku, location_code, lot, qty, action, reason, actor_id)
         VALUES (?, ?, ?, ?, ?, ?, 'RELEASE', ?, ?)`,
        [product.id, bucket.id, product.sku, bucket.location_code, bucket.lot, qty, reason, req.user.id]
      );
      await logMovement(connection, product.id, "QUARANTINE_RELEASE", 0, {
        fromLocation: "QUA-01", toLocation: bucket.location_code, lot: bucket.lot,
        referenceType: "QUARANTINE", referenceNo: `QA-${action.insertId}`, actorId: req.user.id, note: reason
      });
      await recordAudit(connection, req.user, "QUARANTINE_RELEASED", product.sku, `${qty} units at ${bucket.location_code} / ${bucket.lot}`);
      return { sku: product.sku, qty, location: bucket.location_code, lot: bucket.lot };
    });
    res.json({ ...result, message: "Quarantined stock released." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/quarantine/dispose", requirePermission("inventory"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU");
    const location = required(req.body.location, "Location").toUpperCase();
    const lot = required(req.body.lot, "Lot");
    const qty = integer(req.body.qty, "Quantity", 1);
    const reason = required(req.body.reason, "Reason").slice(0, 120);
    const notes = req.body.notes ? String(req.body.notes).slice(0, 300) : "";
    const result = await withTransaction(async (connection) => {
      const { product, buckets } = await productWithBuckets(sku, connection);
      const bucket = quarantineBucket(buckets, location, lot);
      if (!bucket) throw apiError(404, "BUCKET_NOT_FOUND", "That stock bucket does not exist.");
      if (qty > Number(bucket.damaged)) throw apiError(422, "INSUFFICIENT_QUARANTINE", "The disposal quantity exceeds quarantined stock.");
      if (qty > Number(bucket.on_hand)) throw apiError(422, "INSUFFICIENT_STOCK", "The disposal quantity exceeds on-hand stock.");
      await connection.query("UPDATE stock_buckets SET damaged = damaged - ?, on_hand = on_hand - ? WHERE id = ?", [qty, qty, bucket.id]);
      const [action] = await connection.query(
        `INSERT INTO quarantine_actions
          (product_id, bucket_id, sku, location_code, lot, qty, action, reason, notes, actor_id)
         VALUES (?, ?, ?, ?, ?, ?, 'DISPOSE', ?, ?, ?)`,
        [product.id, bucket.id, product.sku, bucket.location_code, bucket.lot, qty, reason, notes, req.user.id]
      );
      await logMovement(connection, product.id, "QUARANTINE_DISPOSAL", -qty, {
        fromLocation: bucket.location_code, lot: bucket.lot,
        referenceType: "QUARANTINE", referenceNo: `QA-${action.insertId}`, actorId: req.user.id,
        note: `${reason}${notes ? " - " + notes : ""}`
      });
      await recordAudit(connection, req.user, "QUARANTINE_DISPOSED", product.sku, `${qty} units at ${bucket.location_code} / ${bucket.lot} - ${reason}`);
      await notify(connection, "Stock disposed", `${qty} x ${product.name} removed from quarantine.`, "fa-trash-can");
      return { sku: product.sku, qty, location: bucket.location_code, lot: bucket.lot };
    });
    res.json({ ...result, message: "Quarantined stock disposed." });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory/reconciliation", requirePermission("inventory"), async (req, res, next) => {
  try {
    const buckets = await query(
      `SELECT b.*, p.sku, p.name
       FROM stock_buckets b JOIN products p ON p.id = b.product_id
       ORDER BY p.sku, b.location_code, b.lot`
    );
    const issues = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    buckets.forEach((bucket) => {
      const onHand = Number(bucket.on_hand);
      const allocated = Number(bucket.allocated);
      const damaged = Number(bucket.damaged);
      const available = onHand - allocated - damaged;
      const base = { sku: bucket.sku, name: bucket.name, location: bucket.location_code, lot: bucket.lot };
      if (onHand < 0) issues.push({ ...base, type: "NEGATIVE_STOCK", severity: "danger", detail: `On hand is ${onHand}.` });
      if (allocated > onHand) issues.push({ ...base, type: "OVER_ALLOCATED", severity: "danger", detail: `${allocated} allocated against ${onHand} on hand.` });
      if (damaged > onHand) issues.push({ ...base, type: "DAMAGE_OVER_STOCK", severity: "danger", detail: `${damaged} damaged against ${onHand} on hand.` });
      if (allocated + damaged > onHand) issues.push({ ...base, type: "RESERVED_OVER_STOCK", severity: "danger", detail: `${allocated + damaged} reserved/damaged against ${onHand} on hand.` });
      if (bucket.expiry_date) {
        const expiry = new Date(bucket.expiry_date + "T23:59:59");
        if (expiry < today) {
          if (available > 0) issues.push({ ...base, type: "EXPIRED_AVAILABLE", severity: "warning", detail: `${available} expired units are still available for allocation.` });
          if (allocated > 0) issues.push({ ...base, type: "EXPIRED_ALLOCATED", severity: "danger", detail: `${allocated} expired units are allocated to an order.` });
        }
      }
    });
    const stale = await query(
      `SELECT s.count_no, l.sku, l.location_code, l.lot, l.system_qty, l.allocated_qty, l.damaged_qty,
              b.on_hand, b.allocated, b.damaged
       FROM stocktakes s
       JOIN stocktake_lines l ON l.stocktake_id = s.id
       JOIN stock_buckets b ON b.id = l.bucket_id
       WHERE s.status IN ('OPEN', 'SUBMITTED')
         AND (b.on_hand <> l.system_qty OR b.allocated <> l.allocated_qty OR b.damaged <> l.damaged_qty)`
    );
    stale.forEach((row) => {
      issues.push({
        sku: row.sku, name: row.sku, location: row.location_code, lot: row.lot,
        type: "STALE_STOCKTAKE", severity: "warning",
        detail: `${row.count_no} was snapshotted at ${row.system_qty}/${row.allocated_qty}/${row.damaged_qty}, now ${row.on_hand}/${row.allocated}/${row.damaged}. Recount before approval.`
      });
    });
    const summary = {
      buckets: buckets.length,
      issues: issues.length,
      danger: issues.filter((issue) => issue.severity === "danger").length,
      warning: issues.filter((issue) => issue.severity === "warning").length,
      checkedAt: new Date().toISOString()
    };
    res.json({ summary, issues });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
