"use strict";

const crypto = require("crypto");
const config = require("./config");
const { one, query } = require("./db");

const SCRYPT_KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], "hex");
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function createToken() {
  return crypto.randomBytes(36).toString("base64url");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function permissionsOf(user) {
  try {
    const value = typeof user.permissions === "string" ? JSON.parse(user.permissions) : user.permissions;
    return Array.isArray(value) ? value : [];
  } catch (error) {
    return [];
  }
}

function can(user, permission) {
  if (!permission) return true;
  const permissions = permissionsOf(user);
  return permissions.includes("*") || permissions.includes(permission);
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    initials: String(user.name || "?").split(/\s+/).map((part) => part.charAt(0)).join("").slice(0, 2).toUpperCase(),
    role: user.role,
    email: user.email,
    title: user.title,
    permissions: permissionsOf(user)
  };
}

async function createSession(userId, hours) {
  const token = createToken();
  const lifetime = Number(hours) > 0 ? Number(hours) : config.sessionHours;
  await query(
    "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))",
    [userId, hashToken(token), lifetime]
  );
  return token;
}

async function userForToken(token) {
  if (!token) return null;
  return one(
    `SELECT u.* FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.is_active = 1
     LIMIT 1`,
    [hashToken(token)]
  );
}

async function destroySession(token) {
  if (!token) return;
  await query("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
}

function bearerToken(req) {
  const header = req.get("authorization") || "";
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  if (req.query && req.query.token) return String(req.query.token);
  return "";
}

async function authenticate(req, res, next) {
  try {
    const token = bearerToken(req);
    const user = await userForToken(token);
    if (!user) {
      res.status(401).json({
        status: 401,
        code: "UNAUTHENTICATED",
        message: "Your session has expired. Sign in again."
      });
      return;
    }
    req.user = user;
    req.token = token;
    req.permissions = permissionsOf(user);
    next();
  } catch (error) {
    next(error);
  }
}

function requirePermission(permission) {
  return function permissionGuard(req, res, next) {
    if (!can(req.user, permission)) {
      res.status(403).json({
        status: 403,
        code: "FORBIDDEN",
        message: "Your role does not have permission to perform this action."
      });
      return;
    }
    next();
  };
}

module.exports = {
  hashPassword, verifyPassword, createToken, hashToken, permissionsOf, can,
  publicUser, createSession, userForToken, destroySession, authenticate,
  requirePermission
};
