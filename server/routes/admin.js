"use strict";

const express = require("express");
const { query, one, withTransaction } = require("../db");
const { requirePermission, hashPassword } = require("../security");
const { apiError, required, nextNumber } = require("../util");
const { recordAudit, notify } = require("../audit");
const { loadShipmentByNo } = require("../serialize");
const { broadcast, closeTrackingForUser } = require("../tracking");
const { closeForUser } = require("../events");
const { sendApprovalEmail } = require("../mailer");

const router = express.Router();

const ROLE_PERMISSIONS = {
  "Warehouse Manager": ["*"],
  "Administrator": ["*"],
  "Inbound Clerk": ["inbound", "goods", "inventory"],
  "Inventory Officer": ["inventory", "goods"],
  "Outbound Clerk": ["outbound", "shipment", "inventory"],
  "Auditor": ["reports", "audit"]
};

router.get("/users", requirePermission("admin"), async (req, res, next) => {
  try {
    const rows = await query("SELECT id, employee_code, name, email, role, title, permissions, is_active, created_at, last_login_at FROM users ORDER BY id");
    res.json({
      content: rows.map((item) => ({
        ...item,
        permissions: typeof item.permissions === "string" ? JSON.parse(item.permissions) : item.permissions,
        active: Boolean(item.is_active)
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.post("/users", requirePermission("admin"), async (req, res, next) => {
  try {
    const name = required(req.body.name, "Full name");
    const email = required(req.body.email, "Email").toLowerCase();
    const password = required(req.body.password, "Temporary password");
    const role = required(req.body.role, "Role");
    const title = req.body.title ? String(req.body.title).slice(0, 120) : "Team member";
    if (password.length < 8) throw apiError(400, "VALIDATION_ERROR", "The temporary password must be at least 8 characters.");
    const permissions = ROLE_PERMISSIONS[role];
    if (!permissions) throw apiError(400, "VALIDATION_ERROR", "Choose a valid role.");
    const existing = await one("SELECT id FROM users WHERE LOWER(email) = ?", [email]);
    if (existing) throw apiError(409, "DUPLICATE_EMAIL", "A user with that email already exists.");

    const employeeCode = await withTransaction(async (connection) => {
      const code = await nextNumber(connection, "users", "employee_code", "EMP-", 3);
      const [result] = await connection.query(
        `INSERT INTO users (employee_code, name, email, password_hash, role, title, permissions)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [code, name, email, hashPassword(password), role, title, JSON.stringify(permissions)]
      );
      await recordAudit(connection, req.user, "USER_CREATED", email, `Created ${name} with role ${role}`);
      await notify(connection, "New workspace user", `${name} (${role}) can now sign in.`, "fa-user-plus");
      return { code, id: result.insertId };
    });
    res.status(201).json({ ...employeeCode, message: "User created." });
  } catch (error) {
    next(error);
  }
});

router.post("/users/:id/approve", requirePermission("admin"), async (req, res, next) => {
  try {
    const approved = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM users WHERE id = ? FOR UPDATE", [req.params.id]);
      const user = rows[0];
      if (!user) throw apiError(404, "USER_NOT_FOUND", "User not found.");
      if (user.is_active) throw apiError(409, "ALREADY_ACTIVE", "This account is already active.");
      await connection.query("UPDATE users SET is_active = 1 WHERE id = ?", [user.id]);
      await recordAudit(connection, req.user, "USER_APPROVED", user.email, `Approved ${user.role} access for ${user.name}`);
      await notify(connection, "Account approved", `${user.name} can now sign in as ${user.role}.`, "fa-user-check");
      return { id: user.id, name: user.name, email: user.email, role: user.role };
    });
    const emailSent = await sendApprovalEmail(approved);
    res.json({ ...approved, emailSent, message: "Account approved. The user can now sign in." });
  } catch (error) {
    next(error);
  }
});

router.patch("/users/:id", requirePermission("admin"), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw apiError(400, "VALIDATION_ERROR", "Invalid user.");
    const role = req.body.role == null ? null : String(req.body.role);
    const active = typeof req.body.active === "boolean" ? req.body.active : null;
    const password = req.body.password == null ? "" : String(req.body.password);
    if (role && !ROLE_PERMISSIONS[role]) throw apiError(400, "VALIDATION_ERROR", "Choose a valid role.");
    if (password && password.length < 8) throw apiError(400, "VALIDATION_ERROR", "The temporary password must be at least 8 characters.");

    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query("SELECT * FROM users WHERE id = ? FOR UPDATE", [id]);
      const user = rows[0];
      if (!user) throw apiError(404, "USER_NOT_FOUND", "User not found.");
      if (user.id === req.user.id && (role || active !== null)) {
        throw apiError(409, "SELF_MANAGE", "Use the profile menu to change your own password; another administrator must change your role or status.");
      }
      const nextRole = role || user.role;
      const nextActive = active === null ? Boolean(user.is_active) : active;
      const permissions = role ? ROLE_PERMISSIONS[role] : user.permissions;
      await connection.query(
        "UPDATE users SET role = ?, permissions = ?, is_active = ? WHERE id = ?",
        [nextRole, typeof permissions === "string" ? permissions : JSON.stringify(permissions), nextActive ? 1 : 0, user.id]
      );
      if (!nextActive || password) {
        await connection.query("DELETE FROM sessions WHERE user_id = ?", [user.id]);
      }
      if (password) {
        await connection.query("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(password), user.id]);
      }
      await recordAudit(
        connection, req.user, password ? "USER_PASSWORD_RESET" : "USER_UPDATED", user.email,
        password ? `Reset temporary password for ${user.name}` : `Updated ${user.name} to ${nextRole} (${nextActive ? "active" : "disabled"})`
      );
      await notify(connection, password ? "Account password reset" : "Account updated", `${user.name} · ${nextRole} · ${nextActive ? "active" : "disabled"}.`, "fa-user-gear");
      return { id: user.id, name: user.name, email: user.email, role: nextRole, active: nextActive, activated: nextActive && !user.is_active };
    });
    if (!result.active || password) {
      closeForUser(result.id);
      closeTrackingForUser(result.id);
    }
    const emailSent = result.activated ? await sendApprovalEmail(result) : false;
    res.json({ ...result, emailSent, message: "User updated." });
  } catch (error) {
    next(error);
  }
});

router.patch("/settings/:key", requirePermission("admin"), async (req, res, next) => {
  try {
    const key = String(req.params.key).toLowerCase();
    const allowed = ["carrier_webhooks", "low_stock_alerts", "nightly_backups"];
    if (!allowed.includes(key)) throw apiError(400, "VALIDATION_ERROR", "Unknown setting.");
    const value = typeof req.body.value === "boolean" ? String(req.body.value) : String(req.body.value || "").toLowerCase();
    if (!["true", "false"].includes(value)) throw apiError(400, "VALIDATION_ERROR", "Setting value must be true or false.");
    await withTransaction(async (connection) => {
      await connection.query(
        `INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [key, value]
      );
      await recordAudit(connection, req.user, "SETTING_UPDATED", key, `Set ${key} to ${value}`);
    });
    res.json({ key, value: value === "true", message: "Setting saved." });
  } catch (error) {
    next(error);
  }
});

router.post("/notifications/read-all", async (req, res, next) => {
  try {
    await query("UPDATE notifications SET is_read = 1 WHERE user_id IS NULL OR user_id = ?", [req.user.id]);
    res.json({ message: "All notifications marked as read." });
  } catch (error) {
    next(error);
  }
});

router.post("/notifications/:id/read", async (req, res, next) => {
  try {
    await query("UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id IS NULL OR user_id = ?)", [req.params.id, req.user.id]);
    res.json({ message: "Notification read." });
  } catch (error) {
    next(error);
  }
});

router.post("/exceptions/:id/resolve", requirePermission("shipment"), async (req, res, next) => {
  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.query(
        `SELECT e.*, s.shipment_no, s.status AS shipment_status FROM shipment_exceptions e
         JOIN shipments s ON s.id = e.shipment_id WHERE e.id = ? FOR UPDATE`,
        [req.params.id]
      );
      const exception = rows[0];
      if (!exception) throw apiError(404, "EXCEPTION_NOT_FOUND", "Exception not found.");
      if (exception.status === "RESOLVED") throw apiError(409, "ALREADY_RESOLVED", "This exception is already resolved.");
      await connection.query("UPDATE shipment_exceptions SET status = 'RESOLVED', resolved_at = NOW() WHERE id = ?", [exception.id]);
      const [open] = await connection.query(
        "SELECT COUNT(*) AS count FROM shipment_exceptions WHERE shipment_id = ? AND status <> 'RESOLVED'",
        [exception.shipment_id]
      );
      if (Number(open[0].count) === 0 && ["EXCEPTION", "IN_TRANSIT", "PICKED_UP"].includes(exception.shipment_status)) {
        await connection.query(
          "UPDATE shipments SET status = 'IN_TRANSIT', tracking_mode = 'SIMULATION' WHERE id = ?",
          [exception.shipment_id]
        );
        await connection.query(
          `INSERT INTO shipment_events (shipment_id, status, title, description, location_name, source, done)
           VALUES (?, 'IN_TRANSIT', 'Exception resolved', 'Shipment released back to the carrier network', ?, 'SYSTEM', 1)`,
          [exception.shipment_id, exception.shipment_no]
        );
      }
      await recordAudit(connection, req.user, "EXCEPTION_RESOLVED", exception.shipment_no, `Resolved ${exception.type} exception`);
      await notify(connection, "Exception resolved", `${exception.shipment_no} · ${exception.type} was closed.`, "fa-circle-check");
      return { shipmentNo: exception.shipment_no };
    });
    res.json({ ...result, message: "Exception resolved." });
    setTimeout(async () => {
      try {
        const shipment = await loadShipmentByNo(result.shipmentNo);
        if (shipment) broadcast({ type: "positions", shipments: [shipment] });
      } catch (error) { /* non-critical */ }
    }, 100);
  } catch (error) {
    next(error);
  }
});

router.get("/audit-logs", requirePermission("audit"), async (req, res, next) => {
  try {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const rows = await query("SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT ?", [limit]);
    res.json({ content: rows });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
