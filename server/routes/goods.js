"use strict";

const express = require("express");
const { query, one, withTransaction } = require("../db");
const { requirePermission } = require("../security");
const { apiError, required, integer, numberOr, isoDate } = require("../util");
const { recordAudit, notify, logMovement } = require("../audit");

const router = express.Router();

router.get("/goods/products", requirePermission("goods"), async (req, res, next) => {
  try {
    const rows = await query("SELECT * FROM products ORDER BY sku");
    res.json({ content: rows });
  } catch (error) {
    next(error);
  }
});

router.post("/goods/products", requirePermission("goods"), async (req, res, next) => {
  try {
    const sku = required(req.body.sku, "SKU").toUpperCase();
    const name = required(req.body.name, "Product name");
    const category = required(req.body.category, "Category");
    const barcode = req.body.barcode ? String(req.body.barcode).slice(0, 60) : null;
    const reorder = integer(req.body.reorder, "Reorder level", 0);
    const unitCost = Math.max(0, numberOr(req.body.unitCost, 0));
    const opening = integer(req.body.onHand || 0, "Opening quantity", 0);
    const location = req.body.location ? String(req.body.location).toUpperCase() : "STO-A-01-01";
    const expiry = req.body.expiry ? isoDate(req.body.expiry) : null;
    const lot = req.body.lot ? String(req.body.lot).slice(0, 60) : `LOT-NEW-${String(Date.now()).slice(-5)}`;

    const existing = await one("SELECT id FROM products WHERE sku = ? LIMIT 1", [sku]);
    if (existing) throw apiError(409, "DUPLICATE_SKU", "A product with that SKU already exists.");

    const productId = await withTransaction(async (connection) => {
      const [result] = await connection.query(
        `INSERT INTO products (sku, name, category, barcode, reorder_level, unit_cost)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [sku, name, category, barcode, reorder, unitCost]
      );
      if (opening > 0) {
        await connection.query(
          `INSERT INTO stock_buckets (product_id, location_code, lot, on_hand, allocated, damaged, expiry_date)
           VALUES (?, ?, ?, ?, 0, 0, ?)`,
          [result.insertId, location, lot, opening, expiry]
        );
        await logMovement(connection, result.insertId, "OPENING_BALANCE", opening, {
          toLocation: location, lot, referenceType: "PRODUCT", referenceNo: sku,
          actorId: req.user.id, note: "Opening stock for new product"
        });
      }
      await recordAudit(connection, req.user, "PRODUCT_CREATED", sku, `Created product ${name}${opening > 0 ? ` with ${opening} opening units` : ""}`);
      await notify(connection, "New product registered", `${name} (${sku}) was added to the catalogue.`, "fa-cube");
      return result.insertId;
    });

    res.status(201).json({ id: productId, sku, message: "Product created." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
