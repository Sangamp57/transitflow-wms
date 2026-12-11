"use strict";

const express = require("express");
const config = require("./config");
const { query, one } = require("./db");
const { authenticate } = require("./security");
const { apiError } = require("./util");
const { loadShipmentByNo } = require("./serialize");
const { recordPing } = require("./tracking");

const authRoutes = require("./routes/auth");
const bootstrapRoutes = require("./routes/bootstrap");
const inboundRoutes = require("./routes/inbound");
const goodsRoutes = require("./routes/goods");
const supplierRoutes = require("./routes/suppliers");
const inventoryRoutes = require("./routes/inventory");
const stocktakeRoutes = require("./routes/stocktakes");
const outboundRoutes = require("./routes/outbound");
const waveRoutes = require("./routes/waves");
const trackingRoutes = require("./routes/tracking");
const adminRoutes = require("./routes/admin");
const reportRoutes = require("./routes/reports");
const eventRoutes = require("./routes/events");

const router = express.Router();

router.get("/health", async (req, res) => {
  const started = Date.now();
  const database = await one("SELECT VERSION() AS version");
  res.json({
    status: "ok",
    database: database.version,
    latencyMs: Date.now() - started,
    trackingSimulation: config.tracking.enabled,
    time: new Date().toISOString()
  });
});

router.get("/public/track/:tracking", async (req, res, next) => {
  try {
    const row = await one("SELECT shipment_no FROM shipments WHERE tracking_no = ? LIMIT 1", [req.params.tracking]);
    if (!row) throw apiError(404, "SHIPMENT_NOT_FOUND", "No shipment matches that tracking number.");
    const shipment = await loadShipmentByNo(row.shipment_no);
    res.json({
      shipment: {
        no: shipment.no,
        carrier: shipment.carrier,
        tracking: shipment.tracking,
        status: shipment.status,
        eta: shipment.eta,
        delivered: shipment.delivered,
        destinationCity: shipment.destinationCity,
        progress: shipment.progress,
        speed: shipment.speed,
        lastPing: shipment.lastPing,
        current: shipment.current,
        route: shipment.route,
        distanceKm: shipment.distanceKm,
        remainingKm: shipment.remainingKm,
        events: shipment.events
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/carrier/webhook/:shipmentNo", async (req, res, next) => {
  try {
    const key = req.get("x-carrier-key") || req.query.key || "";
    if (!config.carrierApiKey || key !== config.carrierApiKey) {
      throw apiError(401, "INVALID_CARRIER_KEY", "A valid X-Carrier-Key header is required.");
    }
    const shipment = await recordPing(req.params.shipmentNo, req.body, "CARRIER");
    res.json({ shipment: { no: shipment.no, status: shipment.status, progress: shipment.progress, current: shipment.current } });
  } catch (error) {
    next(error);
  }
});

router.use("/auth", authRoutes);
router.use(authenticate);
router.use(eventRoutes);
router.use(bootstrapRoutes);
router.use(inboundRoutes);
router.use(goodsRoutes);
router.use(supplierRoutes);
router.use(inventoryRoutes);
router.use(stocktakeRoutes);
router.use(outboundRoutes);
router.use(waveRoutes);
router.use(trackingRoutes);
router.use(adminRoutes);
router.use(reportRoutes);

router.use((req, res) => {
  res.status(404).json({ status: 404, code: "NOT_FOUND", message: "API route not found." });
});

router.use((error, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({
    status,
    code: error.code || "INTERNAL_ERROR",
    message: status >= 500 ? "An unexpected error occurred. Please try again." : error.message,
    details: error.details || undefined,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
