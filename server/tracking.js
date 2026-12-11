"use strict";

const config = require("./config");
const { query, one, withTransaction, parseJson } = require("./db");
const { loadShipmentByNo } = require("./serialize");
const { interpolate, nearestProgress, ORIGIN, routeWithDistances } = require("./geo");
const { apiError, numberOr, round, formatDateTime } = require("./util");

const clients = new Set();
let timer = null;
let advancing = false;

const STATUS_TITLES = {
  CREATED: ["Shipment created", "Shipment is ready for carrier collection"],
  PICKED_UP: ["Picked up", "Package collected by the carrier"],
  IN_TRANSIT: ["In transit", "Shipment is moving through the carrier network"],
  OUT_FOR_DELIVERY: ["Out for delivery", "Courier is on the final delivery leg"],
  DELIVERED: ["Delivered", "Delivered to recipient — proof captured"],
  EXCEPTION: ["Exception reported", "Carrier reported an exception"]
};

function addClient(res, user, token) {
  const client = { res, user, token: token || "", connectedAt: new Date() };
  clients.add(client);
  res.write(`event: ready\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);
  return client;
}

function removeClient(client) {
  clients.delete(client);
}

function closeClients(predicate) {
  for (const client of Array.from(clients)) {
    if (!predicate(client)) continue;
    clients.delete(client);
    try { client.res.end(); } catch (error) { /* already closed */ }
  }
}

function closeTrackingForToken(token) {
  if (!token) return;
  closeClients(function (client) { return client.token === token; });
}

function closeTrackingForUser(userId) {
  closeClients(function (client) { return client.user && client.user.id === userId; });
}

function broadcast(payload) {
  const message = `event: tracking\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    try {
      client.res.write(message);
    } catch (error) {
      removeClient(client);
    }
  }
}

function heartbeat() {
  const message = `: heartbeat ${Date.now()}\n\n`;
  for (const client of Array.from(clients)) {
    try { client.res.write(message); } catch (error) { removeClient(client); }
  }
}

function statusForProgress(progress) {
  if (progress < 0.01) return "CREATED";
  if (progress < 0.08) return "PICKED_UP";
  if (progress < 0.82) return "IN_TRANSIT";
  if (progress < 0.995) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}

async function addMilestone(client, shipment, status, source, location, description) {
  if (status === "CREATED") return;
  const [existing] = await client.query(
    "SELECT id FROM shipment_events WHERE shipment_id = ? AND status = ? LIMIT 1",
    [shipment.id, status]
  );
  if (existing.length) return;
  const [title, fallbackDescription] = STATUS_TITLES[status] || [status, description || ""];
  await client.query(
    `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source, done)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [shipment.id, status, title, description || fallbackDescription, location || shipment.destination_city, source]
  );
}

function etaFor(distanceRemaining, speed, timeScale) {
  const effective = Math.max(15, speed) * (timeScale || 1);
  const hours = Math.max(0.01, distanceRemaining / effective);
  return new Date(Date.now() + hours * 3600000);
}

function routeFromRow(row) {
  return parseJson(row.route_json, []);
}

async function latestPosition(shipmentId) {
  return one(
    `SELECT latitude, longitude, speed_kmh, heading, source, recorded_at
     FROM shipment_positions WHERE shipment_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1`,
    [shipmentId]
  );
}

async function recordPing(no, payload, source) {
  const lat = Number(payload.lat);
  const lng = Number(payload.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw apiError(400, "VALIDATION_ERROR", "A valid latitude and longitude are required.");
  }
  const mode = source === "DEVICE" ? "DEVICE" : "CARRIER";
  const shipment = await one("SELECT * FROM shipments WHERE shipment_no = ? LIMIT 1", [no]);
  if (!shipment) throw apiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
  if (shipment.status === "DELIVERED") {
    throw apiError(409, "SHIPMENT_DELIVERED", "This shipment has already been delivered.");
  }

  const route = routeFromRow(shipment);
  const progressData = nearestProgress(route, { lat, lng });
  const progress = progressData.progress;
  const speed = Math.max(0, numberOr(payload.speed, 0));
  const heading = numberOr(payload.heading, interpolate(route, progress).heading);
  const newStatus = shipment.status === "EXCEPTION" ? "EXCEPTION" : statusForProgress(progress);
  const delivered = newStatus === "DELIVERED";
  const remaining = Number(shipment.distance_km) * (1 - progress);
  const effectiveSpeed = speed || config.tracking.defaultSpeed;

  await withTransaction(async (connection) => {
    await connection.query(
      `UPDATE shipments SET current_latitude = ?, current_longitude = ?, speed_kmh = ?, heading = ?,
        progress = ?, tracking_mode = ?, last_ping_at = NOW(3), eta = ?, status = ?,
        delivered_at = ${delivered ? "COALESCE(delivered_at, NOW())" : "delivered_at"}
       WHERE id = ?`,
      [
        lat, lng, round(speed, 1), round(heading, 1), progress, mode,
        etaFor(remaining, effectiveSpeed, config.tracking.timeScale), newStatus, shipment.id
      ]
    );
    await connection.query(
      `INSERT INTO shipment_positions (shipment_id, latitude, longitude, speed_kmh, heading, source)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [shipment.id, lat, lng, round(speed, 1), round(heading, 1), mode === "DEVICE" ? "DEVICE" : "CARRIER"]
    );
    if (newStatus !== shipment.status) {
      if (delivered) {
        await addMilestone(connection, shipment, "DELIVERED", mode === "DEVICE" ? "DEVICE" : "CARRIER_API", shipment.destination_city, payload.note || undefined);
      } else {
        const position = interpolate(route, progress);
        await addMilestone(connection, shipment, newStatus, mode === "DEVICE" ? "DEVICE" : "CARRIER_API", position.segmentName, payload.note || undefined);
      }
    } else if (payload.note) {
      await connection.query(
        `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source, done)
         VALUES (?, ?, 'GPS update', ?, ?, ?, 1)`,
        [shipment.id, shipment.status, payload.note, payload.location || shipment.destination_city, mode === "DEVICE" ? "DEVICE" : "CARRIER_API"]
      );
    }
  });

  const updated = await loadShipmentByNo(no);
  broadcast({ type: "positions", shipments: [updated] });
  return updated;
}

async function advanceShipment(row) {
  const route = routeFromRow(row);
  if (!route.length || Number(row.distance_km) <= 0) return null;
  const currentProgress = Number(row.progress);
  if (currentProgress >= 0.999) return null;
  const speed = Math.max(20, config.tracking.defaultSpeed + (Math.random() * 12 - 6));
  const tickHours = config.tracking.tickMs / 3600000;
  const progressStep = (speed * tickHours * config.tracking.timeScale) / Number(row.distance_km);
  const progress = Math.min(1, currentProgress + progressStep);
  const position = interpolate(route, progress);
  const newStatus = statusForProgress(progress);
  const delivered = newStatus === "DELIVERED";
  const remaining = Number(row.distance_km) * (1 - progress);

  await withTransaction(async (connection) => {
    await connection.query(
      `UPDATE shipments SET current_latitude = ?, current_longitude = ?, speed_kmh = ?, heading = ?,
        progress = ?, last_ping_at = NOW(3), eta = ?, status = ?,
        tracking_mode = ${delivered ? "'OFF'" : "'SIMULATION'"},
        delivered_at = ${delivered ? "COALESCE(delivered_at, NOW())" : "delivered_at"}
       WHERE id = ?`,
      [
        position.lat, position.lng, round(speed, 1), position.heading, progress,
        etaFor(remaining, speed, config.tracking.timeScale), delivered ? "DELIVERED" : newStatus, row.id
      ]
    );
    await connection.query(
      `INSERT INTO shipment_positions (shipment_id, latitude, longitude, speed_kmh, heading, source)
       VALUES (?, ?, ?, ?, ?, 'SIMULATOR')`,
      [row.id, position.lat, position.lng, round(speed, 1), position.heading]
    );
    if (newStatus !== row.status) {
      await addMilestone(
        connection, row, newStatus, "CARRIER_API", position.segmentName,
        delivered ? "Delivered to recipient — POD available" : undefined
      );
    }
  });
  return loadShipmentByNo(row.shipment_no);
}

async function tick() {
  if (!config.tracking.enabled || advancing) return;
  advancing = true;
  try {
    const rows = await query(
      `SELECT * FROM shipments
       WHERE tracking_mode = 'SIMULATION'
         AND status IN ('CREATED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY')
       ORDER BY id`
    );
    const updates = [];
    for (const row of rows) {
      try {
        const updated = await advanceShipment(row);
        if (updated) updates.push(updated);
      } catch (error) {
        console.error("[tracking] advance failed", row.shipment_no, error.message);
      }
    }
    if (updates.length) broadcast({ type: "positions", shipments: updates });
  } finally {
    advancing = false;
  }
}

function startTracking() {
  if (timer || !config.tracking.enabled) return;
  timer = setInterval(tick, config.tracking.tickMs);
  const heartbeatTimer = setInterval(heartbeat, 20000);
  if (heartbeatTimer.unref) heartbeatTimer.unref();
  if (timer.unref) timer.unref();
}

function stopTracking() {
  if (timer) clearInterval(timer);
  timer = null;
}

async function setTrackingMode(no, mode, actor) {
  if (!["SIMULATION", "DEVICE", "OFF"].includes(mode)) {
    throw apiError(400, "VALIDATION_ERROR", "Tracking mode must be SIMULATION, DEVICE or OFF.");
  }
  const shipment = await one("SELECT * FROM shipments WHERE shipment_no = ? LIMIT 1", [no]);
  if (!shipment) throw apiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
  await withTransaction(async (connection) => {
    await connection.query("UPDATE shipments SET tracking_mode = ? WHERE id = ?", [mode, shipment.id]);
    if (mode === "DEVICE") {
      const [existing] = await connection.query(
        "SELECT id FROM shipment_events WHERE shipment_id = ? AND status = 'GPS_SHARING' AND event_time > DATE_SUB(NOW(), INTERVAL 1 HOUR) LIMIT 1",
        [shipment.id]
      );
      if (!existing.length) {
        await connection.query(
          `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source, done)
           VALUES (?, 'GPS_SHARING', 'Live GPS enabled', ?, ?, 'DEVICE', 1)`,
          [shipment.id, `Device GPS sharing started by ${actor && actor.name ? actor.name : "courier"}`, "Courier device"]
        );
      }
    } else if (mode === "OFF") {
      await connection.query(
        "UPDATE shipments SET speed_kmh = 0 WHERE id = ?",
        [shipment.id]
      );
    }
  });
  const updated = await loadShipmentByNo(no);
  broadcast({ type: "positions", shipments: [updated] });
  return updated;
}

async function shipmentTrack(no) {
  const shipment = await loadShipmentByNo(no);
  if (!shipment) throw apiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
  return shipment;
}

function routeStats(route) {
  return routeWithDistances(route);
}

module.exports = {
  addClient, removeClient, closeTrackingForToken, closeTrackingForUser,
  broadcast, startTracking, stopTracking,
  recordPing, setTrackingMode, shipmentTrack, tick, routeStats,
  latestPosition, ORIGIN, formatDateTime
};
