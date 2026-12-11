"use strict";

const crypto = require("crypto");
const express = require("express");
const { one, query, withTransaction } = require("../db");
const {
  authenticate, createSession, destroySession, publicUser,
  verifyPassword, permissionsOf, hashPassword
} = require("../security");
const config = require("../config");
const { apiError, required, nextNumber } = require("../util");
const { notify } = require("../audit");
const { loginGuard, registerGuard, recordLoginFailure, clearLoginFailures } = require("../rate-limit");
const { closeForToken, closeForUser } = require("../events");
const { closeTrackingForToken, closeTrackingForUser } = require("../tracking");

const router = express.Router();

const SELF_SERVICE_ROLES = {
  "Inbound Clerk": ["inbound", "goods", "inventory"],
  "Inventory Officer": ["inventory", "goods"],
  "Outbound Clerk": ["outbound", "shipment", "inventory"],
  "Auditor": ["reports", "audit"]
};

router.post("/register", registerGuard, async (req, res, next) => {
  try {
    const name = required(req.body.name, "Full name").slice(0, 120);
    const email = required(req.body.email, "Work email").toLowerCase().slice(0, 190);
    const password = required(req.body.password, "Password");
    const role = required(req.body.role, "Requested role");
    const title = req.body.title ? String(req.body.title).trim().slice(0, 120) : "Access request";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw apiError(400, "VALIDATION_ERROR", "Enter a valid work email address.");
    }
    if (password.length < 8) {
      throw apiError(400, "VALIDATION_ERROR", "Use a password of at least 8 characters.");
    }
    if (!SELF_SERVICE_ROLES[role]) {
      throw apiError(400, "VALIDATION_ERROR", "Choose a valid warehouse role.");
    }
    const existing = await one("SELECT id, is_active FROM users WHERE LOWER(email) = ? LIMIT 1", [email]);
    if (existing) {
      throw apiError(409, "ACCOUNT_EXISTS", existing.is_active
        ? "An account with that email already exists. Sign in or ask an administrator for help."
        : "An account request for that email is already waiting for approval.");
    }

    const created = await withTransaction(async (connection) => {
      const employeeCode = await nextNumber(connection, "users", "employee_code", "EMP-", 3);
      const requestToken = crypto.randomBytes(24).toString("hex");
      const [result] = await connection.query(
        `INSERT INTO users (employee_code, name, email, password_hash, request_token, role, title, permissions, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [employeeCode, name, email, hashPassword(password), requestToken, role, title, JSON.stringify(SELF_SERVICE_ROLES[role])]
      );
      await connection.query(
        "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (NULL, 'Anonymous', 'ACCOUNT_REQUESTED', ?, ?)",
        [email, `${name} requested ${role} access`]
      );
      await notify(
        connection,
        "Account request received",
        `${name} (${email}) requested ${role} access.`,
        "fa-user-clock"
      );
      return { id: result.insertId, code: employeeCode, requestToken };
    });

    res.status(201).json({
      ...created,
      email,
      status: "PENDING",
      message: "Account request received. An administrator must approve it before you can sign in."
    });
  } catch (error) {
    next(error);
  }
});

router.get("/registration-status", async (req, res, next) => {
  try {
    const email = required(req.query.email, "Email").toLowerCase();
    const token = required(req.query.token, "Request token");
    const user = await one(
      "SELECT is_active, last_login_at FROM users WHERE LOWER(email) = ? AND request_token = ? LIMIT 1",
      [email, token]
    );
    if (!user) throw apiError(404, "REQUEST_NOT_FOUND", "Account request not found.");
    res.json({ status: user.is_active ? "ACTIVE" : user.last_login_at ? "DISABLED" : "PENDING" });
  } catch (error) {
    next(error);
  }
});

router.post("/login", loginGuard, async (req, res, next) => {
  try {
    const email = required(req.body.email, "Email").toLowerCase();
    const password = required(req.body.password, "Password");
    const user = await one("SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1", [email]);
    if (!user || !verifyPassword(password, user.password_hash)) {
      recordLoginFailure(email);
      await query(
        "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (NULL, 'Anonymous', 'LOGIN_FAILED', ?, ?)",
        [email, "Rejected sign-in attempt"]
      );
      throw apiError(401, "INVALID_CREDENTIALS", "The email or password is incorrect.");
    }
    clearLoginFailures(email);
    if (!user.is_active) {
      throw apiError(403, user.last_login_at ? "ACCOUNT_DISABLED" : "ACCOUNT_PENDING",
        user.last_login_at
          ? "This account has been disabled. Contact an administrator."
          : "Your account is waiting for administrator approval.");
    }
    const remember = req.body.remember === true;
    const token = await createSession(user.id, remember ? config.sessionHours * 30 : config.sessionHours);
    await query("UPDATE users SET last_login_at = NOW() WHERE id = ?", [user.id]);
    await query(
      "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (?, ?, 'LOGIN', ?, ?)",
      [user.id, user.name, user.email, "Signed in to the workspace"]
    );
    res.json({ token, user: publicUser(user), permissions: permissionsOf(user) });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", authenticate, async (req, res, next) => {
  try {
    await destroySession(req.token);
    closeForToken(req.token);
    closeTrackingForToken(req.token);
    await query(
      "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (?, ?, 'LOGOUT', ?, ?)",
      [req.user.id, req.user.name, req.user.email, "Signed out"]
    );
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/me", authenticate, async (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post("/change-password", authenticate, async (req, res, next) => {
  try {
    const current = required(req.body.currentPassword, "Current password");
    const nextPassword = required(req.body.newPassword, "New password");
    if (nextPassword.length < 8) {
      throw apiError(400, "VALIDATION_ERROR", "The new password must be at least 8 characters.");
    }
    if (!verifyPassword(current, req.user.password_hash)) {
      throw apiError(401, "INVALID_PASSWORD", "The current password is incorrect.");
    }
    await query("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(nextPassword), req.user.id]);
    await query("DELETE FROM sessions WHERE user_id = ?", [req.user.id]);
    closeForUser(req.user.id);
    closeTrackingForUser(req.user.id);
    await query(
      "INSERT INTO audit_log (actor_id, actor_name, action, entity, detail) VALUES (?, ?, 'PASSWORD_CHANGED', ?, ?)",
      [req.user.id, req.user.name, req.user.email, "Changed own password; all sessions revoked"]
    );
    res.json({ message: "Password updated. Sign in again on other devices." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
