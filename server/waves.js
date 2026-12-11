"use strict";

const { query, withTransaction } = require("./db");
const { apiError, integer, nextNumber, relativeTime, formatDateTime } = require("./util");
const { recordAudit, notify } = require("./audit");

function mapTask(task) {
  return {
    id: task.id,
    no: task.task_no,
    orderNo: task.order_no,
    location: task.location_code,
    sku: task.sku,
    name: task.name,
    lot: task.lot,
    qty: Number(task.qty),
    status: task.status,
    assignee: task.assignee || "Unassigned"
  };
}

function mapOrder(order, lines) {
  return {
    id: order.id,
    no: order.order_no,
    customer: order.customer_name,
    destination: order.destination,
    destinationCity: order.destination_city,
    status: order.status,
    progress: Number(order.progress),
    priority: order.priority,
    carrier: order.carrier || null,
    lines: (lines || []).map((line) => ({
      sku: line.sku,
      name: line.name,
      ordered: Number(line.ordered_qty),
      allocated: Number(line.allocated_qty),
      picked: Number(line.picked_qty)
    }))
  };
}

function mapWave(row, orders, tasks) {
  const pending = tasks.filter((task) => task.status === "PENDING").length;
  const picked = tasks.filter((task) => task.status === "PICKED").length;
  return {
    id: row.id,
    no: row.wave_no,
    status: row.status,
    carrier: row.carrier || "",
    notes: row.notes || "",
    packageCount: row.package_count == null ? null : Number(row.package_count),
    packingNote: row.packing_note || "",
    createdBy: row.created_by_name || "System",
    packedBy: row.packed_by_name || null,
    created: relativeTime(row.created_at),
    packedAt: row.packed_at ? formatDateTime(row.packed_at) : null,
    orderCount: orders.length,
    taskCount: tasks.length,
    pendingTasks: pending,
    pickedTasks: picked,
    progress: tasks.length ? Math.round((picked / tasks.length) * 100) : 0,
    orders: orders.map((order) => mapOrder(order, order.lines)),
    tasks: tasks.map(mapTask)
  };
}

async function hydrateWaves(rows) {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const orders = await query(
    `SELECT * FROM outbound_orders WHERE wave_id IN (?) ORDER BY order_no`,
    [ids]
  );
  const orderIds = orders.map((order) => order.id);
  const lines = orderIds.length
    ? await query("SELECT * FROM outbound_order_lines WHERE order_id IN (?) ORDER BY order_id, line_no", [orderIds])
    : [];
  const tasks = await query("SELECT * FROM pick_tasks WHERE wave_id IN (?) ORDER BY location_code, id", [ids]);
  const linesByOrder = new Map();
  lines.forEach((line) => {
    if (!linesByOrder.has(line.order_id)) linesByOrder.set(line.order_id, []);
    linesByOrder.get(line.order_id).push(line);
  });
  const ordersByWave = new Map();
  orders.forEach((order) => {
    order.lines = linesByOrder.get(order.id) || [];
    if (!ordersByWave.has(order.wave_id)) ordersByWave.set(order.wave_id, []);
    ordersByWave.get(order.wave_id).push(order);
  });
  const tasksByWave = new Map();
  tasks.forEach((task) => {
    if (!tasksByWave.has(task.wave_id)) tasksByWave.set(task.wave_id, []);
    tasksByWave.get(task.wave_id).push(task);
  });
  return rows.map((row) => mapWave(row, ordersByWave.get(row.id) || [], tasksByWave.get(row.id) || []));
}

async function listWavesWithDetails(limit) {
  const rows = await query(
    `SELECT w.*, cu.name AS created_by_name, pu.name AS packed_by_name
     FROM pick_waves w
     LEFT JOIN users cu ON cu.id = w.created_by
     LEFT JOIN users pu ON pu.id = w.packed_by
     ORDER BY FIELD(w.status, 'READY_TO_PACK', 'PICKING', 'OPEN', 'PACKED', 'CANCELLED'), w.created_at DESC
     LIMIT ?`,
    [Math.max(1, Math.min(100, Number(limit) || 40))]
  );
  return hydrateWaves(rows);
}

async function loadWave(no) {
  const rows = await query(
    `SELECT w.*, cu.name AS created_by_name, pu.name AS packed_by_name
     FROM pick_waves w
     LEFT JOIN users cu ON cu.id = w.created_by
     LEFT JOIN users pu ON pu.id = w.packed_by
     WHERE w.wave_no = ? LIMIT 1`,
    [no]
  );
  if (!rows.length) throw apiError(404, "WAVE_NOT_FOUND", "Pick wave not found.");
  const waves = await hydrateWaves(rows);
  return waves[0];
}

async function createWave(payload, user) {
  const orderNos = Array.isArray(payload.orderNos)
    ? Array.from(new Set(payload.orderNos.map((value) => String(value).trim()).filter(Boolean)))
    : [];
  if (!orderNos.length) throw apiError(400, "VALIDATION_ERROR", "Choose at least one order for the wave.");
  const carrier = payload.carrier ? String(payload.carrier).slice(0, 80) : "SF Express";
  const notes = payload.notes ? String(payload.notes).slice(0, 300) : "";
  const waveNo = await withTransaction(async (connection) => {
    const [orders] = await connection.query(
      "SELECT * FROM outbound_orders WHERE order_no IN (?) FOR UPDATE",
      [orderNos]
    );
    if (orders.length !== orderNos.length) throw apiError(404, "ORDER_NOT_FOUND", "One or more orders were not found.");
    orders.forEach((order) => {
      if (["ALLOCATED", "PICKING"].indexOf(order.status) === -1) {
        throw apiError(409, "INVALID_ORDER_STATE", `${order.order_no} is ${order.status.toLowerCase()} and cannot join a wave.`);
      }
      if (order.wave_id) throw apiError(409, "ORDER_IN_WAVE", `${order.order_no} is already assigned to a wave.`);
    });
    const [taskRows] = await connection.query(
      "SELECT order_id, COUNT(*) AS n FROM pick_tasks WHERE order_id IN (?) AND status = 'PENDING' GROUP BY order_id",
      [orders.map((order) => order.id)]
    );
    const withTasks = new Set(taskRows.filter((row) => Number(row.n) > 0).map((row) => row.order_id));
    orders.forEach((order) => {
      if (!withTasks.has(order.id)) {
        throw apiError(409, "NO_PICK_TASKS", `${order.order_no} has no pending pick tasks. Allocate stock first.`);
      }
    });
    const no = await nextNumber(connection, "pick_waves", "wave_no", `WV-${new Date().getFullYear()}-`, 4);
    const [header] = await connection.query(
      "INSERT INTO pick_waves (wave_no, status, carrier, notes, created_by) VALUES (?, 'OPEN', ?, ?, ?)",
      [no, carrier, notes, user.id]
    );
    await connection.query(
      "UPDATE outbound_orders SET wave_id = ?, status = IF(status = 'ALLOCATED', 'PICKING', status), progress = GREATEST(progress, 35) WHERE id IN (?)",
      [header.insertId, orders.map((order) => order.id)]
    );
    await connection.query(
      "UPDATE pick_tasks SET wave_id = ? WHERE order_id IN (?)",
      [header.insertId, orders.map((order) => order.id)]
    );
    await recordAudit(connection, user, "WAVE_CREATED", no, `${orders.length} orders · ${carrier}`);
    await notify(connection, `Wave ${no} created`, `${orders.length} orders grouped for ${carrier}.`, "fa-layer-group");
    return no;
  });
  return loadWave(waveNo);
}

async function startWave(no, user) {
  const waveNo = await withTransaction(async (connection) => {
    const [rows] = await connection.query("SELECT * FROM pick_waves WHERE wave_no = ? FOR UPDATE", [no]);
    const wave = rows[0];
    if (!wave) throw apiError(404, "WAVE_NOT_FOUND", "Pick wave not found.");
    if (wave.status !== "OPEN") throw apiError(409, "INVALID_STATE", "Only a planned wave can start picking.");
    await connection.query("UPDATE pick_waves SET status = 'PICKING', started_at = NOW() WHERE id = ?", [wave.id]);
    await connection.query("UPDATE outbound_orders SET status = 'PICKING', progress = GREATEST(progress, 40) WHERE wave_id = ?", [wave.id]);
    await recordAudit(connection, user, "WAVE_STARTED", wave.wave_no, "Wave picking started");
    return wave.wave_no;
  });
  return loadWave(waveNo);
}

async function syncWaveAfterPick(connection, waveId) {
  if (!waveId) return null;
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS pending FROM pick_tasks WHERE wave_id = ? AND status = 'PENDING'",
    [waveId]
  );
  const pending = Number(rows[0] ? rows[0].pending : 0);
  if (pending === 0) {
    await connection.query("UPDATE pick_waves SET status = 'READY_TO_PACK' WHERE id = ? AND status IN ('OPEN','PICKING')", [waveId]);
    return "READY_TO_PACK";
  }
  await connection.query("UPDATE pick_waves SET status = 'PICKING' WHERE id = ? AND status = 'OPEN'", [waveId]);
  return "PICKING";
}

async function packWave(no, payload, user) {
  const packageCount = payload.packageCount == null || payload.packageCount === "" ? 1 : integer(payload.packageCount, "Package count", 1);
  const note = payload.note ? String(payload.note).slice(0, 300) : "";
  const waveNo = await withTransaction(async (connection) => {
    const [rows] = await connection.query("SELECT * FROM pick_waves WHERE wave_no = ? FOR UPDATE", [no]);
    const wave = rows[0];
    if (!wave) throw apiError(404, "WAVE_NOT_FOUND", "Pick wave not found.");
    if (wave.status !== "READY_TO_PACK") {
      throw apiError(409, "INVALID_STATE", "Complete every pick task before packing this wave.");
    }
    const [pending] = await connection.query(
      "SELECT COUNT(*) AS n FROM pick_tasks WHERE wave_id = ? AND status = 'PENDING'",
      [wave.id]
    );
    if (Number(pending[0].n)) throw apiError(409, "PICKS_INCOMPLETE", "There are still pending pick tasks in this wave.");
    await connection.query(
      `UPDATE pick_waves SET status = 'PACKED', packed_by = ?, packed_at = NOW(), package_count = ?, packing_note = ?
       WHERE id = ?`,
      [user.id, packageCount, note, wave.id]
    );
    await connection.query(
      `UPDATE outbound_orders SET package_count = ?, packed_at = NOW(), packing_note = ?, progress = GREATEST(progress, 95)
       WHERE wave_id = ?`,
      [packageCount, note, wave.id]
    );
    await recordAudit(connection, user, "WAVE_PACKED", wave.wave_no, `${packageCount} package(s) sealed`);
    await notify(connection, `Wave ${wave.wave_no} packed`, `${packageCount} package(s) are ready for dispatch.`, "fa-box");
    return wave.wave_no;
  });
  return loadWave(waveNo);
}

async function cancelWave(no, user) {
  const waveNo = await withTransaction(async (connection) => {
    const [rows] = await connection.query("SELECT * FROM pick_waves WHERE wave_no = ? FOR UPDATE", [no]);
    const wave = rows[0];
    if (!wave) throw apiError(404, "WAVE_NOT_FOUND", "Pick wave not found.");
    if (wave.status !== "OPEN") throw apiError(409, "INVALID_STATE", "Only a planned wave can be cancelled.");
    await connection.query("UPDATE pick_tasks SET wave_id = NULL WHERE wave_id = ?", [wave.id]);
    await connection.query(
      `UPDATE outbound_orders
       SET wave_id = NULL,
           progress = IF(status = 'PICKING' AND progress < 40, 15, progress),
           status = IF(status = 'PICKING' AND progress < 40, 'ALLOCATED', status)
       WHERE wave_id = ?`,
      [wave.id]
    );
    await connection.query("UPDATE pick_waves SET status = 'CANCELLED' WHERE id = ?", [wave.id]);
    await recordAudit(connection, user, "WAVE_CANCELLED", wave.wave_no, "Wave cancelled before picking");
    return wave.wave_no;
  });
  return loadWave(waveNo);
}

module.exports = {
  listWavesWithDetails, loadWave, createWave, startWave, packWave, cancelWave,
  syncWaveAfterPick
};
