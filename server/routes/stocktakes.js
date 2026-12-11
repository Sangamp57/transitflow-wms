"use strict";

const express = require("express");
const { requirePermission } = require("../security");
const {
  createStocktake, submitStocktake, approveStocktake, rejectStocktake,
  cancelStocktake, loadStocktake, listStocktakesWithLines
} = require("../stocktakes");

const router = express.Router();

router.get("/inventory/stocktakes", requirePermission("inventory"), async (req, res, next) => {
  try {
    res.json({ content: await listStocktakesWithLines(50) });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory/stocktakes/:no", requirePermission("inventory"), async (req, res, next) => {
  try {
    res.json(await loadStocktake(req.params.no));
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/stocktakes", requirePermission("inventory"), async (req, res, next) => {
  try {
    const stocktake = await createStocktake(req.body, req.user);
    res.status(201).json({
      ...stocktake,
      message: stocktake.status === "SUBMITTED"
        ? "Stocktake submitted for approval."
        : "Stocktake planned. Start counting when the team is ready."
    });
  } catch (error) {
    next(error);
  }
});

router.put("/inventory/stocktakes/:no/count", requirePermission("inventory"), async (req, res, next) => {
  try {
    const stocktake = await submitStocktake(req.params.no, req.body.lines, req.user);
    res.json({ ...stocktake, message: "Count submitted for approval." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/stocktakes/:no/approve", requirePermission("admin"), async (req, res, next) => {
  try {
    const result = await approveStocktake(req.params.no, req.body.note, req.user);
    res.json({ ...result, message: "Stocktake approved and stock adjusted." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/stocktakes/:no/reject", requirePermission("admin"), async (req, res, next) => {
  try {
    const result = await rejectStocktake(req.params.no, req.body.note, req.user);
    res.json({ ...result, message: "Stocktake rejected for recount." });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/stocktakes/:no/cancel", requirePermission("inventory"), async (req, res, next) => {
  try {
    const result = await cancelStocktake(req.params.no, req.user);
    res.json({ ...result, message: "Stocktake cancelled." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
