"use strict";

const { broadcastNotification } = require("./events");
const { afterCommit } = require("./db");

function recordAudit(connection, user, action, entity, detail) {
  return connection.query(
    `INSERT INTO audit_log (actor_id, actor_name, action, entity, detail)
     VALUES (?, ?, ?, ?, ?)`,
    [user && user.id ? user.id : null, user && user.name ? user.name : "System", action, entity, detail]
  );
}

function notify(connection, title, message, icon) {
  return connection.query(
    `INSERT INTO notifications (title, message, icon) VALUES (?, ?, ?)`,
    [title, message, icon || "fa-bell"]
  ).then(function (result) {
    const notification = {
      id: result && result[0] ? result[0].insertId : null,
      title: title,
      message: message,
      icon: icon || "fa-bell"
    };
    afterCommit(connection, function () { broadcastNotification(notification); });
    return result;
  });
}

function logMovement(connection, productId, type, qty, details) {
  const data = details || {};
  return connection.query(
    `INSERT INTO inventory_movements
      (product_id, movement_type, qty_change, from_location, to_location, lot, reference_type, reference_no, actor_id, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      productId, type, qty,
      data.fromLocation || null, data.toLocation || null, data.lot || null,
      data.referenceType || null, data.referenceNo || null,
      data.actorId || null, data.note || null
    ]
  );
}

module.exports = { recordAudit, notify, logMovement };
