/* Waypoint WMS — installable app shell and connection status. */
(function () {
  "use strict";

  let deferredPrompt = null;
  let toastTimer = null;

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  if (isStandalone()) document.documentElement.classList.add("pwa-standalone");

  function installItem() {
    return document.getElementById("installAppItem");
  }

  function refreshInstallItem() {
    const item = installItem();
    if (!item) return;
    if (isStandalone()) item.classList.add("d-none");
    else item.classList.remove("d-none");
  }

  function dismissToast() {
    const existing = document.querySelector(".pwa-toast");
    if (existing) existing.remove();
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = null;
  }

  function showToast(title, message) {
    dismissToast();
    const node = document.createElement("div");
    node.className = "pwa-toast";
    node.setAttribute("role", "status");
    node.innerHTML = '<div><strong>' + title + "</strong>" + message + '</div><button type="button" aria-label="Dismiss">&times;</button>';
    node.querySelector("button").addEventListener("click", dismissToast);
    document.body.appendChild(node);
    toastTimer = window.setTimeout(dismissToast, 9000);
  }

  function installHelp() {
    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    if (isIos) {
      showToast("Add Waypoint to your home screen", "Tap the Share button in Safari, then choose <em>Add to Home Screen</em>.");
      return;
    }
    if (window.location.protocol !== "https:" && !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
      showToast("Use Add to Home screen", "Open the browser menu and choose <em>Add to Home screen</em>. Full installation and offline mode need HTTPS.");
      return;
    }
    showToast("Install Waypoint", "Open the browser menu and choose <em>Install app</em> or <em>Add to Home screen</em>.");
  }

  async function promptInstall() {
    if (!deferredPrompt) {
      installHelp();
      return;
    }
    deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      if (choice && choice.outcome === "accepted") {
        const item = installItem();
        if (item) item.classList.add("d-none");
      }
    } catch (error) {
      /* The prompt can only be used once. */
    }
    deferredPrompt = null;
  }

  function updateConnection() {
    let bar = document.getElementById("offlineBar");
    if (navigator.onLine) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "offlineBar";
      bar.className = "offline-bar";
      bar.innerHTML = '<i class="fa-solid fa-wifi me-2"></i>You are offline. Showing the last saved shell; live data will resume when the connection returns.';
      document.body.prepend(bar);
    }
  }

  function registerWorker() {
    if (!("serviceWorker" in navigator)) return;
    const secure = window.location.protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
    if (!secure) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {
        /* Installation is optional; the app still works normally. */
      });
    });
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferredPrompt = event;
    refreshInstallItem();
  });

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    dismissToast();
    refreshInstallItem();
  });

  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);

  document.addEventListener("DOMContentLoaded", function () {
    refreshInstallItem();
    const button = document.getElementById("installAppBtn");
    if (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        promptInstall();
      });
    }
    updateConnection();
    registerWorker();
  });

  window.TF_PWA = {
    install: promptInstall,
    canInstall: function () { return Boolean(deferredPrompt); },
    standalone: isStandalone
  };
})();
