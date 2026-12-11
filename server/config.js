"use strict";

const path = require("path");
const dotenv = require("dotenv");

const projectRoot = path.resolve(__dirname, "..");
dotenv.config({ path: path.join(projectRoot, ".env"), quiet: true });

function integer(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

module.exports = {
  projectRoot,
  webappDir: path.join(projectRoot, "webapp"),
  uploadsDir: path.join(__dirname, "uploads"),
  port: integer(process.env.PORT, 3000),
  db: {
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: integer(process.env.MYSQL_PORT, 3307),
    user: process.env.MYSQL_USER || "transitflow",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "transitflow",
    connectionLimit: integer(process.env.MYSQL_POOL_SIZE, 10)
  },
  sessionHours: integer(process.env.SESSION_HOURS, 24),
  https: {
    enabled: process.env.HTTPS_ENABLED !== "false",
    port: integer(process.env.HTTPS_PORT, 3443),
    keyPath: process.env.HTTPS_KEY || path.join(projectRoot, "certs", "dev-key.pem"),
    certPath: process.env.HTTPS_CERT || path.join(projectRoot, "certs", "dev-cert.pem")
  },
  tracking: {
    tickMs: integer(process.env.TRACKING_TICK_MS, 3000),
    timeScale: Number(process.env.TRACKING_TIME_SCALE || 3),
    defaultSpeed: Number(process.env.TRACKING_SPEED_KMH || 68),
    enabled: process.env.TRACKING_SIMULATION !== "false"
  },
  carrierApiKey: process.env.CARRIER_API_KEY || "",
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: integer(process.env.SMTP_PORT, 587),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || "",
    password: process.env.SMTP_PASSWORD || "",
    from: process.env.SMTP_FROM || "Waypoint WMS <no-reply@transitflow.local>"
  }
};
