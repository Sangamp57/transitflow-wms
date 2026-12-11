"use strict";

const express = require("express");
const { addClient, removeClient } = require("../events");

const router = express.Router();

router.get("/events/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const client = addClient(res, req.user, req.token);
  const close = function () {
    removeClient(client);
    try { res.end(); } catch (error) { /* already closed */ }
  };
  req.on("close", close);
  req.on("aborted", close);
});

module.exports = router;
