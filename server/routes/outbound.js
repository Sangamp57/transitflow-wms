"use strict";

const express = require("express");
const { query, one, withTransaction } = require("../db");
const { requirePermission } = require("../security");
const { apiError, required, integer, isoDate, nextNumber } = require("../util");
const { recordAudit, notify, logMovement } = require("../audit");
const { CITY_COORDS, buildRoute, destinationCity, routeWithDistances } = require("../geo");
const { loadShipmentByNo } = require("../serialize");
const { broadcast } = require("../tracking");
const { syncWaveAfterPick } = require("../waves");
const config = require("../config");

const router = express.Router();

router.get("/pick-tasks", requirePermission("outbound"), async (req, res, next) => {
  try {
    const rows = await query("SELECT * FROM pick_tasks ORDER BY created_at DESC");
    res.json({ content: rows });
  } catch (error) {
    next(error);
  }
});

router.post("/orders", requirePermission("outbound"), async (req, res, next) => {
  try {
    const customerName = required(req.body.customer, "Customer");
    const destination = required(req.body.destination, "Destination");
    const sku = required(req.body.sku, "SKU");
    const qty = integer(req.body.qty, "Quantity", 1);
    const priority = ["LOW", "NORMAL", "HIGH", "URGENT"].includes(req.body.priority) ? req.body.priority : "NORMAL";
    const shipDate = isoDate(req.body.shipDate || new Date());
    if (!shipDate) throw apiError(400, "VALIDATION_ERROR", "Ship date is invalid.");
    const product = await one("SELECT * FROM products WHERE sku = ? LIMIT 1", [sku]);
    if (!product) throw apiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
    const customer = await one("SELECT * FROM customers WHERE name = ? LIMIT 1", [customerName]);
    const city = destinationCity(destination, customer ? customer.city : "Shanghai");
    const coords = customer && customer.city === city
      ? { lat: Number(customer.latitude), lng: Number(customer.longitude) }
      : { lat: CITY_COORDS[city][0], lng: CITY_COORDS[city][1] };

    const orderNo = await withTransaction(async (connection) => {
      const prefix = `SO-${new Date().getFullYear()}-`;
      const no = await nextNumber(connection, "outbound_orders", "order_no", prefix, 4);
      const [header] = await connection.query(
        `INSERT INTO outbound_orders
          (order_no, customer_name, destination, destination_city, dest_latitude, dest_longitude,
           status, priority, ship_date, progress, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, 0, ?)`,
        [no, customerName, destination, city, coords.lat, coords.lng, priority, shipDate, req.user.id]
      );
      await connection.query(
        `INSERT INTO outbound_order_lines (order_id, line_no, product_id, sku, name, ordered_qty)
         VALUES (?, 1, ?, ?, ?, ?)`,
        [header.insertId, product.id, product.sku, product.name, qty]
      );
      await recordAudit(connection, req.user, "ORDER_CREATED", no, `Created outbound order for ${qty} × ${product.name}`);
      return no;
    });
    res.status(201).json({ no: orderNo, message: "Order created as draft." });
  } catch (error) {
    next(error);
  }
});

router.post("/orders/:no/allocate", requirePermission("outbound"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [orders] = await connection.query("SELECT * FROM outbound_orders WHERE order_no = ? FOR UPDATE", [req.params.no]);
      const order = orders[0];
      if (!order) throw apiError(404, "ORDER_NOT_FOUND", "Order not found.");
      if (order.status !== "DRAFT") throw apiError(409, "INVALID_STATE", "Only draft orders can be allocated.");
      const [lines] = await connection.query("SELECT * FROM outbound_order_lines WHERE order_id = ? ORDER BY line_no", [order.id]);
      let allocatedUnits = 0;

      for (const line of lines) {
        const [buckets] = await connection.query(
          `SELECT * FROM stock_buckets
           WHERE product_id = ? AND (on_hand - allocated - damaged) > 0
             AND (expiry_date IS NULL OR expiry_date >= CURDATE())
           ORDER BY (expiry_date IS NULL), expiry_date, id FOR UPDATE`,
          [line.product_id]
        );
        const available = buckets.reduce((sum, bucket) => sum + Math.max(0, Number(bucket.on_hand) - Number(bucket.allocated) - Number(bucket.damaged)), 0);
        if (available < Number(line.ordered_qty)) {
          throw apiError(422, "INSUFFICIENT_STOCK", "Available quantity is lower than requested.", [
            { field: line.sku, message: `Requested ${line.ordered_qty}, available ${available}.` }
          ]);
        }
        let remaining = Number(line.ordered_qty);
        for (const bucket of buckets) {
          if (remaining <= 0) break;
          const bucketAvailable = Math.max(0, Number(bucket.on_hand) - Number(bucket.allocated) - Number(bucket.damaged));
          const take = Math.min(bucketAvailable, remaining);
          if (take <= 0) continue;
          await connection.query("UPDATE stock_buckets SET allocated = allocated + ? WHERE id = ?", [take, bucket.id]);
          await connection.query(
            "INSERT INTO order_allocations (order_line_id, bucket_id, qty) VALUES (?, ?, ?)",
            [line.id, bucket.id, take]
          );
          const taskNo = await nextNumber(connection, "pick_tasks", "task_no", `PK-${new Date().getFullYear()}-`, 4);
          await connection.query(
            `INSERT INTO pick_tasks
              (task_no, order_id, order_no, bucket_id, location_code, sku, name, lot, qty, status, assignee)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'Pick queue')`,
            [taskNo, order.id, order.order_no, bucket.id, bucket.location_code, line.sku, line.name, bucket.lot, take]
          );
          remaining -= take;
          allocatedUnits += take;
          await logMovement(connection, line.product_id, "ALLOCATION", take, {
            fromLocation: bucket.location_code, lot: bucket.lot, referenceType: "ORDER",
            referenceNo: order.order_no, actorId: req.user.id, note: "Reserved for outbound order"
          });
        }
        await connection.query("UPDATE outbound_order_lines SET allocated_qty = ordered_qty WHERE id = ?", [line.id]);
      }

      await connection.query("UPDATE outbound_orders SET status = 'ALLOCATED', progress = 15 WHERE id = ?", [order.id]);
      await recordAudit(connection, req.user, "ORDER_ALLOCATED", order.order_no, `Allocated ${allocatedUnits} units using FEFO`);
      await notify(connection, `Order ${order.order_no} allocated`, `${allocatedUnits} units reserved and pick tasks created.`, "fa-boxes-stacked");
      return { no: order.order_no, allocated: allocatedUnits };
    });
    res.json({ ...result, message: "Stock allocated." });
  } catch (error) {
    next(error);
  }
});

router.post("/orders/:no/pick", requirePermission("outbound"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [orders] = await connection.query("SELECT * FROM outbound_orders WHERE order_no = ? FOR UPDATE", [req.params.no]);
      const order = orders[0];
      if (!order) throw apiError(404, "ORDER_NOT_FOUND", "Order not found.");
      if (!["ALLOCATED", "PICKING", "PACKED"].includes(order.status)) {
        throw apiError(409, "INVALID_STATE", "This order is not in a pickable state.");
      }
      const [tasks] = await connection.query("SELECT * FROM pick_tasks WHERE order_id = ?", [order.id]);
      if (!tasks.length) throw apiError(409, "NO_PICK_TASKS", "Allocate the order before picking.");
      await connection.query("UPDATE pick_tasks SET status = 'PICKED' WHERE order_id = ?", [order.id]);
      await connection.query("UPDATE outbound_order_lines SET picked_qty = allocated_qty WHERE order_id = ?", [order.id]);
      await connection.query(
        `UPDATE order_allocations a JOIN outbound_order_lines l ON l.id = a.order_line_id
         SET a.picked_qty = a.qty WHERE l.order_id = ?`,
        [order.id]
      );
      await connection.query("UPDATE outbound_orders SET status = 'READY_TO_DISPATCH', progress = 92 WHERE id = ?", [order.id]);
      const waveStatus = order.wave_id ? await syncWaveAfterPick(connection, order.wave_id) : null;
      await recordAudit(connection, req.user, "ORDER_PICKED", order.order_no, "Confirmed picks and packed all lines");
      return { no: order.order_no, status: "READY_TO_DISPATCH", waveStatus };
    });
    res.json({ ...result, message: "Picks confirmed." });
  } catch (error) {
    next(error);
  }
});

router.post("/orders/:no/dispatch", requirePermission("outbound"), async (req, res, next) => {
  try {
    const carrier = required(req.body.carrier, "Carrier");
    if (carrier.length > 80) throw apiError(422, "VALIDATION_ERROR", "The carrier name must be 80 characters or fewer.");
    let tracking = req.body.tracking ? String(req.body.tracking).trim() : "";
    if (!tracking) tracking = `TF-${new Date().getFullYear()}-${Date.now().toString().slice(-8)}`;
    if (tracking.length > 80) throw apiError(422, "VALIDATION_ERROR", "The tracking number must be 80 characters or fewer.");

    const result = await withTransaction(async (connection) => {
      const [orders] = await connection.query("SELECT * FROM outbound_orders WHERE order_no = ? FOR UPDATE", [req.params.no]);
      const order = orders[0];
      if (!order) throw apiError(404, "ORDER_NOT_FOUND", "Order not found.");
      if (!["READY_TO_DISPATCH", "PACKED"].includes(order.status)) {
        throw apiError(409, "INVALID_STATE", "Only packed orders with completed picks can be dispatched.");
      }
      const [duplicate] = await connection.query("SELECT id FROM shipments WHERE tracking_no = ? LIMIT 1", [tracking]);
      if (duplicate.length) throw apiError(409, "DUPLICATE_TRACKING", "That tracking number is already in use.");

      const [lines] = await connection.query("SELECT * FROM outbound_order_lines WHERE order_id = ?", [order.id]);
      const [allocations] = await connection.query(
        `SELECT a.* FROM order_allocations a
         JOIN outbound_order_lines l ON l.id = a.order_line_id WHERE l.order_id = ?
         ORDER BY a.bucket_id`,
        [order.id]
      );
      if (!allocations.length) throw apiError(409, "NO_ALLOCATIONS", "There are no allocated units to dispatch.");
      const picked = lines.every((line) => Number(line.picked_qty) >= Number(line.allocated_qty)) && Number(order.progress) >= 90;
      if (!picked) throw apiError(409, "PICKS_INCOMPLETE", "Complete picking before dispatch.");

      const route = buildRoute(order.destination_city, Number(order.dest_latitude), Number(order.dest_longitude));
      const stats = routeWithDistances(route);
      const speed = config.tracking.defaultSpeed;
      const etaSeconds = Math.max(60, Math.round((stats.total / (speed * config.tracking.timeScale)) * 3600));
      const shipmentNo = await nextNumber(connection, "shipments", "shipment_no", `SHP-${new Date().getFullYear()}-`, 4);
      const [shipment] = await connection.query(
        `INSERT INTO shipments
          (shipment_no, order_id, order_no, carrier, tracking_no, status,
           origin_name, origin_latitude, origin_longitude,
           destination_name, destination_address, destination_city, dest_latitude, dest_longitude,
           route_json, progress, distance_km, speed_kmh, heading, current_latitude, current_longitude,
           tracking_mode, eta, last_ping_at)
         VALUES (?, ?, ?, ?, ?, 'CREATED', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?, 'SIMULATION',
                 DATE_ADD(NOW(), INTERVAL ? SECOND), NOW(3))`,
        [
          shipmentNo, order.id, order.order_no, carrier, tracking,
          "Shanghai Transit Hub", 31.3450, 121.5880,
          order.customer_name, order.destination, order.destination_city,
          Number(order.dest_latitude), Number(order.dest_longitude),
          JSON.stringify(route), stats.total, 31.3450, 121.5880, etaSeconds
        ]
      );
      await connection.query(
        `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source)
         VALUES (?, 'CREATED', 'Shipment created', ?, 'Shanghai Transit Hub', 'SYSTEM')`,
        [shipment.insertId, `Created from ${order.order_no} and handed to ${carrier}`]
      );
      await connection.query(
        `UPDATE outbound_orders SET status = 'DISPATCHED', progress = 100, carrier = ?, tracking_no = ? WHERE id = ?`,
        [carrier, tracking, order.id]
      );
      for (const allocation of allocations) {
        const [bucketRows] = await connection.query("SELECT * FROM stock_buckets WHERE id = ? FOR UPDATE", [allocation.bucket_id]);
        const bucket = bucketRows[0];
        if (!bucket) throw apiError(409, "BUCKET_MISSING", "An allocated stock bucket no longer exists.");
        if (Number(bucket.on_hand) < Number(allocation.qty) || Number(bucket.allocated) < Number(allocation.qty)) {
          throw apiError(409, "STOCK_MISMATCH", `Allocated quantity exceeds stock for ${bucket.location_code} / ${bucket.lot}.`);
        }
        await connection.query(
          "UPDATE stock_buckets SET on_hand = on_hand - ?, allocated = allocated - ? WHERE id = ?",
          [allocation.qty, allocation.qty, allocation.bucket_id]
        );
        const [lineRows] = await connection.query("SELECT product_id, sku FROM outbound_order_lines WHERE id = ?", [allocation.order_line_id]);
        if (lineRows[0]) {
          await logMovement(connection, lineRows[0].product_id, "DISPATCH", -allocation.qty, {
            referenceType: "SHIPMENT", referenceNo: shipmentNo, actorId: req.user.id,
            note: `Dispatched with ${carrier} · ${tracking}`
          });
        }
      }
      await connection.query("UPDATE pick_tasks SET status = 'PICKED' WHERE order_id = ?", [order.id]);
      await recordAudit(connection, req.user, "ORDER_DISPATCHED", order.order_no, `Dispatched with ${carrier} · ${tracking}`);
      await notify(connection, `Shipment ${shipmentNo} created`, `${order.order_no} left the dock with ${carrier}.`, "fa-truck-fast");
      return { shipmentNo, tracking, orderNo: order.order_no };
    });

    res.status(201).json({ ...result, message: "Shipment created." });
    setTimeout(async () => {
      try {
        const shipment = await loadShipmentByNo(result.shipmentNo);
        broadcast({ type: "positions", shipments: [shipment] });
      } catch (error) { /* non-critical */ }
    }, 100);
  } catch (error) {
    next(error);
  }
});

router.post("/pick-tasks/:taskNo/confirm", requirePermission("outbound"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [tasks] = await connection.query(
        `SELECT t.*, o.status AS order_status
         FROM pick_tasks t JOIN outbound_orders o ON o.id = t.order_id
         WHERE t.task_no = ? FOR UPDATE`,
        [req.params.taskNo]
      );
      const task = tasks[0];
      if (!task) throw apiError(404, "PICK_TASK_NOT_FOUND", "Pick task not found.");
      if (task.status === "CANCELLED") throw apiError(409, "PICK_TASK_CANCELLED", "This pick task was cancelled.");
      if (task.status === "PICKED") {
        const [remainingRows] = await connection.query(
          "SELECT COUNT(*) AS n FROM pick_tasks WHERE order_id = ? AND status = 'PENDING'",
          [task.order_id]
        );
        const waveStatus = task.wave_id ? await syncWaveAfterPick(connection, task.wave_id) : null;
        return {
          taskNo: task.task_no, orderNo: task.order_no, orderStatus: task.order_status,
          remaining: Number(remainingRows[0].n), already: true, waveStatus
        };
      }
      const code = req.body.code ? String(req.body.code).trim().toLowerCase() : "";
      if (code) {
        const [products] = await connection.query("SELECT barcode FROM products WHERE sku = ? LIMIT 1", [task.sku]);
        const valid = [task.task_no, task.sku, task.location_code, products[0] && products[0].barcode]
          .filter(Boolean).map((value) => String(value).toLowerCase());
        if (valid.indexOf(code) === -1) {
          throw apiError(422, "CODE_MISMATCH", "The scanned code does not match this pick task.");
        }
      }
      await connection.query("UPDATE pick_tasks SET status = 'PICKED', assignee = ? WHERE id = ?", [req.user.name, task.id]);
      await connection.query(
        `UPDATE order_allocations a JOIN outbound_order_lines l ON l.id = a.order_line_id
         SET a.picked_qty = a.qty
         WHERE l.order_id = ? AND a.bucket_id = ? AND l.sku = ?`,
        [task.order_id, task.bucket_id, task.sku]
      );
      await connection.query(
        `UPDATE outbound_order_lines l
         SET picked_qty = (SELECT COALESCE(SUM(a.picked_qty), 0) FROM order_allocations a WHERE a.order_line_id = l.id)
         WHERE l.order_id = ?`,
        [task.order_id]
      );
      const [remainingRows] = await connection.query(
        "SELECT COUNT(*) AS n FROM pick_tasks WHERE order_id = ? AND status = 'PENDING'",
        [task.order_id]
      );
      const remaining = Number(remainingRows[0].n);
      let orderStatus = task.order_status;
      if (remaining === 0) {
        await connection.query("UPDATE outbound_orders SET status = 'READY_TO_DISPATCH', progress = 92 WHERE id = ?", [task.order_id]);
        orderStatus = "READY_TO_DISPATCH";
        await recordAudit(connection, req.user, "ORDER_PICKED", task.order_no, "All pick tasks confirmed by scan");
        await notify(connection, `Order ${task.order_no} picked`, "All pick tasks are confirmed and the order is ready to pack.", "fa-boxes-packing");
      } else {
        await connection.query("UPDATE outbound_orders SET status = 'PICKING', progress = GREATEST(progress, 45) WHERE id = ?", [task.order_id]);
        orderStatus = "PICKING";
      }
      const waveStatus = task.wave_id ? await syncWaveAfterPick(connection, task.wave_id) : null;
      await recordAudit(connection, req.user, "PICK_TASK_CONFIRMED", task.task_no, `${task.qty} × ${task.sku} at ${task.location_code}`);
      return { taskNo: task.task_no, orderNo: task.order_no, orderStatus, remaining, waveStatus };
    });
    res.json({ ...result, message: result.already ? "Task already confirmed." : "Pick confirmed." });
  } catch (error) {
    next(error);
  }
});

router.get("/orders/:no", requirePermission("outbound"), async (req, res, next) => {
  try {
    const order = await one("SELECT * FROM outbound_orders WHERE order_no = ?", [req.params.no]);
    if (!order) throw apiError(404, "ORDER_NOT_FOUND", "Order not found.");
    const lines = await query("SELECT * FROM outbound_order_lines WHERE order_id = ? ORDER BY line_no", [order.id]);
    const tasks = await query("SELECT * FROM pick_tasks WHERE order_id = ?", [order.id]);
    res.json({ ...order, lines, tasks });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
