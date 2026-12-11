"use strict";

const clients = new Set();
let heartbeatTimer = null;

function startHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(function () {
    for (const client of Array.from(clients)) {
      try {
        client.res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch (error) {
        clients.delete(client);
      }
    }
  }, 25000);
  if (heartbeatTimer.unref) heartbeatTimer.unref();
}

function addClient(res, user, token) {
  const client = { res, user, token: token || "", connectedAt: new Date() };
  clients.add(client);
  startHeartbeat();
  res.write(`event: ready\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString(), userId: user.id })}\n\n`);
  return client;
}

function removeClient(client) {
  clients.delete(client);
}

function closeClients(predicate) {
  for (const client of Array.from(clients)) {
    if (!predicate(client)) continue;
    clients.delete(client);
    try { client.res.end(); } catch (error) { /* already closed */ }
  }
}

function closeForToken(token) {
  if (!token) return;
  closeClients(function (client) { return client.token === token; });
}

function closeForUser(userId) {
  closeClients(function (client) { return client.user && client.user.id === userId; });
}

function broadcastEvent(name, payload) {
  const message = `event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of Array.from(clients)) {
    try {
      client.res.write(message);
    } catch (error) {
      clients.delete(client);
    }
  }
}

function broadcastNotification(notification) {
  broadcastEvent("notification", {
    id: notification.id || null,
    title: notification.title,
    message: notification.message,
    icon: notification.icon || "fa-bell",
    time: "Just now",
    unread: true,
    at: new Date().toISOString()
  });
}

module.exports = {
  addClient, removeClient, closeForToken, closeForUser,
  broadcastEvent, broadcastNotification
};
