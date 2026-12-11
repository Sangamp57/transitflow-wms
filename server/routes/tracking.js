"use strict";

const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const config = require("../config");
const { query, one } = require("../db");
const { requirePermission } = require("../security");
const { apiError, required } = require("../util");
const { recordAudit } = require("../audit");
const { broadcastNotification } = require("../events");
const { loadShipmentByNo } = require("../serialize");
const { addClient, removeClient, recordPing, setTrackingMode, broadcast } = require("../tracking");

const router = express.Router();

const ALLOWED_STATUSES = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "EXCEPTION", "RETURNED"];

router.use("/tracking/stream", requirePermission("shipment"));
router.get("/tracking/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const client = addClient(res, req.user, req.token);
  const close = () => { removeClient(client); res.end(); };
  req.on("close", close);
  req.on("aborted", close);
});

router.get("/shipments", requirePermission("shipment"), async (req, res, next) => {
  try {
    const rows = await query("SELECT shipment_no FROM shipments ORDER BY created_at DESC");
    res.json({ content: rows.map((row) => row.shipment_no) });
  } catch (error) {
    next(error);
  }
});

router.get("/shipments/:no/track", requirePermission("shipment"), async (req, res, next) => {
  try {
    const shipment = await loadShipmentByNo(req.params.no);
    if (!shipment) throw apiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
    res.json({ shipment });
  } catch (error) {
    next(error);
  }
});

router.post("/shipments/:no/gps/ping", requirePermission("shipment"), async (req, res, next) => {
  try {
    const shipment = await recordPing(req.params.no, req.body, "DEVICE");
    res.json({ shipment, message: "Live position received." });
  } catch (error) {
    next(error);
  }
});

router.post("/shipments/:no/gps/mode", requirePermission("shipment"), async (req, res, next) => {
  try {
    const mode = required(req.body.mode, "Mode").toUpperCase();
    const shipment = await setTrackingMode(req.params.no, mode, req.user);
    await recordAudit({ query: query }, req.user, "TRACKING_MODE", req.params.no, `Live tracking mode set to ${mode}`);
    res.json({ shipment, message: `Tracking mode set to ${mode}.` });
  } catch (error) {
    next(error);
  }
});

router.post("/shipments/:no/events", requirePermission("shipment"), async (req, res, next) => {
  try {
    const status = required(req.body.status, "Status").toUpperCase();
    if (!ALLOWED_STATUSES.includes(status)) throw apiError(400, "VALIDATION_ERROR", "Unknown shipment status.");
    const location = req.body.location ? String(req.body.location).slice(0, 150) : "Transit hub";
    const description = required(req.body.description, "Description");
    const shipment = await one("SELECT * FROM shipments WHERE shipment_no = ? LIMIT 1", [req.params.no]);
    if (!shipment) throw apiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
    const title = status.replace(/_/g, " ").toLowerCase().replace(/^\w/, (char) => char.toUpperCase());
    await query(
      `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source, done)
       VALUES (?, ?, ?, ?, ?, 'MANUAL', 1)`,
      [shipment.id, status, title, description, location]
    );
    const delivered = status === "DELIVERED";
    await query(
      `UPDATE shipments SET status = ?, delivered_at = ${delivered ? "COALESCE(delivered_at, NOW())" : "delivered_at"},
        tracking_mode = ${delivered || status === "EXCEPTION" || status === "RETURNED" ? "'OFF'" : "tracking_mode"}
       WHERE id = ?`,
      [status, shipment.id]
    );
    await query(
      "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (?, ?, 'TRACKING_EVENT', ?, ?)",
      [req.user.id, req.user.name, shipment.shipment_no, `Added manual event ${status}`]
    );
    const notification = await query(
      "INSERT INTO notifications (title, message, icon) VALUES (?, ?, ?)",
      [`${shipment.shipment_no} ${status.replace(/_/g, " ").toLowerCase()}`, description, "fa-location-dot"]
    );
    broadcastNotification({
      id: notification.insertId,
      title: `${shipment.shipment_no} ${status.replace(/_/g, " ").toLowerCase()}`,
      message: description,
      icon: "fa-location-dot"
    });
    const updated = await loadShipmentByNo(shipment.shipment_no);
    broadcast({ type: "positions", shipments: [updated] });
    res.json({ shipment: updated, message: "Tracking event added." });
  } catch (error) {
    next(error);
  }
});

router.post("/shipments/:no/pod", requirePermission("shipment"), async (req, res, next) => {
  try {
    const dataUrl = required(req.body.dataUrl, "Proof of delivery image");
    const match = /^data:(image\/(png|jpe?g|webp));base64,(.+)$/.exec(dataUrl);
    if (!match) throw apiError(400, "VALIDATION_ERROR", "Upload a PNG, JPG or WebP image.");
    const buffer = Buffer.from(match[3], "base64");
    if (!buffer.length || buffer.length > 3 * 1024 * 1024) {
      throw apiError(400, "VALIDATION_ERROR", "The proof image must be smaller than 3 MB.");
    }
    const shipment = await one("SELECT * FROM shipments WHERE shipment_no = ? LIMIT 1", [req.params.no]);
    if (!shipment) throw apiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    const extension = match[2] === "jpeg" ? "jpg" : match[2];
    const fileName = `pod-${shipment.shipment_no}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}.${extension}`;
    fs.writeFileSync(path.join(config.uploadsDir, fileName), buffer);
    const url = `/uploads/${fileName}`;
    await query("UPDATE shipments SET pod_url = ? WHERE id = ?", [url, shipment.id]);
    await query(
      `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source, done)
       VALUES (?, 'POD', 'Proof of delivery uploaded', ?, ?, 'MANUAL', 1)`,
      [shipment.id, `Signed proof captured by ${req.user.name}`, shipment.destination_city]
    );
    await query(
      "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (?, ?, 'POD_UPLOADED', ?, ?)",
      [req.user.id, req.user.name, shipment.shipment_no, "Uploaded proof of delivery"]
    );
    const updated = await loadShipmentByNo(shipment.shipment_no);
    broadcast({ type: "positions", shipments: [updated] });
    res.status(201).json({ shipment: updated, url, message: "Proof of delivery uploaded." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
