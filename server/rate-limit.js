"use strict";

const buckets = new Map();
const failures = new Map();

function clientIp(req) {
  return req.ip || (req.socket && req.socket.remoteAddress) || "unknown";
}

function consume(key, max, windowMs) {
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count += 1;
  return {
    allowed: entry.count <= max,
    remaining: Math.max(0, max - entry.count),
    retryAfter: Math.max(1, Math.ceil((entry.reset - now) / 1000))
  };
}

function tooMany(res, retryAfter, message) {
  res.setHeader("Retry-After", String(retryAfter));
  res.status(429).json({
    status: 429,
    code: "RATE_LIMITED",
    message: message || "Too many attempts. Wait a moment and try again.",
    retryAfter
  });
}

function loginGuard(req, res, next) {
  const email = String(req.body.email || "").toLowerCase().trim();
  const ipCheck = consume(`login-ip:${clientIp(req)}`, 30, 10 * 60 * 1000);
  if (!ipCheck.allowed) return tooMany(res, ipCheck.retryAfter);
  if (email) {
    const emailCheck = consume(`login-email:${email}`, 12, 10 * 60 * 1000);
    if (!emailCheck.allowed) return tooMany(res, emailCheck.retryAfter, "Too many sign-in attempts for this account. Try again in a few minutes.");
    const failure = failures.get(email);
    if (failure && failure.lockedUntil > Date.now()) {
      return tooMany(res, Math.ceil((failure.lockedUntil - Date.now()) / 1000), "This account is temporarily locked after repeated failed sign-ins.");
    }
  }
  next();
}

function recordLoginFailure(email) {
  if (!email) return;
  const key = String(email).toLowerCase().trim();
  const now = Date.now();
  let entry = failures.get(key);
  if (!entry || entry.reset <= now) entry = { count: 0, reset: now + 15 * 60 * 1000, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= 8) {
    entry.lockedUntil = now + 15 * 60 * 1000;
    entry.count = 0;
    entry.reset = entry.lockedUntil;
  }
  failures.set(key, entry);
}

function clearLoginFailures(email) {
  if (email) failures.delete(String(email).toLowerCase().trim());
}

function registerGuard(req, res, next) {
  const check = consume(`register-ip:${clientIp(req)}`, 8, 60 * 60 * 1000);
  if (!check.allowed) return tooMany(res, check.retryAfter, "Too many account requests from this device. Try again later.");
  next();
}

setInterval(function () {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (entry.reset <= now) buckets.delete(key);
  }
  for (const [key, entry] of failures) {
    if (entry.reset <= now && entry.lockedUntil <= now) failures.delete(key);
  }
}, 5 * 60 * 1000).unref();

module.exports = { loginGuard, registerGuard, recordLoginFailure, clearLoginFailures };
