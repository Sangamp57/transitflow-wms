"use strict";

const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");
const express = require("express");
const config = require("./config");
const api = require("./api");
const { startTracking } = require("./tracking");

const app = express();
app.disable("x-powered-by");
app.use(function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self)");
  next();
});
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: false }));

app.use("/api/v1", api);
app.use("/uploads", express.static(config.uploadsDir, { maxAge: "1h" }));

app.use("/docs", express.static(path.join(config.projectRoot, "docs")));
app.use("/diagrams", express.static(path.join(config.projectRoot, "diagrams")));
app.get("/README.md", (req, res) => res.sendFile(path.join(config.projectRoot, "README.md")));

app.use(express.static(config.webappDir, { extensions: ["html"] }));

app.get(/^\/(?!api|uploads|docs|diagrams).*/, (req, res) => {
  res.sendFile(path.join(config.webappDir, "index.html"));
});

const server = http.createServer(app);
let secureServer = null;

server.on("error", function (error) {
  console.error("[http] Server error:", error.message);
  process.exitCode = 1;
});

function startTrackingOnce() {
  if (startTrackingOnce.started) return;
  startTrackingOnce.started = true;
  startTracking();
}

server.listen(config.port, () => {
  console.log(`Waypoint WMS running at http://localhost:${config.port}`);
  console.log(`MySQL: ${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`);
  console.log(`Live tracking simulation: ${config.tracking.enabled ? "on" : "off"} (${config.tracking.timeScale}×)`);
  startTrackingOnce();

  if (config.https.enabled && fs.existsSync(config.https.keyPath) && fs.existsSync(config.https.certPath)) {
    try {
      secureServer = https.createServer({
        key: fs.readFileSync(config.https.keyPath),
        cert: fs.readFileSync(config.https.certPath)
      }, app);
      secureServer.on("error", function (error) {
        console.error("[https] Server error:", error.message);
        secureServer = null;
      });
      secureServer.listen(config.https.port, () => {
        console.log(`HTTPS workspace: https://localhost:${config.https.port} (trust certs/transitflow-ca.crt on your phone)`);
      });
    } catch (error) {
      console.error("[https] Could not start the HTTPS listener:", error.message);
    }
  } else if (config.https.enabled) {
    console.log(`HTTPS listener skipped: run npm run https:setup to create ${path.relative(config.projectRoot, config.https.keyPath)}.`);
  }
});

function shutdown() {
  console.log("\nShutting down Waypoint WMS…");
  if (secureServer) {
    try { secureServer.close(); } catch (error) { /* already closed */ }
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
