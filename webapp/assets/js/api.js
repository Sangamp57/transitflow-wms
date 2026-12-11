/* Waypoint WMS — REST API client.
   Talks to the Express/MySQL backend on the same origin and keeps the
   session token in localStorage. */
window.TF_API = (function () {
  "use strict";

  const TOKEN_KEY = "tf_token";
  const USER_KEY = "tf_user";
  const BASE = "/api/v1";

  function token() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (error) { return ""; }
  }

  function user() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function storeSession(payload) {
    try {
      if (payload.token) localStorage.setItem(TOKEN_KEY, payload.token);
      if (payload.user) localStorage.setItem(USER_KEY, JSON.stringify(payload.user));
    } catch (error) {
      /* Storage can be unavailable in private mode; the API still works for this tab. */
    }
  }

  function updateUser(nextUser) {
    if (!nextUser) return;
    try { localStorage.setItem(USER_KEY, JSON.stringify(nextUser)); } catch (error) { /* noop */ }
  }

  function clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (error) {
      /* noop */
    }
  }

  function apiError(message, status, code, details) {
    const error = new Error(message || "Request failed.");
    error.status = status || 0;
    error.code = code || "REQUEST_FAILED";
    error.details = details || null;
    return error;
  }

  async function request(path, options) {
    const opts = options || {};
    const headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
    let body = opts.body;
    if (body && !(body instanceof FormData) && typeof body !== "string" && !(body instanceof Blob)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const currentToken = token();
    if (currentToken) headers.Authorization = "Bearer " + currentToken;

    let response;
    try {
      response = await fetch(BASE + path, {
        method: opts.method || "GET",
        headers: headers,
        body: body,
        cache: "no-store"
      });
    } catch (error) {
      throw apiError("Cannot reach the Waypoint server. Check that it is running.", 0, "NETWORK_ERROR");
    }

    if (response.status === 204) return null;

    const contentType = response.headers.get("content-type") || "";
    if (!response.ok) {
      let payload = null;
      if (contentType.indexOf("application/json") !== -1) {
        try { payload = await response.json(); } catch (error) { payload = null; }
      }
      const message = payload && payload.message
        ? payload.message
        : "Request failed with status " + response.status + ".";
      throw apiError(message, response.status, payload && payload.code, payload && payload.details);
    }

    if (opts.blob) return response.blob();
    if (contentType.indexOf("application/json") !== -1) return response.json();
    return response.text();
  }

  async function login(email, password, remember) {
    const payload = await request("/auth/login", { method: "POST", body: { email: email, password: password, remember: Boolean(remember) } });
    storeSession(payload);
    return payload;
  }

  async function logout() {
    try {
      await request("/auth/logout", { method: "POST" });
    } catch (error) {
      /* Signing out locally still matters if the server session already expired. */
    }
    clearSession();
  }

  async function bootstrap() {
    const data = await request("/bootstrap");
    if (data && data.user) updateUser(data.user);
    return data;
  }

  function trackingStreamUrl() {
    return BASE + "/tracking/stream?token=" + encodeURIComponent(token());
  }

  function eventsStreamUrl() {
    return BASE + "/events/stream?token=" + encodeURIComponent(token());
  }

  return {
    token: token,
    user: user,
    login: login,
    logout: logout,
    bootstrap: bootstrap,
    request: request,
    storeSession: storeSession,
    updateUser: updateUser,
    clearSession: clearSession,
    trackingStreamUrl: trackingStreamUrl,
    eventsStreamUrl: eventsStreamUrl
  };
})();
