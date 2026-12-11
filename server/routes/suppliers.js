"use strict";

const express = require("express");
const { query, withTransaction } = require("../db");
const { requirePermission } = require("../security");
const { apiError, required, integer, nextNumber } = require("../util");
const { recordAudit } = require("../audit");

const router = express.Router();

function mapSupplier(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    contact: row.contact_name || "",
    email: row.email || "",
    phone: row.phone || "",
    leadTimeDays: Number(row.lead_time_days),
    active: Boolean(row.active),
    openOrders: Number(row.open_orders || 0)
  };
}

router.get("/suppliers", requirePermission("inventory"), async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT s.*,
              (SELECT COUNT(*) FROM replenishment_requests r
               WHERE r.supplier_id = s.id AND r.status IN ('ORDERED','PARTIALLY_RECEIVED')) AS open_orders
       FROM suppliers s
       ORDER BY s.active DESC, s.name`
    );
    res.json({ content: rows.map(mapSupplier) });
  } catch (error) {
    next(error);
  }
});

router.post("/suppliers", requirePermission("inventory"), async (req, res, next) => {
  try {
    const name = required(req.body.name, "Supplier name").slice(0, 120);
    const contact = req.body.contact ? String(req.body.contact).slice(0, 120) : null;
    const email = req.body.email ? String(req.body.email).trim().slice(0, 190) : null;
    const phone = req.body.phone ? String(req.body.phone).trim().slice(0, 40) : null;
    const leadTimeDays = req.body.leadTimeDays == null ? 7 : integer(req.body.leadTimeDays, "Lead time", 0);
    if (leadTimeDays > 365) throw apiError(422, "VALIDATION_ERROR", "Lead time must be 365 days or fewer.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw apiError(422, "VALIDATION_ERROR", "Enter a valid supplier email address.");
    }
    const supplier = await withTransaction(async (connection) => {
      const code = await nextNumber(connection, "suppliers", "code", "SUP-", 3);
      const [result] = await connection.query(
        `INSERT INTO suppliers (code, name, contact_name, email, phone, lead_time_days)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [code, name, contact, email, phone, leadTimeDays]
      );
      await recordAudit(connection, req.user, "SUPPLIER_CREATED", code, `${name} · ${leadTimeDays} day lead time`);
      return { id: result.insertId, code };
    });
    const rows = await query("SELECT * FROM suppliers WHERE id = ? LIMIT 1", [supplier.id]);
    res.status(201).json({ ...mapSupplier(rows[0]), message: "Supplier added." });
  } catch (error) {
    next(error);
  }
});

router.patch("/suppliers/:id", requirePermission("inventory"), async (req, res, next) => {
  try {
    const id = integer(req.params.id, "Supplier", 1);
    const rows = await query("SELECT * FROM suppliers WHERE id = ? LIMIT 1", [id]);
    const current = rows[0];
    if (!current) throw apiError(404, "SUPPLIER_NOT_FOUND", "Supplier not found.");
    const name = req.body.name == null ? current.name : required(req.body.name, "Supplier name").slice(0, 120);
    const contact = req.body.contact == null ? current.contact_name : String(req.body.contact).slice(0, 120);
    const email = req.body.email == null ? current.email : String(req.body.email).trim().slice(0, 190);
    const phone = req.body.phone == null ? current.phone : String(req.body.phone).trim().slice(0, 40);
    const leadTimeDays = req.body.leadTimeDays == null ? Number(current.lead_time_days) : integer(req.body.leadTimeDays, "Lead time", 0);
    const active = typeof req.body.active === "boolean" ? req.body.active : Boolean(current.active);
    if (leadTimeDays > 365) throw apiError(422, "VALIDATION_ERROR", "Lead time must be 365 days or fewer.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw apiError(422, "VALIDATION_ERROR", "Enter a valid supplier email address.");
    }
    await withTransaction(async (connection) => {
      await connection.query(
        `UPDATE suppliers SET name = ?, contact_name = ?, email = ?, phone = ?, lead_time_days = ?, active = ?
         WHERE id = ?`,
        [name, contact || null, email || null, phone || null, leadTimeDays, active ? 1 : 0, id]
      );
      await recordAudit(connection, req.user, "SUPPLIER_UPDATED", current.code, `${name} · ${active ? "active" : "inactive"}`);
    });
    const updated = await query("SELECT * FROM suppliers WHERE id = ? LIMIT 1", [id]);
    res.json({ ...mapSupplier(updated[0]), message: "Supplier updated." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
