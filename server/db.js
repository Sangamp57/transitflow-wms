"use strict";

const mysql = require("mysql2/promise");
const config = require("./config");

const poolOptions = {
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  dateStrings: true,
  decimalNumbers: true,
  allowPublicKeyRetrieval: true,
  charset: "utf8mb4"
};

const pool = mysql.createPool(poolOptions);
// Number generation uses its own tiny pool so it can never starve or deadlock
// the connection pool that is already holding a business transaction.
const sequencePool = mysql.createPool(Object.assign({}, poolOptions, { connectionLimit: 4 }));

async function query(sql, params) {
  const [rows] = await pool.query(sql, params || []);
  return rows;
}

async function one(sql, params) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

const activeTransactions = new WeakMap();
const commitHooks = new WeakMap();

async function runCommitHooks(connection) {
  const hooks = commitHooks.get(connection) || [];
  commitHooks.delete(connection);
  for (const hook of hooks) {
    try {
      await hook();
    } catch (error) {
      console.error("[after-commit]", error.message);
    }
  }
}

function afterCommit(connection, callback) {
  if (typeof callback !== "function") return;
  if (activeTransactions.get(connection)) {
    if (!commitHooks.has(connection)) commitHooks.set(connection, []);
    commitHooks.get(connection).push(callback);
    return;
  }
  Promise.resolve().then(callback).catch(function (error) {
    console.error("[after-commit]", error.message);
  });
}

async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    activeTransactions.set(connection, true);
    const result = await work(connection);
    await connection.commit();
    activeTransactions.set(connection, false);
    await runCommitHooks(connection);
    return result;
  } catch (error) {
    activeTransactions.set(connection, false);
    commitHooks.delete(connection);
    try { await connection.rollback(); } catch (rollbackError) { /* ignore */ }
    throw error;
  } finally {
    connection.release();
  }
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch (error) { return fallback; }
}

module.exports = { pool, sequencePool, query, one, withTransaction, afterCommit, parseJson };
