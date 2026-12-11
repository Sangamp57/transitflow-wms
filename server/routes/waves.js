"use strict";

const express = require("express");
const { requirePermission } = require("../security");
const {
  listWavesWithDetails, loadWave, createWave, startWave, packWave, cancelWave
} = require("../waves");

const router = express.Router();

router.get("/outbound/waves", requirePermission("outbound"), async (req, res, next) => {
  try {
    res.json({ content: await listWavesWithDetails(40) });
  } catch (error) {
    next(error);
  }
});

router.get("/outbound/waves/:no", requirePermission("outbound"), async (req, res, next) => {
  try {
    res.json(await loadWave(req.params.no));
  } catch (error) {
    next(error);
  }
});

router.post("/outbound/waves", requirePermission("outbound"), async (req, res, next) => {
  try {
    const wave = await createWave(req.body, req.user);
    res.status(201).json({ ...wave, message: "Pick wave created." });
  } catch (error) {
    next(error);
  }
});

router.post("/outbound/waves/:no/start", requirePermission("outbound"), async (req, res, next) => {
  try {
    const wave = await startWave(req.params.no, req.user);
    res.json({ ...wave, message: "Wave picking started." });
  } catch (error) {
    next(error);
  }
});

router.post("/outbound/waves/:no/pack", requirePermission("outbound"), async (req, res, next) => {
  try {
    const wave = await packWave(req.params.no, req.body, req.user);
    res.json({ ...wave, message: "Wave packed and ready for dispatch." });
  } catch (error) {
    next(error);
  }
});

router.post("/outbound/waves/:no/cancel", requirePermission("outbound"), async (req, res, next) => {
  try {
    const wave = await cancelWave(req.params.no, req.user);
    res.json({ ...wave, message: "Wave cancelled." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
