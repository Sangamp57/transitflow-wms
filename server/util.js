"use strict";

const { sequencePool } = require("./db");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatDate(value) {
  const date = toDate(value);
  if (!date) return "—";
  return `${pad(date.getDate())} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function formatDateTime(value, withYear) {
  const date = toDate(value);
  if (!date) return "—";
  return `${formatDate(date).replace(` ${date.getFullYear()}`, withYear === false ? "" : ` ${date.getFullYear()}`)}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}


function relativeTime(value) {
  const date = toDate(value);
  if (!date) return "—";
  const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (seconds < 45) return "Just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86400) return `${Math.max(1, Math.round(seconds / 3600))} hour${Math.round(seconds / 3600) === 1 ? "" : "s"} ago`;
  if (seconds < 172800) return "Yesterday";
  return formatDate(date);
}

function friendlyDateTime(value) {
  const date = toDate(value);
  if (!date) return "—";
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const isYesterday = date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (sameDay) return `Today ${time}`;
  if (isYesterday) return `Yesterday ${time}`;
  return `${formatDate(date)}, ${time}`;
}


function isoDate(value) {
  const date = toDate(value);
  if (!date) return null;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function nextNumber(connection, table, column, prefix, width) {
  if (!/^[A-Za-z0-9_]+$/.test(table) || !/^[A-Za-z0-9_]+$/.test(column)) {
    throw new Error("nextNumber received an unsafe table or column name.");
  }
  const sequence = `${table}.${column}.${prefix}`;
  const seq = await sequencePool.getConnection();
  try {
    await seq.query("INSERT IGNORE INTO number_sequences (name, value) VALUES (?, 0)", [sequence]);
    await seq.beginTransaction();
    const [rows] = await seq.query("SELECT value FROM number_sequences WHERE name = ? FOR UPDATE", [sequence]);
    let next = Number(rows[0] ? rows[0].value : 0) + 1;
    if (next === 1) {
      const [maxRows] = await seq.query(
        `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(${column}, '-', -1) AS UNSIGNED)), 0) AS max_seq
         FROM ${table} WHERE ${column} LIKE ?`,
        [`${prefix}%`]
      );
      next = Number(maxRows[0] && maxRows[0].max_seq ? maxRows[0].max_seq : 0) + 1;
    }
    await seq.query("UPDATE number_sequences SET value = ? WHERE name = ?", [next, sequence]);
    await seq.commit();
    return `${prefix}${String(next).padStart(width, "0")}`;
  } catch (error) {
    try { await seq.rollback(); } catch (rollbackError) { /* ignore */ }
    throw error;
  } finally {
    seq.release();
  }
}

function apiError(status, code, message, details) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details || null;
  return error;
}

function required(value, field) {
  if (value == null || String(value).trim() === "") {
    throw apiError(400, "VALIDATION_ERROR", `${field} is required.`, [{ field, message: "Required." }]);
  }
  return String(value).trim();
}

function integer(value, field, min) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || (min != null && parsed < min)) {
    throw apiError(400, "VALIDATION_ERROR", `${field} must be a number${min != null ? ` of at least ${min}` : ""}.`, [{ field, message: "Invalid number." }]);
  }
  return parsed;
}

function numberOr(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function round(value, places) {
  const factor = 10 ** (places || 0);
  return Math.round(Number(value) * factor) / factor;
}

module.exports = {
  MONTHS, toDate, pad, formatDate, formatDateTime, relativeTime,
  friendlyDateTime, isoDate, nextNumber,
  apiError, required, integer, numberOr, round
};
