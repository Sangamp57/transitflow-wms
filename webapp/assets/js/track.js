/* Waypoint WMS — public shipment tracking page.
   Reads the unauthenticated /api/v1/public/track/:tracking endpoint and polls
   until the shipment is delivered. */
(function () {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const form = $("#trackForm");
  const input = $("#trackingInput");
  const errorBox = $("#trackError");
  const result = $("#trackResult");
  const empty = $("#trackEmpty");
  const submitButton = form ? form.querySelector("button[type='submit']") : null;
  const label = submitButton ? submitButton.querySelector(".track-button-label") : null;
  const spinner = submitButton ? submitButton.querySelector(".spinner-border") : null;

  const STATUS_LABELS = {
    CREATED: "Label created",
    PICKED_UP: "Picked up",
    IN_TRANSIT: "In transit",
    OUT_FOR_DELIVERY: "Out for delivery",
    DELIVERED: "Delivered",
    EXCEPTION: "Delivery exception",
    RETURNED: "Returned to sender"
  };

  let map = null;
  let routeLine = null;
  let positionMarker = null;
  let destinationMarker = null;
  let pollTimer = null;
  let activeTracking = "";
  let lastStatus = "";
  let lastEventCount = -1;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function setBusy(busy) {
    if (!submitButton) return;
    submitButton.disabled = busy;
    if (label) label.textContent = busy ? "Locating…" : "Track shipment";
    if (spinner) spinner.classList.toggle("d-none", !busy);
  }

  function showError(message) {
    if (!errorBox) return;
    errorBox.innerHTML = '<i class="fa-solid fa-circle-exclamation me-2"></i>' + esc(message);
    errorBox.classList.remove("d-none");
  }

  function clearError() {
    if (errorBox) errorBox.classList.add("d-none");
  }

  function statusClass(status) {
    if (status === "DELIVERED") return "badge-green";
    if (status === "EXCEPTION" || status === "RETURNED") return "badge-red";
    if (status === "OUT_FOR_DELIVERY") return "badge-amber";
    if (status === "IN_TRANSIT" || status === "PICKED_UP") return "badge-blue";
    return "badge-grey";
  }

  function statusLabel(status) {
    return STATUS_LABELS[status] || String(status || "").replace(/_/g, " ").toLowerCase();
  }

  function markerIcon(status) {
    const color = status === "DELIVERED" ? "#1f9d63" : status === "EXCEPTION" || status === "RETURNED" ? "#d64545" : "#0f7f52";
    return window.L.divIcon({
      className: "tf-map-icon",
      html: '<span class="tf-map-pin" style="background:' + color + '"><i class="fa-solid ' + (status === "DELIVERED" ? "fa-check" : "fa-truck") + '"></i></span>',
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -18]
    });
  }

  function popupHtml(shipment) {
    return '<div class="map-popup"><strong>' + esc(shipment.no) + "</strong><div>" + esc(shipment.carrier) + "</div>" +
      "<div>" + esc(shipment.progress) + "% · ETA " + esc(shipment.eta) + "</div>" +
      '<div class="muted">' + esc(shipment.destinationCity) + "</div></div>";
  }

  function renderTimeline(events) {
    const host = $("#trackTimeline");
    if (!host) return;
    const list = (events || []).slice().reverse();
    host.innerHTML = list.length ? list.map(function (event) {
      return '<li class="timeline-item ' + (event.done ? "done" : "") + '">' +
        '<div class="tl-time">' + esc(event.time) + " · " + esc(event.source) + "</div>" +
        '<div class="tl-title">' + esc(event.title) + "</div>" +
        '<div class="tl-desc">' + esc(event.desc) + " · " + esc(event.location) + "</div></li>";
    }).join("") : '<li class="timeline-item"><div class="tl-title">No carrier events yet</div><div class="tl-desc">The timeline will update when the carrier scans this shipment.</div></li>';
  }

  function ensureMap(shipment) {
    const el = $("#publicMap");
    if (!el || !window.L) return null;
    if (!map) {
      map = window.L.map(el, { zoomControl: true, scrollWheelZoom: false, attributionControl: true }).setView([shipment.current.lat, shipment.current.lng], 6);
      window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);
    }
    return map;
  }

  function renderMap(shipment, resetView) {
    const instance = ensureMap(shipment);
    if (!instance) return;

    if (routeLine) { routeLine.remove(); routeLine = null; }
    if (destinationMarker) { destinationMarker.remove(); destinationMarker = null; }
    const routePoints = (shipment.route || []).map(function (point) { return [point.lat, point.lng]; });
    if (routePoints.length) {
      routeLine = window.L.polyline(routePoints, {
        color: "#0f7f52",
        weight: 4,
        opacity: 0.55,
        dashArray: shipment.status === "DELIVERED" ? null : "7 8"
      }).addTo(instance);
      const destination = routePoints[routePoints.length - 1];
      destinationMarker = window.L.circleMarker(destination, {
        radius: 7, color: "#0b5f3c", weight: 2, fillColor: "#b9f6d3", fillOpacity: 0.9
      }).addTo(instance).bindTooltip("Destination · " + shipment.destinationCity);
    }

    if (positionMarker) {
      positionMarker.setLatLng([shipment.current.lat, shipment.current.lng]);
      positionMarker.setIcon(markerIcon(shipment.status));
      positionMarker.setPopupContent(popupHtml(shipment));
    } else {
      positionMarker = window.L.marker([shipment.current.lat, shipment.current.lng], { icon: markerIcon(shipment.status) })
        .addTo(instance)
        .bindPopup(popupHtml(shipment));
    }

    if (resetView) {
      if (routePoints.length > 1) {
        const bounds = window.L.latLngBounds(routePoints);
        instance.fitBounds(bounds.pad(0.18), { animate: false });
      } else {
        instance.setView([shipment.current.lat, shipment.current.lng], 8, { animate: false });
      }
      window.setTimeout(function () { try { instance.invalidateSize(); } catch (error) { /* noop */ } }, 200);
    }
  }

  function render(shipment) {
    if (empty) empty.classList.add("d-none");
    if (result) result.classList.remove("d-none");

    const badge = $("#trackStatus");
    if (badge) {
      badge.className = "badge-soft " + statusClass(shipment.status);
      badge.innerHTML = '<span class="status-dot"></span>' + esc(statusLabel(shipment.status));
    }
    const no = $("#trackShipmentNo");
    if (no) no.textContent = shipment.no;
    const meta = $("#trackShipmentMeta");
    if (meta) meta.textContent = shipment.carrier + " · " + shipment.tracking;
    const ping = $("#trackLastPing");
    if (ping) ping.textContent = shipment.status === "DELIVERED" ? "Delivered " + (shipment.delivered || "") : "Last position " + shipment.lastPing;

    const progressLabel = $("#trackProgressLabel");
    if (progressLabel) progressLabel.textContent = shipment.progress + "%";
    const progressBar = $("#trackProgressBar");
    if (progressBar) progressBar.style.width = Math.min(100, Math.max(0, shipment.progress)) + "%";

    const destination = $("#trackDestination");
    if (destination) destination.textContent = shipment.destinationCity;
    const eta = $("#trackEta");
    if (eta) eta.textContent = shipment.eta;
    const speed = $("#trackSpeed");
    if (speed) speed.textContent = (shipment.speed || 0) + " km/h";
    const remaining = $("#trackRemaining");
    if (remaining) remaining.textContent = (shipment.remainingKm || 0) + " km";

    renderTimeline(shipment.events);
    renderMap(shipment, activeTracking !== shipment.tracking || lastStatus === "" || lastStatus !== shipment.status && shipment.status === "DELIVERED");

    document.title = shipment.no + " · Track shipment · Waypoint";
    activeTracking = shipment.tracking;
    lastStatus = shipment.status;
    lastEventCount = (shipment.events || []).length;
  }

  async function fetchShipment(tracking, options) {
    const opts = options || {};
    const response = await fetch("/api/v1/public/track/" + encodeURIComponent(tracking), { cache: "no-store" });
    if (!response.ok) {
      let message = "No shipment matches that tracking number.";
      if (response.status !== 404) message = "Tracking is temporarily unavailable. Please try again.";
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async function track(tracking, options) {
    const opts = options || {};
    const value = String(tracking || "").trim();
    if (!value) {
      showError("Enter a tracking number.");
      return;
    }
    clearError();
    if (!opts.silent) {
      setBusy(true);
      stopPolling();
    }
    try {
      const payload = await fetchShipment(value);
      if (!opts.silent) {
        try { history.replaceState(null, "", "?tracking=" + encodeURIComponent(value)); } catch (error) { /* noop */ }
      }
      render(payload.shipment);
      if (payload.shipment.status !== "DELIVERED") startPolling(value);
    } catch (error) {
      if (!opts.silent) {
        stopPolling();
        if (result) result.classList.add("d-none");
        if (empty) empty.classList.remove("d-none");
        showError(error.message);
        if (input && opts.focus !== false) { input.focus(); input.select(); }
      }
    } finally {
      if (!opts.silent) setBusy(false);
    }
  }

  function startPolling(tracking) {
    stopPolling();
    pollTimer = window.setInterval(async function () {
      try {
        const payload = await fetchShipment(tracking, { silent: true });
        render(payload.shipment);
        if (payload.shipment.status === "DELIVERED") stopPolling();
      } catch (error) {
        /* Keep the last known position on transient network failures. */
      }
    }, 7000);
  }

  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
  }

  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      track(input.value);
    });
  }

  const params = new URLSearchParams(window.location.search);
  const initial = params.get("tracking");
  if (initial) {
    if (input) input.value = initial;
    track(initial, { focus: false });
  } else if (input) {
    input.focus();
  }

  window.addEventListener("beforeunload", stopPolling);
})();
