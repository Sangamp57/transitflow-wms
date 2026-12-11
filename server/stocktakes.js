"use strict";

const { query, withTransaction } = require("./db");
const { apiError, required, integer, isoDate, nextNumber, relativeTime, formatDate } = require("./util");
const { recordAudit, notify, logMovement } = require("./audit");

const SCOPES = ["ALL", "ZONE", "CATEGORY", "PRODUCT"];
const HEADER_SELECT = `
  SELECT s.*,
         cu.name AS created_by_name,
         au.name AS assigned_to_name,
         ru.name AS reviewed_by_name,
         COUNT(l.id) AS line_count,
         SUM(CASE WHEN l.counted_qty IS NOT NULL THEN 1 ELSE 0 END) AS counted_count,
         SUM(CASE WHEN l.counted_qty IS NOT NULL AND l.counted_qty <> l.system_qty THEN 1 ELSE 0 END) AS variance_lines,
         SUM(ABS(COALESCE(l.counted_qty, l.system_qty) - l.system_qty)) AS variance_units
  FROM stocktakes s
  LEFT JOIN stocktake_lines l ON l.stocktake_id = s.id
  LEFT JOIN users cu ON cu.id = s.created_by
  LEFT JOIN users au ON au.id = s.assigned_to
  LEFT JOIN users ru ON ru.id = s.reviewed_by
`;

function mapLine(line) {
  const counted = line.counted_qty == null ? null : Number(line.counted_qty);
  return {
    id: line.id,
    bucketId: line.bucket_id,
    productId: line.product_id,
    sku: line.sku,
    name: line.name,
    location: line.location_code,
    lot: line.lot,
    expiry: line.expiry_date ? isoDate(line.expiry_date) : null,
    system: Number(line.system_qty),
    allocated: Number(line.allocated_qty),
    damaged: Number(line.damaged_qty),
    counted,
    variance: counted == null ? null : counted - Number(line.system_qty),
    status: line.status
  };
}

function mapStocktake(row, lines) {
  const mappedLines = (lines || []).map(mapLine);
  return {
    id: row.id,
    no: row.count_no,
    scope: row.scope,
    zone: row.zone || null,
    category: row.category || null,
    status: row.status,
    notes: row.notes || "",
    reviewNote: row.review_note || "",
    dueDate: row.due_date ? isoDate(row.due_date) : null,
    dueLabel: row.due_date ? formatDate(row.due_date) : null,
    assignedTo: row.assigned_to || null,
    assignedToName: row.assigned_to_name || "Unassigned",
    createdBy: row.created_by_name || "System",
    reviewedBy: row.reviewed_by_name || null,
    submitted: row.submitted_at ? relativeTime(row.submitted_at) : null,
    reviewed: row.reviewed_at ? relativeTime(row.reviewed_at) : null,
    created: relativeTime(row.created_at),
    lineCount: Number(row.line_count || mappedLines.length),
    countedCount: Number(row.counted_count || mappedLines.filter((line) => line.counted != null).length),
    varianceLines: Number(row.variance_lines || mappedLines.filter((line) => line.variance).length),
    varianceUnits: Number(row.variance_units || 0),
    lines: mappedLines
  };
}

async function stocktakeLines(stocktakeId, connection) {
  const runner = connection || { query: (sql, params) => query(sql, params).then((rows) => [rows]) };
  const [rows] = await runner.query(
    "SELECT * FROM stocktake_lines WHERE stocktake_id = ? ORDER BY location_code, sku, lot",
    [stocktakeId]
  );
  return rows;
}

async function loadStocktake(no) {
  const rows = await query(`${HEADER_SELECT} WHERE s.count_no = ? GROUP BY s.id LIMIT 1`, [no]);
  if (!rows.length) throw apiError(404, "STOCKTAKE_NOT_FOUND", "Stocktake not found.");
  const lines = await stocktakeLines(rows[0].id);
  return mapStocktake(rows[0], lines);
}

async function listStocktakesWithLines(limit) {
  const rows = await query(
    `${HEADER_SELECT} GROUP BY s.id
     ORDER BY FIELD(s.status, 'SUBMITTED', 'OPEN', 'APPROVED', 'REJECTED', 'CANCELLED'), s.created_at DESC
     LIMIT ?`,
    [Math.max(1, Math.min(100, Number(limit) || 30))]
  );
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const lines = await query(
    "SELECT * FROM stocktake_lines WHERE stocktake_id IN (?) ORDER BY location_code, sku, lot",
    [ids]
  );
  const grouped = new Map();
  lines.forEach((line) => {
    if (!grouped.has(line.stocktake_id)) grouped.set(line.stocktake_id, []);
    grouped.get(line.stocktake_id).push(line);
  });
  return rows.map((row) => mapStocktake(row, grouped.get(row.id) || []));
}

function scopeWhere(scope, zone, category, sku) {
  if (scope === "ZONE") {
    const prefix = required(zone, "Zone").toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(prefix)) throw apiError(400, "VALIDATION_ERROR", "Zone prefix is invalid.");
    return { clause: "b.location_code LIKE ?", params: [`${prefix}%`] };
  }
  if (scope === "CATEGORY") {
    return { clause: "p.category = ?", params: [required(category, "Category")] };
  }
  if (scope === "PRODUCT") {
    return { clause: "p.sku = ?", params: [required(sku, "Product")] };
  }
  return { clause: "1 = 1", params: [] };
}

async function createStocktake(payload, user) {
  const scope = String(payload.scope || "ALL").toUpperCase();
  if (SCOPES.indexOf(scope) === -1) throw apiError(400, "VALIDATION_ERROR", "Unknown stocktake scope.");
  const counts = payload.counts && typeof payload.counts === "object" ? payload.counts : null;
  const dueDate = payload.dueDate ? isoDate(payload.dueDate) : null;
  if (payload.dueDate && !dueDate) throw apiError(400, "VALIDATION_ERROR", "Due date is invalid.");
  const assignedTo = payload.assignedTo ? integer(payload.assignedTo, "Assignee", 1) : null;
  const notes = payload.notes ? String(payload.notes).slice(0, 300) : "";
  const where = scopeWhere(scope, payload.zone, payload.category, payload.sku);

  const result = await withTransaction(async (connection) => {
    if (assignedTo) {
      const [users] = await connection.query("SELECT id FROM users WHERE id = ? AND is_active = 1 LIMIT 1", [assignedTo]);
      if (!users.length) throw apiError(422, "ASSIGNEE_NOT_FOUND", "The selected assignee is not active.");
    }
    const [buckets] = await connection.query(
      `SELECT b.id AS bucket_id, b.product_id, p.sku, p.name, b.location_code, b.lot, b.expiry_date,
              b.on_hand, b.allocated, b.damaged
       FROM stock_buckets b JOIN products p ON p.id = b.product_id
       WHERE ${where.clause}
       ORDER BY b.location_code, p.sku, b.lot`,
      where.params
    );
    if (!buckets.length) {
      throw apiError(422, "NO_STOCK_LINES", "No stock buckets match this stocktake scope.");
    }
    if (counts && buckets.some((bucket) => counts[bucket.bucket_id] == null || counts[bucket.bucket_id] === "")) {
      throw apiError(422, "COUNT_REQUIRED", "Enter a counted quantity for every line.");
    }
    const [overlaps] = await connection.query(
      `SELECT DISTINCT s.count_no
       FROM stocktakes s JOIN stocktake_lines l ON l.stocktake_id = s.id
       WHERE s.status IN ('OPEN', 'SUBMITTED') AND l.bucket_id IN (?)`,
      [buckets.map((bucket) => bucket.bucket_id)]
    );
    if (overlaps.length) {
      throw apiError(409, "STOCKTAKE_OVERLAP",
        `These stock lines are already covered by ${overlaps.map((row) => row.count_no).join(", ")}. Finish or cancel that count first.`);
    }
    const countNo = await nextNumber(connection, "stocktakes", "count_no", `ST-${new Date().getFullYear()}-`, 4);
    const status = counts ? "SUBMITTED" : "OPEN";
    const [header] = await connection.query(
      `INSERT INTO stocktakes
        (count_no, scope, zone, category, status, assigned_to, created_by, notes, due_date, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${counts ? "NOW()" : "NULL"})`,
      [
        countNo, scope, payload.zone ? String(payload.zone).toUpperCase() : null,
        payload.category ? String(payload.category) : null, status,
        assignedTo, user.id, notes, dueDate
      ]
    );
    for (const bucket of buckets) {
      const counted = counts ? integer(counts[bucket.bucket_id], "Counted quantity", 0) : null;
      await connection.query(
        `INSERT INTO stocktake_lines
          (stocktake_id, bucket_id, product_id, sku, name, location_code, lot, expiry_date,
           system_qty, allocated_qty, damaged_qty, counted_qty, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          header.insertId, bucket.bucket_id, bucket.product_id, bucket.sku, bucket.name,
          bucket.location_code, bucket.lot, bucket.expiry_date || null,
          bucket.on_hand, bucket.allocated, bucket.damaged, counted,
          counted == null ? "PENDING" : "COUNTED"
        ]
      );
    }
    await recordAudit(connection, user, "STOCKTAKE_CREATED", countNo, `${buckets.length} lines · ${scope.toLowerCase()} scope`);
    await notify(
      connection,
      counts ? "Stocktake submitted" : "Stocktake planned",
      `${countNo} covers ${buckets.length} stock lines${counts ? " and is waiting for approval." : "."}`,
      "fa-clipboard-check"
    );
    return countNo;
  });
  return loadStocktake(result);
}

async function submitStocktake(no, lines, user) {
  if (!Array.isArray(lines) || !lines.length) {
    throw apiError(400, "VALIDATION_ERROR", "Provide a counted quantity for every line.");
  }
  const result = await withTransaction(async (connection) => {
    const [headers] = await connection.query("SELECT * FROM stocktakes WHERE count_no = ? FOR UPDATE", [no]);
    const header = headers[0];
    if (!header) throw apiError(404, "STOCKTAKE_NOT_FOUND", "Stocktake not found.");
    if (["APPROVED", "CANCELLED"].indexOf(header.status) !== -1) {
      throw apiError(409, "INVALID_STATE", "This stocktake is already closed.");
    }
    const dbLines = await stocktakeLines(header.id, connection);
    const submitted = new Map();
    lines.forEach((line) => {
      if (line && line.id != null) submitted.set(Number(line.id), line.counted);
    });
    for (const line of dbLines) {
      if (!submitted.has(line.id) || submitted.get(line.id) === "" || submitted.get(line.id) == null) {
        throw apiError(422, "COUNT_REQUIRED", `Enter a count for ${line.sku} at ${line.location_code}.`);
      }
      const counted = integer(submitted.get(line.id), "Counted quantity", 0);
      await connection.query(
        "UPDATE stocktake_lines SET counted_qty = ?, status = 'COUNTED' WHERE id = ?",
        [counted, line.id]
      );
    }
    await connection.query(
      `UPDATE stocktakes
       SET status = 'SUBMITTED', submitted_at = NOW(), reviewed_by = NULL, reviewed_at = NULL, review_note = NULL
       WHERE id = ?`,
      [header.id]
    );
    await recordAudit(connection, user, "STOCKTAKE_SUBMITTED", header.count_no, `${dbLines.length} lines submitted for approval`);
    await notify(connection, "Stocktake awaiting approval", `${header.count_no} is ready for a manager review.`, "fa-user-check");
    return header.count_no;
  });
  return loadStocktake(result);
}

async function approveStocktake(no, note, user) {
  const result = await withTransaction(async (connection) => {
    const [headers] = await connection.query("SELECT * FROM stocktakes WHERE count_no = ? FOR UPDATE", [no]);
    const header = headers[0];
    if (!header) throw apiError(404, "STOCKTAKE_NOT_FOUND", "Stocktake not found.");
    if (header.status !== "SUBMITTED") throw apiError(409, "INVALID_STATE", "Only submitted stocktakes can be approved.");
    const dbLines = await stocktakeLines(header.id, connection);
    if (dbLines.some((line) => line.counted_qty == null)) {
      throw apiError(422, "COUNT_REQUIRED", "Every line must be counted before approval.");
    }
    let changedLines = 0;
    let netVariance = 0;
    for (const line of dbLines) {
      const [buckets] = await connection.query("SELECT * FROM stock_buckets WHERE id = ? FOR UPDATE", [line.bucket_id]);
      const bucket = buckets[0];
      if (!bucket) throw apiError(409, "BUCKET_MISSING", `${line.sku} at ${line.location_code} no longer exists.`);
      if (
        Number(bucket.on_hand) !== Number(line.system_qty) ||
        Number(bucket.allocated) !== Number(line.allocated_qty) ||
        Number(bucket.damaged) !== Number(line.damaged_qty)
      ) {
        throw apiError(409, "STOCK_CHANGED",
          `${line.sku} at ${line.location_code} changed after this count was taken. Recount the stocktake before approving it.`);
      }
      const counted = Number(line.counted_qty);
      if (counted < Number(bucket.allocated) + Number(bucket.damaged)) {
        throw apiError(422, "COUNT_BELOW_RESERVED",
          `${line.sku} at ${line.location_code}: counted ${counted}, but ${Number(bucket.allocated) + Number(bucket.damaged)} units are allocated or damaged.`);
      }
      const delta = counted - Number(bucket.on_hand);
      if (delta !== 0) {
        await connection.query("UPDATE stock_buckets SET on_hand = ? WHERE id = ?", [counted, bucket.id]);
        await logMovement(connection, line.product_id, "CYCLE_COUNT", delta, {
          fromLocation: delta < 0 ? line.location_code : null,
          toLocation: delta > 0 ? line.location_code : null,
          lot: line.lot,
          referenceType: "STOCKTAKE",
          referenceNo: header.count_no,
          actorId: user.id,
          note: `Stocktake ${header.count_no}: system ${line.system_qty}, counted ${counted}`
        });
        changedLines += 1;
        netVariance += delta;
      }
      await connection.query("UPDATE stocktake_lines SET status = 'APPROVED' WHERE id = ?", [line.id]);
    }
    await connection.query(
      `UPDATE stocktakes SET status = 'APPROVED', reviewed_by = ?, reviewed_at = NOW(), review_note = ?
       WHERE id = ?`,
      [user.id, note ? String(note).slice(0, 300) : null, header.id]
    );
    await recordAudit(connection, user, "STOCKTAKE_APPROVED", header.count_no, `${changedLines} lines adjusted · net ${netVariance >= 0 ? "+" : ""}${netVariance} units`);
    await notify(connection, "Stocktake approved", `${header.count_no} posted ${changedLines} adjustments.`, "fa-circle-check");
    return { no: header.count_no, changedLines, netVariance };
  });
  const stocktake = await loadStocktake(result.no);
  return { ...result, status: stocktake.status, stocktake };
}

async function rejectStocktake(no, note, user) {
  const result = await withTransaction(async (connection) => {
    const [headers] = await connection.query("SELECT * FROM stocktakes WHERE count_no = ? FOR UPDATE", [no]);
    const header = headers[0];
    if (!header) throw apiError(404, "STOCKTAKE_NOT_FOUND", "Stocktake not found.");
    if (header.status !== "SUBMITTED") throw apiError(409, "INVALID_STATE", "Only submitted stocktakes can be rejected.");
    await connection.query(
      `UPDATE stocktakes SET status = 'REJECTED', reviewed_by = ?, reviewed_at = NOW(), review_note = ?
       WHERE id = ?`,
      [user.id, note ? String(note).slice(0, 300) : "Rejected after review", header.id]
    );
    await connection.query("UPDATE stocktake_lines SET status = 'REJECTED' WHERE stocktake_id = ?", [header.id]);
    await recordAudit(connection, user, "STOCKTAKE_REJECTED", header.count_no, note ? String(note).slice(0, 300) : "Rejected after review");
    await notify(connection, "Stocktake rejected", `${header.count_no} was returned for recount.`, "fa-rotate-left");
    return { no: header.count_no };
  });
  const stocktake = await loadStocktake(result.no);
  return { ...result, status: stocktake.status, stocktake };
}

async function cancelStocktake(no, user) {
  const result = await withTransaction(async (connection) => {
    const [headers] = await connection.query("SELECT * FROM stocktakes WHERE count_no = ? FOR UPDATE", [no]);
    const header = headers[0];
    if (!header) throw apiError(404, "STOCKTAKE_NOT_FOUND", "Stocktake not found.");
    if (["APPROVED", "REJECTED", "CANCELLED"].indexOf(header.status) !== -1) {
      throw apiError(409, "INVALID_STATE", "This stocktake is already closed.");
    }
    await connection.query("UPDATE stocktakes SET status = 'CANCELLED' WHERE id = ?", [header.id]);
    await recordAudit(connection, user, "STOCKTAKE_CANCELLED", header.count_no, "Stocktake cancelled");
    return { no: header.count_no };
  });
  const stocktake = await loadStocktake(result.no);
  return { ...result, status: stocktake.status, stocktake };
}

module.exports = {
  createStocktake, submitStocktake, approveStocktake, rejectStocktake,
  cancelStocktake, loadStocktake, listStocktakesWithLines
};
