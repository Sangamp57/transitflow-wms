/* Waypoint WMS — application shell.
   Vanilla JS + Bootstrap 5 on top of the Express/MySQL API. Every view reads
   from the live bootstrap payload; mutations call the REST API and then reload. */
(function () {
  "use strict";

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const LOCATIONS = ["STO-A-01-01", "STO-A-01-02", "STO-A-01-03", "STO-A-02-01", "STO-A-02-02", "STO-B-01-01", "STO-B-01-02", "STO-B-02-01", "STO-C-01-01", "STO-C-02-01", "STO-C-02-02", "RCV-01", "DSP-01", "QUA-01"];
  const CARRIERS = ["SF Express", "JD Logistics", "DHL Express"];
  const VIEW_META = {
    dashboard: { title: "Dashboard", perm: null },
    floor: { title: "Floor mode", perm: null },
    goods: { title: "Goods registration", perm: "goods" },
    inbound: { title: "Inbound management", perm: "inbound" },
    inventory: { title: "Inventory management", perm: "inventory" },
    stocktakes: { title: "Stocktakes & counts", perm: "inventory" },
    outbound: { title: "Outbound management", perm: "outbound" },
    waves: { title: "Wave picking & packing", perm: "outbound" },
    tracking: { title: "Shipment tracking", perm: "shipment" },
    livemap: { title: "Live map", perm: "shipment" },
    reports: { title: "Reports & maintenance", perm: "reports" },
    admin: { title: "Administration", perm: "admin" }
  };

  const ACTION_PERMISSIONS = {
    "new-receipt": "inbound",
    receive: "inbound",
    putaway: "inbound",
    "add-product": "goods",
    "transfer-stock": "inventory",
    "cycle-count": "inventory",
    "adjust-stock": "inventory",
    "plan-stocktake": "inventory",
    "count-stocktake": "inventory",
    "stocktake-system-all": null,
    "approve-stocktake": "admin",
    "reject-stocktake": "admin",
    "cancel-stocktake": "inventory",
    "new-order": "outbound",
    allocate: "outbound",
    pick: "outbound",
    dispatch: "outbound",
    "create-wave": "outbound",
    "open-wave": "outbound",
    "start-wave": "outbound",
    "pack-wave": "outbound",
    "cancel-wave": "outbound",
    "wave-confirm-task": "outbound",
    "add-user": "admin",
    "approve-user": "admin",
    "manage-user": "admin",
    "change-password": null,
    "export-audit": "reports",
    "export-products": "goods",
    "add-tracking-event": "shipment",
    "upload-pod": "shipment",
    "share-gps": "shipment",
    "stop-gps": "shipment",
    "tracking-mode": "shipment",
    "refresh-live": "shipment",
    "resolve-exception": "shipment",
    "stock-card": "inventory",
    "reorder": "inventory",
    "update-replenishment": "inventory",
    "purchase-order": "inventory",
    "receive-po": "inventory",
    "manage-suppliers": "inventory",
    "add-supplier": "inventory",
    "approve-adjustment": "admin",
    "reject-adjustment": "admin",
    "cancel-adjustment": "inventory",
    "review-adjustment": "inventory",
    "quarantine-stock": "inventory",
    "release-quarantine": "inventory",
    "dispose-quarantine": "inventory",
    "reconciliation": "inventory",
    "expiry-workbench": "inventory",
    "location-map": "inventory",
    "export-stock": "inventory",
    "print-labels": "inventory",
    "print-labels-print": null,
    "floor-scan": null,
    "floor-stock-card": "inventory",
    "floor-transfer": "inventory",
    "floor-count": "inventory",
    "floor-reorder": "inventory",
    "floor-confirm-task": "outbound",
    "floor-open-order": "outbound",
    "floor-open-receipt": "inbound",
    "scan-code": null
  };

  const NAV_GROUPS = [
    {
      label: "Operations",
      items: [
        { view: "dashboard", label: "Dashboard", icon: "fa-gauge-high" },
        { view: "floor", label: "Floor mode", icon: "fa-mobile-screen-button", anyPerm: ["inbound", "inventory", "outbound", "shipment"] },
        { view: "inbound", label: "Inbound", icon: "fa-truck-ramp-box", perm: "inbound", count: "inbound" },
        { view: "outbound", label: "Outbound", icon: "fa-truck-fast", perm: "outbound", count: "outbound" },
        { view: "waves", label: "Waves & packing", icon: "fa-layer-group", perm: "outbound" },
        { view: "tracking", label: "Tracking", icon: "fa-location-dot", perm: "shipment", count: "tracking" },
        { view: "livemap", label: "Live map", icon: "fa-map-location-dot", perm: "shipment" }
      ]
    },
    {
      label: "Warehouse",
      items: [
        { view: "goods", label: "Goods", icon: "fa-cubes", perm: "goods" },
        { view: "inventory", label: "Inventory", icon: "fa-warehouse", perm: "inventory" },
        { view: "stocktakes", label: "Stocktakes", icon: "fa-clipboard-check", perm: "inventory", count: "stocktakes" }
      ]
    },
    {
      label: "Insights",
      items: [
        { view: "reports", label: "Reports", icon: "fa-chart-pie", perm: "reports", count: "reports" }
      ]
    },
    {
      label: "System",
      items: [
        { view: "admin", label: "Administration", icon: "fa-user-shield", perm: "admin", count: "admin" }
      ]
    }
  ];

  function readUser() {
    return window.TF_API ? window.TF_API.user() : null;
  }

  const EMPTY_DATA = {
    user: null,
    products: [],
    customers: [],
    receipts: [],
    orders: [],
    pickTasks: [],
    shipments: [],
    exceptions: [],
    alerts: [],
    notifications: [],
    audit: [],
    reportRuns: [],
    users: [],
    settings: [],
    replenishment: [],
    suppliers: [],
    adjustments: [],
    stocktakes: [],
    waves: [],
    throughput: { labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], inbound: [0, 0, 0, 0, 0, 0, 0], outbound: [0, 0, 0, 0, 0, 0, 0] },
    warehouse: { code: "—", name: "Warehouse", occupancy: 0, locations: 0, used: 0 },
    stats: {
      receivingToday: 0, receivingDelta: "+0%", openOrders: 0, openOrdersMeta: "0 high priority",
      dispatchDue: 0, dispatchMeta: "0 at risk", exceptions: 0, exceptionsMeta: "0 critical",
      stockAccuracy: 0, inventoryValue: 0, accuracyDelta: "+0%", onHand: 0,
      lowStock: 0, expiring: 0, healthyPercent: 0, watchPercent: 0, blockedPercent: 0, today: "—"
    },
    serverTime: null
  };

  const state = {
    user: readUser(),
    data: EMPTY_DATA,
    view: "dashboard",
    query: "",
    filters: { receipt: "ALL", order: "ALL", inventory: "ALL", category: "", goodsStatus: "ALL" },
    selectedShipment: null,
    deviceWatchId: null,
    sharingShipment: null,
    trackingStream: null,
    streamRetry: null,
    eventStream: null,
    eventRefreshTimer: null,
    pollTimer: null,
    suppressEventToastUntil: 0,
    liveMap: null,
    trackingMap: null,
    trackingMarker: null,
    mapMarkers: {},
    mapRoutes: {},
    stockCard: null,
    scanner: null,
    clockTimer: null,
    loading: true
  };

  if (!state.user || !window.TF_API || !window.TF_API.token()) {
    window.location.replace("login.html");
    return;
  }

  /* ------------------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------------------ */
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function num(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : (fallback || 0);
  }

  function money(value) {
    return "$" + Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function compactMoney(value) {
    if (value >= 1000000) return "$" + (value / 1000000).toFixed(2) + "M";
    if (value >= 1000) return "$" + (value / 1000).toFixed(1) + "K";
    return money(value);
  }

  function fmtDateInput(value) {
    if (!value) return "—";
    const parts = String(value).split("-");
    if (parts.length !== 3) return value;
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function warehouseClock(now) {
    let parts = [];
    try {
      parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
      }).formatToParts(now || new Date());
    } catch (error) {
      const fallback = now || new Date();
      parts = [
        { type: "hour", value: pad2(fallback.getHours()) },
        { type: "minute", value: pad2(fallback.getMinutes()) },
        { type: "second", value: pad2(fallback.getSeconds()) }
      ];
    }
    const get = function (type) {
      const part = parts.find(function (item) { return item.type === type; });
      return part ? Number(part.value) : 0;
    };
    return { hour: get("hour") % 24, minute: get("minute"), second: get("second") };
  }

  function shiftInfo(now) {
    const clock = warehouseClock(now);
    const minutes = clock.hour * 60 + clock.minute;
    const day = minutes >= 360 && minutes < 1080;
    const elapsed = day ? minutes - 360 : (minutes >= 1080 ? minutes - 1080 : minutes + 360);
    return {
      clock: clock,
      label: day ? "Day shift" : "Night shift",
      window: day ? "06:00 – 18:00" : "18:00 – 06:00",
      progress: Math.max(0, Math.min(100, Math.round((elapsed / 720) * 100)))
    };
  }

  function countLabel(count, singular, plural) {
    return Number(count) + " " + (Number(count) === 1 ? singular : (plural || singular + "s"));
  }

  function can(permission) {
    if (!permission) return true;
    const permissions = (state.user && state.user.permissions) || [];
    return permissions.indexOf("*") !== -1 || permissions.indexOf(permission) !== -1;
  }

  function trackingModeLabel(mode) {
    if (mode === "DEVICE") return "Device GPS";
    if (mode === "CARRIER") return "Carrier feed";
    if (mode === "OFF") return "GPS off";
    return "Simulated";
  }

  function trackingModeClass(mode) {
    return mode === "DEVICE" || mode === "CARRIER" ? "badge-green" : "badge-blue";
  }

  function findProduct(sku) {
    return state.data.products.find((product) => product.sku === sku);
  }

  function findReceipt(no) {
    return state.data.receipts.find((receipt) => receipt.no === no);
  }

  function findOrder(no) {
    return state.data.orders.find((order) => order.no === no);
  }

  function findShipment(no) {
    return state.data.shipments.find((shipment) => shipment.no === no);
  }

  function available(product) {
    return Math.max(0, Number(product.onHand) - Number(product.allocated) - Number(product.damaged));
  }

  function productStatus(product) {
    if (product.status === "BLOCKED") return "BLOCKED";
    return Number(product.onHand) <= Number(product.reorder) ? "LOW STOCK" : "AVAILABLE";
  }

  function inventoryValue() {
    return state.data.products.reduce((sum, product) => sum + Number(product.onHand) * Number(product.unitCost), 0);
  }

  function statusBadge(status) {
    const map = {
      ARRIVED: ["badge-blue", "Arrived"],
      RECEIVING: ["badge-amber", "Receiving"],
      PUTAWAY: ["badge-amber", "Put-away"],
      COMPLETED: ["badge-grey", "Completed"],
      DRAFT: ["badge-grey", "Draft"],
      ALLOCATED: ["badge-blue", "Allocated"],
      PICKING: ["badge-amber", "Picking"],
      PACKED: ["badge-blue", "Packed"],
      READY_TO_DISPATCH: ["badge-amber", "Ready to dispatch"],
      DISPATCHED: ["badge-green", "Dispatched"],
      DELIVERED: ["badge-green", "Delivered"],
      IN_TRANSIT: ["badge-blue", "In transit"],
      OUT_FOR_DELIVERY: ["badge-blue", "Out for delivery"],
      EXCEPTION: ["badge-red", "Exception"],
      RETURNED: ["badge-red", "Returned"],
      CREATED: ["badge-grey", "Created"],
      OPEN: ["badge-red", "Open"],
      INVESTIGATING: ["badge-amber", "Investigating"],
      RESOLVED: ["badge-green", "Resolved"],
      CLOSED: ["badge-grey", "Closed"],
      "LOW STOCK": ["badge-amber", "Low stock"],
      AVAILABLE: ["badge-green", "Available"],
      BLOCKED: ["badge-red", "Blocked"],
      PENDING: ["badge-grey", "Pending"],
      PICKED: ["badge-green", "Picked"],
      SHORT: ["badge-red", "Short"],
      ACTIVE: ["badge-green", "Active"]
    };
    const item = map[status] || ["badge-grey", String(status || "").replace(/_/g, " ")];
    return '<span class="badge-soft ' + item[0] + '"><span class="status-dot"></span>' + esc(item[1]) + "</span>";
  }

  function selectedAttr(a, b) {
    return String(a) === String(b) ? " selected" : "";
  }

  function productOptions(selected) {
    return state.data.products.map(function (product) {
      return '<option value="' + esc(product.sku) + '"' + selectedAttr(product.sku, selected) + ">" +
        esc(product.name) + " · " + esc(product.sku) + "</option>";
    }).join("");
  }

  function customerOptions(selected) {
    const names = ((state.data && state.data.customers) || []).map(function (customer) { return customer.name; });
    if (!names.length) {
      ((state.data && state.data.orders) || []).forEach(function (order) {
        if (order.customer && names.indexOf(order.customer) === -1) names.push(order.customer);
      });
    }
    return names.map(function (customer) {
      return '<option value="' + esc(customer) + '"' + selectedAttr(customer, selected) + ">" + esc(customer) + "</option>";
    }).join("");
  }

  function locationOptions(selected) {
    const list = LOCATIONS.slice();
    ((state.data && state.data.products) || []).forEach(function (product) {
      (product.buckets || []).forEach(function (bucket) {
        if (list.indexOf(bucket.location) === -1) list.push(bucket.location);
      });
    });
    list.sort();
    return list.map(function (location) {
      return '<option value="' + esc(location) + '"' + selectedAttr(location, selected) + ">" + esc(location) + "</option>";
    }).join("");
  }

  function supplierOptions(selected) {
    const suppliers = (state.data.suppliers || []).filter(function (supplier) { return supplier.active; });
    if (!suppliers.length) return '<option value="">Add a supplier first</option>';
    return suppliers.map(function (supplier) {
      return '<option value="' + supplier.id + '"' + selectedAttr(supplier.id, selected) + ">" + esc(supplier.name) + " · " + supplier.leadTimeDays + " day lead time</option>";
    }).join("");
  }

  function carrierOptions(selected) {
    return CARRIERS.map(function (carrier) {
      return '<option value="' + esc(carrier) + '"' + selectedAttr(carrier, selected) + ">" + esc(carrier) + "</option>";
    }).join("");
  }

  function qcOptions(selected) {
    return ["PENDING", "PASSED", "FAILED"].map(function (value) {
      return '<option value="' + value + '"' + selectedAttr(value, selected || "PASSED") + ">" + value + "</option>";
    }).join("");
  }

  function statTile(label, value, extra, trendClass) {
    return '<div class="stat-tile"><div class="label">' + esc(label) + "</div>" +
      '<div class="value">' + value + "</div>" +
      (extra ? '<div class="trend ' + (trendClass || "up") + '">' + extra + "</div>" : "") + "</div>";
  }

  function toast(title, message, type) {
    const host = document.getElementById("toastHost");
    if (!host) return;
    const kind = type || "success";
    const icon = kind === "danger" ? "fa-triangle-exclamation" : kind === "warning" ? "fa-circle-exclamation" : "fa-check";
    const iconBg = kind === "danger" ? "#fbe6df" : kind === "warning" ? "#fdf0dc" : "#e8f3d6";
    const iconColor = kind === "danger" ? "#a52b27" : kind === "warning" ? "#8a5a00" : "#0b6b41";
    const el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "alert");
    el.setAttribute("aria-live", "assertive");
    el.setAttribute("aria-atomic", "true");
    el.innerHTML =
      '<div class="toast-header">' +
        '<span class="toast-ico" style="background:' + iconBg + ';color:' + iconColor + '"><i class="fa-solid ' + icon + '"></i></span>' +
        '<strong class="me-auto ms-2">' + esc(title) + '</strong>' +
        '<small class="text-muted">just now</small>' +
        '<button type="button" class="btn-close ms-2" data-bs-dismiss="toast" aria-label="Close"></button>' +
      '</div>' +
      '<div class="toast-body">' + esc(message) + '</div>';
    host.appendChild(el);
    if (window.bootstrap && bootstrap.Toast) {
      const instance = bootstrap.Toast.getOrCreateInstance(el, { delay: 4200 });
      el.addEventListener("hidden.bs.toast", function () { el.remove(); });
      instance.show();
    } else {
      setTimeout(function () { el.remove(); }, 4200);
    }
  }

  function openModal(options) {
    const modalEl = document.getElementById("tfModal");
    if (!modalEl || !window.bootstrap) return;
    modalEl.querySelector(".modal-title").textContent = options.title || "";
    modalEl.querySelector(".modal-body").innerHTML = options.body || "";
    modalEl.querySelector(".modal-footer").innerHTML = options.footer || '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>';
    modalEl.querySelector(".modal-dialog").className = "modal-dialog modal-dialog-centered " + (options.size || "");
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  function closeModal() {
    const modalEl = document.getElementById("tfModal");
    if (modalEl && window.bootstrap) bootstrap.Modal.getOrCreateInstance(modalEl).hide();
  }

  /* ------------------------------------------------------------------------
     Live API helpers
     ------------------------------------------------------------------------ */
  function toastError(error) {
    const detail = error && error.details && error.details[0];
    const message = detail && detail.message ? detail.message : (error && error.message) || "Something went wrong.";
    toast("Action failed", message, "danger");
  }

  async function loadData() {
    const data = await window.TF_API.bootstrap();
    state.data = data;
    if (data.user) {
      state.user = data.user;
      window.TF_API.updateUser(data.user);
    }
    state.loading = false;
    updateChrome();
    return data;
  }

  async function reloadData() {
    await loadData();
    refreshView();
    renderNotifications();
    if (state.view === "livemap") mountLiveMap();
    if (state.view === "tracking") mountTrackingMap();
  }

  function updateChrome() {
    const warehouse = state.data.warehouse || EMPTY_DATA.warehouse;
    const bar = document.getElementById("occupancyBar");
    const label = document.getElementById("occupancyLabel");
    if (bar) bar.style.width = Math.max(0, Math.min(100, warehouse.occupancy || 0)) + "%";
    if (label) label.textContent = (warehouse.occupancy || 0) + "%";
    const title = document.getElementById("syncStatusTitle");
    if (title) title.textContent = "Live sync connected";
    const meta = document.getElementById("syncStatusMeta");
    if (meta) meta.textContent = can("shipment")
      ? "MySQL · " + (state.data.shipments || []).length + " shipments tracked"
      : "MySQL ledger connected";
    applyUser();
  }

  async function apiRequest(path, options) {
    try {
      return await window.TF_API.request(path, options);
    } catch (error) {
      if (error.status === 401) {
        window.TF_API.clearSession();
        window.location.replace("login.html");
        throw error;
      }
      throw error;
    }
  }

  function setFormBusy(form, busy) {
    const button = document.querySelector('button[form="' + form.id + '"]') ||
      form.querySelector('button[type="submit"]');
    if (!button) return;
    if (busy) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Working…';
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
    }
  }

  function spinnerView(message) {
    return '<div class="app-view"><div class="panel"><div class="empty-state py-5">' +
      '<span class="spinner-border text-success mb-3" role="status" aria-hidden="true"></span>' +
      '<h5>' + esc(message || "Loading live warehouse data…") + '</h5>' +
      '<p class="mb-0">Reading from the Waypoint MySQL ledger.</p></div></div></div>';
  }

  /* ------------------------------------------------------------------------
     Sidebar, user and notifications
     ------------------------------------------------------------------------ */
  function navCount(kind) {
    if (kind === "inbound") return state.data.receipts.filter(function (receipt) { return receipt.status !== "COMPLETED"; }).length;
    if (kind === "outbound") return state.data.orders.filter(function (order) { return ["ALLOCATED", "PICKING", "PACKED", "READY_TO_DISPATCH", "DRAFT"].indexOf(order.status) !== -1; }).length;
    if (kind === "stocktakes") return (state.data.stocktakes || []).filter(function (item) { return item.status === "SUBMITTED"; }).length;
    if (kind === "tracking") return state.data.exceptions.filter(function (exception) { return exception.status === "OPEN" || exception.status === "INVESTIGATING"; }).length;
    if (kind === "reports") return state.data.reportRuns.filter(function (run) { return run.status === "RUNNING"; }).length;
    if (kind === "admin") return state.data.users.filter(function (user) { return !user.active && !user.lastLogin; }).length;
    return 0;
  }

  function renderSidebar() {
    const host = document.getElementById("sidebarNav");
    if (!host) return;
    host.innerHTML = NAV_GROUPS.map(function (group) {
      const visible = group.items.filter(function (item) {
        if (item.anyPerm) return item.anyPerm.some(function (permission) { return can(permission); });
        return can(item.perm);
      });
      if (!visible.length) return "";
      return '<div class="sidebar-section">' + esc(group.label) + "</div>" +
        '<ul class="sidebar-nav">' + visible.map(function (item) {
          const count = item.count ? navCount(item.count) : 0;
          return '<li><a href="#' + esc(item.view) + '" data-view="' + esc(item.view) + '" class="' + (state.view === item.view ? "active" : "") + '"' + (state.view === item.view ? ' aria-current="page"' : "") + '>' +
            '<i class="fa-solid ' + esc(item.icon) + '"></i><span>' + esc(item.label) + "</span>" +
            (count > 0 ? '<span class="nav-count">' + count + "</span>" : "") + "</a></li>";
        }).join("") + "</ul>";
    }).join("");
  }

  function applyUser() {
    const user = state.user;
    ["userAvatar", "userNameNav", "userRoleNav", "userEmailNav"].forEach(function (id, index) {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = index === 0 ? user.initials : index === 1 ? user.name : index === 2 ? user.role : user.email;
    });
    const profileItem = document.getElementById("profileSettingsItem");
    if (profileItem) profileItem.style.display = can("admin") ? "" : "none";
  }

  function updateNotifBadge() {
    const unread = state.data.notifications.filter(function (notification) { return notification.unread; }).length;
    const badge = document.getElementById("notifBadge");
    if (!badge) return;
    badge.textContent = unread;
    badge.style.display = unread ? "flex" : "none";
  }

  function renderNotifications() {
    const host = document.getElementById("notifList");
    if (!host) return;
    host.innerHTML = state.data.notifications.map(function (notification) {
      return '<button type="button" class="notif-item w-100 border-0 bg-transparent text-start" data-action="read-notification" data-id="' + notification.id + '">' +
        '<span class="n-ico"><i class="fa-solid ' + esc(notification.icon) + '"></i></span>' +
        '<span class="n-copy"><strong>' + esc(notification.title) + "</strong><br>" + esc(notification.message) +
        '<small>' + esc(notification.time) + "</small></span>" +
        (notification.unread ? '<span class="ms-auto mt-1"><span class="pulse-dot" style="width:7px;height:7px"></span></span>' : "") +
      "</button>";
    }).join("");
    updateNotifBadge();
  }

  /* ------------------------------------------------------------------------
     Shell / view rendering
     ------------------------------------------------------------------------ */
  function showView(view) {
    if (!VIEW_META[view]) view = "dashboard";
    const meta = VIEW_META[view];
    if (meta.perm && !can(meta.perm)) {
      state.view = view;
      renderSidebar();
      renderDenied();
      return;
    }
    state.view = view;
    state.query = "";
    const search = document.getElementById("globalSearch");
    if (search) search.value = "";
    document.title = meta.title + " · Waypoint WMS";
    if (window.location.hash !== "#" + view) {
      try { history.replaceState(null, "", "#" + view); } catch (error) { window.location.hash = view; }
    }
    renderSidebar();
    renderView();
    closeSidebar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function refreshView() {
    renderSidebar();
    renderView();
    updateNotifBadge();
  }

  function renderView() {
    const root = document.getElementById("viewRoot");
    if (!root) return;
    if (state.clockTimer) {
      window.clearInterval(state.clockTimer);
      state.clockTimer = null;
    }
    const renderer = {
      dashboard: renderDashboard,
      floor: renderFloor,
      goods: renderGoods,
      inbound: renderInbound,
      inventory: renderInventory,
      stocktakes: renderStocktakes,
      outbound: renderOutbound,
      waves: renderWaves,
      tracking: renderTracking,
      livemap: renderLiveMap,
      reports: renderReports,
      admin: renderAdmin
    }[state.view] || renderDashboard;

    root.innerHTML = '<div class="app-view">' + renderer() + "</div>";

    if (state.view === "livemap") mountLiveMap();
    if (state.view === "tracking") mountTrackingMap();

    if (state.query) {
      const globalSearch = document.getElementById("globalSearch");
      if (globalSearch) globalSearch.value = state.query;
      $$("[data-table-search]").forEach(function (input) { input.value = state.query; });
      filterRows(state.query);
    }
    animateBars();
    if (state.view === "dashboard") startShiftClock();
    if (window.TF_PARALLAX) window.TF_PARALLAX.refresh();
  }

  function startShiftClock() {
    const initial = document.getElementById("shiftClock");
    if (!initial) return;
    const tick = function () {
      const time = document.getElementById("shiftClock");
      if (!time) {
        if (state.clockTimer) window.clearInterval(state.clockTimer);
        state.clockTimer = null;
        return;
      }
      const info = shiftInfo(new Date());
      time.textContent = pad2(info.clock.hour) + ":" + pad2(info.clock.minute);
      const seconds = document.getElementById("shiftClockSeconds");
      if (seconds) seconds.textContent = pad2(info.clock.second);
      const label = document.getElementById("shiftLabel");
      if (label) label.textContent = info.label;
      const windowLabel = document.getElementById("shiftWindow");
      if (windowLabel) windowLabel.textContent = info.window;
      const bar = document.getElementById("shiftProgress");
      if (bar) bar.style.width = info.progress + "%";
    };
    tick();
    state.clockTimer = window.setInterval(tick, 1000);
  }

  function renderDenied() {
    const root = document.getElementById("viewRoot");
    if (!root) return;
    root.innerHTML = '<div class="app-view"><div class="panel"><div class="empty-state py-5">' +
      '<i class="fa-solid fa-lock"></i><h5>You do not have access to this area</h5>' +
      '<p class="mb-3">Ask an administrator to grant the required permission.</p>' +
      '<a href="#dashboard" data-view="dashboard" class="btn btn-tf btn-sm">Back to dashboard</a>' +
      '</div></div></div>';
  }

  function pageHead(eyebrow, title, sub, actions) {
    return '<div class="page-head">' +
      '<div><div class="eyebrow">' + esc(eyebrow) + "</div><h1>" + esc(title) + "</h1>" +
      (sub ? '<div class="sub">' + sub + "</div>" : "") + "</div>" +
      (actions ? '<div class="page-actions">' + actions + "</div>" : "") +
      "</div>";
  }

  function filterBar(options) {
    return '<div class="filter-bar">' +
      (options.search === false ? "" : '<div class="search-mini"><i class="fa-solid fa-magnifying-glass"></i><input type="search" class="form-control" placeholder="' + esc(options.placeholder || "Search…") + '" data-table-search></div>') +
      (options.tabs || "") +
      (options.select || "") +
      (options.extra || "") +
      "</div>";
  }

  /* ------------------------------------------------------------------------
     Dashboard
     ------------------------------------------------------------------------ */
  function renderDashboard() {
    const d = state.data;
    const s = d.stats;
    const openReceipts = d.receipts.filter(function (receipt) { return receipt.status !== "COMPLETED"; });
    const queue = openReceipts.slice(0, 4);
    const openReceiptCount = openReceipts.length;
    const riskOrders = d.orders.filter(function (order) {
      return ["ALLOCATED", "PICKING", "PACKED", "READY_TO_DISPATCH"].indexOf(order.status) !== -1;
    }).slice(0, 4);
    const openOrderCount = Number(s.openOrders) || 0;
    const dueTodayCount = Number(s.dispatchDue) || 0;
    const openExceptionCount = Number(s.exceptions) || 0;
    const pendingPicks = (d.pickTasks || []).filter(function (task) { return task.status === "PENDING"; }).length;
    const readyToDispatch = d.orders.filter(function (order) { return order.status === "READY_TO_DISPATCH"; }).length;
    const onRoad = (d.shipments || []).filter(function (shipment) {
      return ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].indexOf(shipment.status) !== -1;
    }).length;
    const shift = shiftInfo(new Date());

    let focus;
    if (openExceptionCount && can("shipment")) {
      focus = {
        tone: "danger",
        icon: "fa-triangle-exclamation",
        tag: "Road watch",
        title: "Clear the exceptions first.",
        copy: countLabel(openExceptionCount, "shipment exception") + " still open. " + (dueTodayCount ? countLabel(dueTodayCount, "order") + " also due today." : "No orders are due today."),
        cta: "Open tracking",
        view: "tracking"
      };
    } else if (dueTodayCount && can("outbound")) {
      focus = {
        tone: "dispatch",
        icon: "fa-truck-fast",
        tag: "Outbound priority",
        title: "Dispatch is the critical path.",
        copy: countLabel(dueTodayCount, "order") + " due today, with " + countLabel(openOrderCount, "open order") + " still moving through pick and pack.",
        cta: "Open outbound",
        view: "outbound"
      };
    } else if (openReceiptCount && can("inbound")) {
      focus = {
        tone: "inbound",
        icon: "fa-truck-ramp-box",
        tag: "Dock watch",
        title: "Keep the dock moving.",
        copy: countLabel(openReceiptCount, "open receipt") + " at the dock. Clear put-away before the next arrival window.",
        cta: "Open inbound",
        view: "inbound"
      };
    } else {
      const steadyView = can("inventory") ? "inventory" : (can("reports") ? "reports" : "dashboard");
      focus = {
        tone: "steady",
        icon: "fa-circle-check",
        tag: "All clear",
        title: "The floor is in balance.",
        copy: "No shipment exceptions or same-day dispatch risks. The quiet window is a good time for counts and replenishment.",
        cta: steadyView === "inventory" ? "Open inventory" : (steadyView === "reports" ? "Open reports" : "Refresh overview"),
        view: steadyView
      };
    }

    const kpis =
      '<div class="command-kpis">' +
        '<div class="command-kpi"><div class="k-top"><span>Receiving today</span><i class="fa-solid fa-truck-ramp-box"></i></div><div class="k-figure">' + s.receivingToday + '</div><div class="k-note"><strong>' + esc(s.receivingDelta) + '</strong> vs yesterday</div></div>' +
        '<div class="command-kpi"><div class="k-top"><span>Open orders</span><i class="fa-solid fa-boxes-packing"></i></div><div class="k-figure">' + openOrderCount + '</div><div class="k-note"><strong>' + esc(s.openOrdersMeta) + '</strong> in the queue</div></div>' +
        '<div class="command-kpi is-warn"><div class="k-top"><span>Dispatch due</span><i class="fa-solid fa-clock"></i></div><div class="k-figure">' + dueTodayCount + '</div><div class="k-note"><strong>' + readyToDispatch + '</strong> ready now</div></div>' +
        '<div class="command-kpi is-alert"><div class="k-top"><span>Open exceptions</span><i class="fa-solid fa-triangle-exclamation"></i></div><div class="k-figure">' + openExceptionCount + '</div><div class="k-note"><strong>' + esc(s.exceptionsMeta) + '</strong> this shift</div></div>' +
      '</div>';

    const queueRows = queue.map(function (receipt) {
      const action = receipt.status === "PUTAWAY"
        ? '<button class="btn btn-sm btn-soft" data-action="putaway" data-receipt="' + receipt.no + '">Put away</button>'
        : '<button class="btn btn-sm btn-tf" data-action="receive" data-receipt="' + receipt.no + '">Receive</button>';
      return '<tr data-search="' + esc([receipt.no, receipt.customer, receipt.status, receipt.dock].join(" ")) + '">' +
        '<td data-label="Receipt"><span class="strong">' + esc(receipt.no) + '</span><div class="muted" style="font-size:.68rem">' + esc(receipt.customer) + "</div></td>" +
        '<td data-label="Status">' + statusBadge(receipt.status) + "</td>" +
        '<td class="muted" data-label="Dock">' + esc(receipt.dock) + "</td>" +
        '<td class="muted" data-label="Expected">' + esc(receipt.expected) + "</td>" +
        '<td class="text-end" data-label="Action">' + action + "</td></tr>";
    }).join("");

    const riskRows = riskOrders.map(function (order) {
      let action = '<button class="btn btn-sm btn-soft" data-action="view-order" data-order="' + order.no + '">View</button>';
      if (order.status === "READY_TO_DISPATCH") action = '<button class="btn btn-sm btn-tf" data-action="dispatch" data-order="' + order.no + '">Dispatch</button>';
      else if (order.status === "ALLOCATED" || order.status === "PICKING" || order.status === "PACKED") action = '<button class="btn btn-sm btn-soft" data-action="pick" data-order="' + order.no + '">Pick</button>';
      return '<tr data-search="' + esc([order.no, order.customer, order.status, order.priority].join(" ")) + '">' +
        '<td data-label="Order"><span class="strong">' + esc(order.no) + '</span><div class="muted" style="font-size:.68rem">' + esc(order.customer) + "</div></td>" +
        '<td data-label="Status">' + statusBadge(order.status) + "</td>" +
        '<td data-label="Progress"><div class="order-progress"><div class="progress-thin"><div class="progress-bar" style="width:' + order.progress + '%"></div></div><div class="progress-label"><span>' + order.progress + "%</span><span>" + esc(order.shipDate) + "</span></div></div></td>" +
        '<td class="text-end" data-label="Action">' + action + "</td></tr>";
    }).join("");

    const throughput = d.throughput;
    const inboundTotal = (throughput.inbound || []).reduce(function (sum, value) { return sum + Number(value || 0); }, 0);
    const outboundTotal = (throughput.outbound || []).reduce(function (sum, value) { return sum + Number(value || 0); }, 0);
    const maxThroughput = Math.max.apply(null, (throughput.inbound || []).concat(throughput.outbound || [], [1]));
    const bars = throughput.labels.map(function (label, index) {
      const inboundValue = Number(throughput.inbound[index] || 0);
      const outboundValue = Number(throughput.outbound[index] || 0);
      const inbound = Math.round((inboundValue / maxThroughput) * 100);
      const outbound = Math.round((outboundValue / maxThroughput) * 100);
      const title = label + " · Inbound " + inboundValue + " · Outbound " + outboundValue + " units";
      return '<div class="bar-group" title="' + esc(title) + '"><div class="bar-stack">' +
        '<div class="bar primary" data-h="' + inbound + '%" style="height:0"></div>' +
        '<div class="bar secondary" data-h="' + outbound + '%" style="height:0"></div>' +
        '</div><div class="bar-label">' + esc(label) + "</div></div>";
    }).join("");

    const alertHtml = d.alerts.length ? d.alerts.map(function (alert) {
      const icon = alert.severity === "danger" ? "fa-triangle-exclamation" : alert.severity === "info" ? "fa-clock" : "fa-box";
      return '<div class="alert-row"><div class="alert-ico ' + (alert.severity === "danger" ? "danger" : alert.severity === "info" ? "info" : "") + '"><i class="fa-solid ' + icon + '"></i></div>' +
        '<div class="alert-copy"><strong>' + esc(alert.title) + "</strong><small>" + esc(alert.description) + "</small></div></div>";
    }).join("") : '<div class="empty-state py-4"><i class="fa-solid fa-circle-check"></i><h5>All clear</h5><p>No alerts need a decision.</p></div>';

    const activity = d.audit.slice(0, 4).map(function (item) {
      const icon = item.action.indexOf("EXCEPTION") !== -1 ? "fa-triangle-exclamation" : item.action.indexOf("ADJUST") !== -1 ? "fa-sliders" : "fa-check";
      return '<li class="activity-item"><div class="activity-ico ' + (icon === "fa-triangle-exclamation" ? "warn" : "") + '"><i class="fa-solid ' + icon + '"></i></div>' +
        '<div class="activity-copy"><strong>' + esc(item.user) + "</strong> " + esc(item.detail) + '<div class="time">' + esc(item.time) + " · " + esc(item.entity) + "</div></div></li>";
    }).join("");

    const headActions =
      (can("inbound") ? '<button class="btn btn-ghost" data-action="new-receipt"><i class="fa-solid fa-plus me-1"></i>New receipt</button>' : "") +
      (can("outbound") ? '<button class="btn btn-ghost" data-action="new-order"><i class="fa-solid fa-arrow-up-from-bracket me-1"></i>Create order</button>' : "");
    const quickActions =
      ((can("inbound") || can("inventory") || can("outbound") || can("shipment")) ? '<button class="quick-action" data-view="floor"><i class="fa-solid fa-mobile-screen-button"></i>Floor mode</button>' : "") +
      (can("inbound") ? '<button class="quick-action" data-action="new-receipt"><i class="fa-solid fa-truck-ramp-box"></i>Receive goods</button>' : "") +
      (can("outbound") ? '<button class="quick-action" data-action="new-order"><i class="fa-solid fa-arrow-up-from-bracket"></i>Create order</button>' : "") +
      (can("inventory") ? '<button class="quick-action" data-action="transfer-stock"><i class="fa-solid fa-right-left"></i>Transfer stock</button>' : "") +
      (can("inventory") ? '<button class="quick-action" data-action="plan-stocktake"><i class="fa-solid fa-clipboard-check"></i>Plan stocktake</button>' : "");
    const quickBar = quickActions
      ? '<div class="quick-bar"><div class="quick-title"><span class="quick-symbol"><i class="fa-solid fa-bolt"></i></span><div><strong>Quick moves</strong><small>Jump straight into the next task</small></div></div><div class="quick-actions">' + quickActions + "</div></div>"
      : "";

    return '<section class="command-deck tone-' + esc(focus.tone) + '">' +
        '<div class="command-grid">' +
          '<div class="command-main">' +
            '<div class="command-topline"><span class="command-kicker"><span class="live-dot"></span>Operations overview</span><span class="command-context">' + esc(s.today) + " · " + esc(d.warehouse.name) + "</span></div>" +
            '<div class="focus-tag"><i class="fa-solid ' + esc(focus.icon) + '"></i>' + esc(focus.tag) + "</div>" +
            '<h1 class="command-title">' + esc(focus.title) + "</h1>" +
            '<p class="command-copy">' + esc(focus.copy) + "</p>" +
            '<div class="command-actions"><a href="#' + esc(focus.view) + '" data-view="' + esc(focus.view) + '" class="btn btn-lime">' + esc(focus.cta) + ' <i class="fa-solid fa-arrow-right"></i></a>' + headActions + "</div>" +
          "</div>" +
          '<aside class="command-side">' +
            '<div class="clock-card">' +
              '<div class="clock-head"><span><i class="fa-regular fa-clock"></i> Shanghai time</span><span class="clock-zone">UTC+8</span></div>' +
              '<div class="clock-time"><span id="shiftClock">' + pad2(shift.clock.hour) + ":" + pad2(shift.clock.minute) + '</span><small id="shiftClockSeconds">' + pad2(shift.clock.second) + "</small></div>" +
              '<div class="clock-date">' + esc(s.today) + "</div>" +
              '<div class="shift-line"><span id="shiftLabel">' + esc(shift.label) + '</span><span id="shiftWindow">' + esc(shift.window) + "</span></div>" +
              '<div class="shift-track"><i id="shiftProgress" style="width:' + shift.progress + '%"></i></div>' +
            "</div>" +
            '<div class="signal-row">' +
              '<div class="signal"><span class="signal-label">At dock</span><strong>' + openReceiptCount + '</strong><i class="fa-solid fa-truck-ramp-box"></i></div>' +
              '<div class="signal"><span class="signal-label">Pick line</span><strong>' + pendingPicks + '</strong><i class="fa-solid fa-clipboard-list"></i></div>' +
              '<div class="signal"><span class="signal-label">On road</span><strong>' + onRoad + '</strong><i class="fa-solid fa-route"></i></div>' +
            "</div>" +
          "</aside>" +
        "</div>" + kpis +
      "</section>" +
      quickBar +
      '<div class="row g-4">' +
        '<div class="col-xl-8">' +
          '<div class="panel mb-4"><div class="panel-head"><div><h3>Throughput this week</h3><div class="sub">Inbound ' + inboundTotal + " · Outbound " + outboundTotal + ' units</div></div>' +
            '<div class="bar-legend"><span class="legend-in"><i></i>Inbound</span><span class="legend-out"><i></i>Outbound</span></div></div>' +
            '<div class="panel-body"><div class="bar-chart">' + bars + "</div></div></div>" +
          '<div class="panel mb-4"><div class="panel-head"><div><h3>Inbound queue</h3><div class="sub">Receipts that need a hand</div></div><a href="#inbound" data-view="inbound" class="btn btn-sm btn-soft">View all</a></div>' +
            '<div class="table-wrap"><table class="data-table mobile-stack"><thead><tr><th>Receipt</th><th>Status</th><th>Dock</th><th>Expected</th><th></th></tr></thead><tbody>' + (queueRows || '<tr><td colspan="5"><div class="empty-state"><i class="fa-solid fa-inbox"></i><h5>No open receipts</h5><p>All arrivals are processed.</p></div></td></tr>') + "</tbody></table></div></div>" +
          '<div class="panel"><div class="panel-head"><div><h3>Outbound at risk</h3><div class="sub">Orders with a ship date in the next 24 hours</div></div><a href="#outbound" data-view="outbound" class="btn btn-sm btn-soft">View all</a></div>' +
            '<div class="table-wrap"><table class="data-table mobile-stack"><thead><tr><th>Order</th><th>Status</th><th>Progress</th><th></th></tr></thead><tbody>' + (riskRows || '<tr><td colspan="4"><div class="empty-state"><i class="fa-solid fa-truck-fast"></i><h5>No orders at risk</h5><p>The dispatch queue is clear.</p></div></td></tr>') + "</tbody></table></div></div>" +
        "</div>" +
        '<div class="col-xl-4">' +
          '<div class="panel mb-4"><div class="panel-head"><div><h3>Stock health</h3><div class="sub">Available vs watch vs blocked</div></div></div><div class="panel-body d-flex align-items-center gap-4">' +
            '<div class="donut" style="background:conic-gradient(#1f9d63 0 ' + s.healthyPercent + '%, #f2b84b ' + s.healthyPercent + '% ' + (s.healthyPercent + s.watchPercent) + '%, #e5ece8 ' + (s.healthyPercent + s.watchPercent) + '% 100%)"><div class="donut-label"><strong>' + s.healthyPercent + '%</strong><span>healthy</span></div></div>' +
            '<div class="small"><div class="d-flex align-items-center gap-2 mb-2"><span style="width:8px;height:8px;border-radius:2px;background:#1f9d63"></span><span>Healthy</span><strong class="ms-auto">' + s.healthyPercent + '%</strong></div>' +
            '<div class="d-flex align-items-center gap-2 mb-2"><span style="width:8px;height:8px;border-radius:2px;background:#f2b84b"></span><span>Watch</span><strong class="ms-auto">' + s.watchPercent + '%</strong></div>' +
            '<div class="d-flex align-items-center gap-2"><span style="width:8px;height:8px;border-radius:2px;background:#e5ece8"></span><span>Blocked</span><strong class="ms-auto">' + s.blockedPercent + '%</strong></div>' +
            '<div class="mt-3 pt-3 border-top"><div class="d-flex justify-content-between"><span class="text-muted">Occupancy</span><strong>' + esc(d.warehouse.occupancy) + '%</strong></div><div class="progress-thin mt-1"><div class="progress-bar" style="width:' + esc(d.warehouse.occupancy) + '%"></div></div></div></div>' +
          "</div></div>" +
          '<div class="panel panel-ink mb-4"><div class="panel-head"><div><h3>Signal board</h3><div class="sub">Needs a decision</div></div><a href="#inventory" data-view="inventory" class="btn btn-sm btn-ghost">Open</a></div><div class="panel-body">' + alertHtml + "</div></div>" +
          '<div class="panel"><div class="panel-head"><div><h3>Recent activity</h3><div class="sub">Audit trail</div></div><a href="#admin" data-view="admin" class="btn btn-sm btn-soft">Audit</a></div><div class="panel-body"><ul class="activity-list">' + activity + "</ul></div></div>" +
        "</div>" +
      "</div>";
  }

  /* ------------------------------------------------------------------------
     Floor mode
     ------------------------------------------------------------------------ */
  function floorEmpty(message) {
    return '<div class="floor-empty"><i class="fa-solid fa-circle-check"></i><span>' + esc(message) + "</span></div>";
  }

  function floorRow(title, sub, actionHtml) {
    return '<div class="floor-row"><div class="floor-row-main"><strong>' + title + "</strong><small>" + sub + "</small></div>" + actionHtml + "</div>";
  }

  function renderFloor() {
    const firstName = String((state.user && state.user.name) || "team").split(/\s+/)[0];
    const receipts = state.data.receipts.filter(function (receipt) { return receipt.status !== "COMPLETED"; });
    const putaway = receipts.filter(function (receipt) { return receipt.status === "PUTAWAY"; });
    const pendingPicks = state.data.pickTasks.filter(function (task) { return task.status === "PENDING"; });
    const readyOrders = state.data.orders.filter(function (order) { return order.status === "READY_TO_DISPATCH"; });
    const lowStock = state.data.products.filter(function (product) { return productStatus(product) === "LOW STOCK"; });
    const counts = (state.data.stocktakes || []).filter(function (item) { return item.status === "SUBMITTED"; });
    const waves = (state.data.waves || []).filter(function (item) { return ["OPEN", "PICKING", "READY_TO_PACK"].indexOf(item.status) !== -1; });
    const openExceptions = state.data.exceptions.filter(function (exception) { return exception.status !== "RESOLVED"; });
    const cards = [];

    if (can("inbound")) {
      const rows = receipts.slice(0, 3).map(function (receipt) {
        const isPutaway = receipt.status === "PUTAWAY";
        return floorRow(
          esc(receipt.no),
          esc(receipt.customer) + " · " + esc(receipt.status.replace(/_/g, " ").toLowerCase()),
          '<button class="btn btn-sm ' + (isPutaway ? "btn-soft" : "btn-tf") + '" data-action="' + (isPutaway ? "putaway" : "receive") + '" data-receipt="' + esc(receipt.no) + '">' + (isPutaway ? "Put away" : "Receive") + "</button>"
        );
      }).join("");
      cards.push('<section class="floor-card">' +
        '<div class="floor-card-head"><span class="floor-ico"><i class="fa-solid fa-truck-ramp-box"></i></span><div><h3>Inbound dock</h3><p>' + receipts.length + " waiting · " + putaway.length + ' ready to put away</p></div><span class="floor-count">' + receipts.length + "</span></div>" +
        '<div class="floor-list">' + (rows || floorEmpty("The dock is clear.")) + "</div>" +
        '<div class="floor-card-foot"><a href="#inbound" data-view="inbound" class="btn btn-sm btn-soft">Open inbound</a><button class="btn btn-sm btn-soft" data-action="floor-scan" data-mode="receipt"><i class="fa-solid fa-barcode me-1"></i>Scan receipt</button></div>' +
      "</section>");
    }

    if (can("inventory")) {
      const rows = lowStock.slice(0, 3).map(function (product) {
        return floorRow(
          esc(product.name),
          esc(product.sku) + " · " + available(product) + " available at " + esc(product.location),
          '<button class="btn btn-sm btn-tf" data-action="reorder" data-sku="' + esc(product.sku) + '">Reorder</button>'
        );
      }).join("");
      cards.push('<section class="floor-card">' +
        '<div class="floor-card-head"><span class="floor-ico amber"><i class="fa-solid fa-boxes-stacked"></i></span><div><h3>Stock on the floor</h3><p>' + lowStock.length + " low-stock SKUs · " + counts.length + ' counts awaiting approval</p></div><span class="floor-count">' + state.data.products.length + "</span></div>" +
        '<div class="floor-list">' + (rows || floorEmpty("No low-stock products.")) + "</div>" +
        '<div class="floor-card-foot"><a href="#inventory" data-view="inventory" class="btn btn-sm btn-soft">Open inventory</a><a href="#stocktakes" data-view="stocktakes" class="btn btn-sm btn-soft">Stocktakes</a><button class="btn btn-sm btn-soft" data-action="floor-scan"><i class="fa-solid fa-barcode me-1"></i>Scan stock</button></div>' +
      "</section>");
    }

    if (can("outbound")) {
      const rows = pendingPicks.slice(0, 4).map(function (task) {
        return floorRow(
          esc(task.sku) + " · " + task.qty + " units",
          esc(task.location) + " · " + esc(task.orderNo) + " · " + esc(task.lot),
          '<button class="btn btn-sm btn-tf" data-action="floor-confirm-task" data-task="' + esc(task.no) + '" data-code="' + esc(task.sku) + '">Confirm</button>'
        );
      }).join("");
      const dispatchRows = readyOrders.slice(0, 2).map(function (order) {
        return floorRow(esc(order.no), esc(order.customer) + " · ready to dispatch", '<button class="btn btn-sm btn-tf" data-action="dispatch" data-order="' + esc(order.no) + '">Dispatch</button>');
      }).join("");
      cards.push('<section class="floor-card">' +
        '<div class="floor-card-head"><span class="floor-ico blue"><i class="fa-solid fa-clipboard-list"></i></span><div><h3>Pick &amp; pack</h3><p>' + pendingPicks.length + " pick tasks · " + readyOrders.length + ' ready to dispatch</p></div><span class="floor-count">' + pendingPicks.length + "</span></div>" +
        '<div class="floor-list">' + (rows || floorEmpty("No pick tasks waiting.")) + dispatchRows + "</div>" +
        '<div class="floor-card-foot"><a href="#outbound" data-view="outbound" class="btn btn-sm btn-soft">Open outbound</a><a href="#waves" data-view="waves" class="btn btn-sm btn-soft">Waves</a><button class="btn btn-sm btn-soft" data-action="floor-scan"><i class="fa-solid fa-barcode me-1"></i>Scan task</button></div>' +
      "</section>");
    }

    if (can("shipment")) {
      cards.push('<section class="floor-card">' +
        '<div class="floor-card-head"><span class="floor-ico red"><i class="fa-solid fa-location-dot"></i></span><div><h3>On the road</h3><p>' + openExceptions.length + " open exceptions · " + state.data.shipments.length + ' shipments tracked</p></div><span class="floor-count">' + openExceptions.length + "</span></div>" +
        '<div class="floor-list">' + (openExceptions.slice(0, 3).map(function (exception) {
          return floorRow(esc(exception.shipment), esc(exception.type) + " · " + esc(exception.description), '<button class="btn btn-sm btn-soft" data-action="resolve-exception" data-id="' + exception.id + '">Resolve</button>');
        }).join("") || floorEmpty("No open shipment exceptions.")) + "</div>" +
        '<div class="floor-card-foot"><a href="#tracking" data-view="tracking" class="btn btn-sm btn-soft">Open tracking</a><a href="#livemap" data-view="livemap" class="btn btn-sm btn-soft">Live map</a></div>' +
      "</section>");
    }

    return '<div class="floor-view">' +
      '<section class="floor-hero">' +
        '<div class="floor-hero-copy"><span class="floor-eyebrow"><i class="fa-solid fa-mobile-screen-button"></i>Touch-first workspace</span>' +
          '<h1>Ready, ' + esc(firstName) + '?</h1>' +
          '<p>Scan a product, location, receipt, order or pick task. Everything you need for the next move is one scan away.</p>' +
          '<div class="floor-hero-tags"><span><i class="fa-solid fa-shield-halved"></i>' + esc(state.user.role) + '</span><span><i class="fa-regular fa-clock"></i>' + esc(state.data.stats.today) + "</span></div>" +
        "</div>" +
        '<div class="floor-scan-box">' +
          '<form class="floor-lookup" data-floor-lookup><i class="fa-solid fa-barcode"></i><input name="code" id="floorScanCode" placeholder="Scan or type any warehouse code" autocomplete="off"><button class="btn btn-tf" type="submit">Look up</button></form>' +
          '<button class="btn floor-camera" type="button" data-action="floor-scan"><i class="fa-solid fa-camera"></i>Use camera</button>' +
          '<div class="floor-hint"><i class="fa-solid fa-circle-info"></i>Manual entry works on any connection. Camera scanning needs HTTPS or localhost.</div>' +
        "</div>" +
      "</section>" +
      '<div class="floor-stat-grid">' +
        '<div class="floor-stat"><span>Dock waiting</span><strong>' + receipts.length + '</strong><small>' + putaway.length + " ready for put-away</small></div>" +
        '<div class="floor-stat"><span>Pick tasks</span><strong>' + pendingPicks.length + '</strong><small>' + readyOrders.length + " orders ready to dispatch</small></div>" +
        '<div class="floor-stat"><span>Counts to review</span><strong>' + counts.length + '</strong><small>' + waves.length + " open waves</small></div>" +
        '<div class="floor-stat"><span>Stock on hand</span><strong>' + Number(state.data.stats.onHand || 0).toLocaleString() + '</strong><small>' + lowStock.length + " low-stock SKUs</small></div>" +
      "</div>" +
      (cards.length ? '<div class="floor-grid">' + cards.join("") + "</div>" : '<div class="panel"><div class="empty-state py-5"><i class="fa-solid fa-user-lock"></i><h5>No floor tasks for this role</h5><p class="mb-0">Ask a manager to add warehouse permissions to your account.</p></div></div>') +
    "</div>";
  }

  /* ------------------------------------------------------------------------
     Goods
     ------------------------------------------------------------------------ */
  function renderGoods() {
    const products = state.data.products.filter(function (product) {
      if (state.filters.category && product.category !== state.filters.category) return false;
      if (state.filters.goodsStatus === "LOW" && productStatus(product) !== "LOW STOCK") return false;
      if (state.filters.goodsStatus === "AVAILABLE" && productStatus(product) !== "AVAILABLE") return false;
      return true;
    });
    const categories = Array.from(new Set(state.data.products.map(function (product) { return product.category; })));
    const lowCount = state.data.products.filter(function (product) { return productStatus(product) === "LOW STOCK"; }).length;
    const rows = products.map(function (product) {
      return '<tr data-search="' + esc([product.sku, product.name, product.category, product.location, product.lot, productStatus(product)].join(" ")) + '">' +
        '<td><span class="sku">' + esc(product.sku) + '</span></td>' +
        '<td><span class="strong">' + esc(product.name) + '</span><div class="muted" style="font-size:.68rem">' + esc(product.barcode) + "</div></td>" +
        '<td class="muted">' + esc(product.category) + "</td>" +
        '<td><span class="strong">' + available(product) + '</span><div class="muted" style="font-size:.68rem">of ' + product.onHand + " on hand</div></td>" +
        '<td class="muted">' + esc(product.location) + "</td>" +
        "<td>" + statusBadge(productStatus(product)) + "</td>" +
        '<td class="text-end"><div class="row-actions">' +
          '<button class="btn btn-sm btn-soft" data-action="view-product" data-sku="' + esc(product.sku) + '">View</button>' +
          '<button class="btn btn-sm btn-soft" data-action="adjust-stock" data-sku="' + esc(product.sku) + '">Adjust</button>' +
        "</div></td></tr>";
    }).join("");

    return pageHead("Goods registration", "Products & SKU master", "One record for every item that moves through the hub.",
      '<button class="btn btn-soft" data-action="print-labels"><i class="fa-solid fa-print me-1"></i>Labels</button>' +
      '<button class="btn btn-soft" data-action="export-products"><i class="fa-solid fa-download me-1"></i>Export</button>' +
      '<button class="btn btn-tf" data-action="add-product"><i class="fa-solid fa-plus me-1"></i>Add product</button>') +
      '<div class="stat-strip">' +
        statTile("Active SKUs", state.data.products.length, "Across " + categories.length + " categories") +
        statTile("Low stock", lowCount, "Needs replenishment", "down") +
        statTile("Inventory value", compactMoney(inventoryValue()), "At current unit cost") +
        statTile("Locations used", state.data.warehouse.used + " / " + state.data.warehouse.locations, state.data.warehouse.occupancy + "% occupancy") +
      "</div>" +
      '<div class="panel"><div class="panel-head"><div><h3>Product catalogue</h3><div class="sub">Search, filter, and adjust stock</div></div></div>' +
        filterBar({
          placeholder: "Search SKU, product, category, location…",
          select: '<select class="form-select ms-auto" data-filter-category><option value="">All categories</option>' +
            categories.map(function (category) { return '<option value="' + esc(category) + '"' + selectedAttr(category, state.filters.category) + ">" + esc(category) + "</option>"; }).join("") + "</select>" +
            '<select class="form-select" data-filter-goods-status><option value="ALL">All status</option><option value="AVAILABLE"' + selectedAttr("AVAILABLE", state.filters.goodsStatus) + ">Available</option><option value=\"LOW\"" + selectedAttr("LOW", state.filters.goodsStatus) + ">Low stock</option></select>"
        }) +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>SKU</th><th>Product</th><th>Category</th><th>Available</th><th>Location</th><th>Status</th><th></th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-box-open"></i><h5>No products match</h5><p>Try a different category or search term.</p></div></td></tr>') +
        "</tbody></table></div>" +
      "</div>";
  }

  /* ------------------------------------------------------------------------
     Inbound
     ------------------------------------------------------------------------ */
  function renderInbound() {
    const filter = state.filters.receipt;
    const receipts = state.data.receipts.filter(function (receipt) {
      return filter === "ALL" || receipt.status === filter;
    });
    const counts = {
      expected: state.data.receipts.filter(function (receipt) { return receipt.status !== "COMPLETED"; }).length,
      receiving: state.data.receipts.filter(function (receipt) { return receipt.status === "RECEIVING"; }).length,
      putaway: state.data.receipts.filter(function (receipt) { return receipt.status === "PUTAWAY"; }).length,
      completed: state.data.receipts.filter(function (receipt) { return receipt.status === "COMPLETED"; }).length
    };
    const rows = receipts.map(function (receipt) {
      const lines = receipt.lines.length;
      let action = '<button class="btn btn-sm btn-soft" data-action="view-receipt" data-receipt="' + receipt.no + '">View</button>';
      if (receipt.status === "ARRIVED" || receipt.status === "RECEIVING") {
        action = '<button class="btn btn-sm btn-tf" data-action="receive" data-receipt="' + receipt.no + '">Receive</button>';
      } else if (receipt.status === "PUTAWAY") {
        action = '<button class="btn btn-sm btn-soft" data-action="putaway" data-receipt="' + receipt.no + '">Put away</button>';
      }
      return '<tr data-search="' + esc([receipt.no, receipt.customer, receipt.status, receipt.dock, receipt.expected].join(" ")) + '">' +
        '<td><span class="strong">' + esc(receipt.no) + '</span><div class="muted" style="font-size:.68rem">' + esc(receipt.customer) + "</div></td>" +
        "<td>" + statusBadge(receipt.status) + "</td>" +
        '<td class="muted">' + esc(receipt.expected) + "</td>" +
        '<td class="muted">' + esc(receipt.dock) + "</td>" +
        '<td class="muted">' + lines + " line" + (lines === 1 ? "" : "s") + "</td>" +
        '<td class="text-end">' + action + "</td></tr>";
    }).join("");

    return pageHead("Inbound management", "Receiving & put-away", "From dock arrival to a confirmed storage location.",
      '<button class="btn btn-soft" data-action="new-receipt"><i class="fa-solid fa-plus me-1"></i>New receipt</button>') +
      '<div class="stat-strip">' +
        statTile("Open receipts", counts.expected, "Expected today") +
        statTile("Receiving now", counts.receiving, "At the dock", "down") +
        statTile("Ready to put away", counts.putaway, "Awaiting location") +
        statTile("Completed", counts.completed, "This week") +
      "</div>" +
      '<div class="panel"><div class="panel-head"><div><h3>Receipt queue</h3><div class="sub">Scan, count, quality-check, put away</div></div></div>' +
        filterBar({
          placeholder: "Search receipt, customer, dock…",
          tabs: '<div class="filter-tabs">' +
            ["ALL", "ARRIVED", "RECEIVING", "PUTAWAY", "COMPLETED"].map(function (value) {
              return '<button class="filter-tab ' + (filter === value ? "active" : "") + '" data-receipt-filter="' + value + '">' + (value === "ALL" ? "All" : value.charAt(0) + value.slice(1).toLowerCase()) + "</button>";
            }).join("") + "</div>"
        }) +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt</th><th>Status</th><th>Expected</th><th>Dock</th><th>Lines</th><th></th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-inbox"></i><h5>No receipts in this state</h5><p>Try another filter.</p></div></td></tr>') +
        "</tbody></table></div></div>";
  }

  /* ------------------------------------------------------------------------
     Stocktakes
     ------------------------------------------------------------------------ */
  function stocktakeBadge(status) {
    const map = {
      OPEN: ["badge-blue", "Planned"],
      SUBMITTED: ["badge-amber", "Awaiting approval"],
      APPROVED: ["badge-green", "Approved"],
      REJECTED: ["badge-red", "Rejected"],
      CANCELLED: ["badge-grey", "Cancelled"]
    };
    const item = map[status] || ["badge-grey", status];
    return '<span class="badge-soft ' + item[0] + '"><span class="status-dot"></span>' + esc(item[1]) + "</span>";
  }

  function stocktakeScopeLabel(item) {
    if (item.scope === "ZONE") return "Zone " + (item.zone || "—");
    if (item.scope === "CATEGORY") return item.category || "Category";
    if (item.scope === "PRODUCT") return (item.lines[0] && item.lines[0].sku) || "Product";
    return "All stock";
  }

  function renderStocktakes() {
    const items = state.data.stocktakes || [];
    const planned = items.filter(function (item) { return item.status === "OPEN"; });
    const submitted = items.filter(function (item) { return item.status === "SUBMITTED"; });
    const approved = items.filter(function (item) { return item.status === "APPROVED"; });
    const variance = submitted.reduce(function (sum, item) { return sum + Number(item.varianceUnits || 0); }, 0);
    const rows = items.map(function (item) {
      let actions = "";
      if (item.status === "OPEN") {
        actions = '<button class="btn btn-sm btn-tf" data-action="count-stocktake" data-no="' + esc(item.no) + '">Count</button>' +
          '<button class="btn btn-sm btn-soft text-danger" data-action="cancel-stocktake" data-no="' + esc(item.no) + '">Cancel</button>';
      } else if (item.status === "SUBMITTED") {
        actions = can("admin")
          ? '<button class="btn btn-sm btn-tf" data-action="count-stocktake" data-no="' + esc(item.no) + '">Recount</button><button class="btn btn-sm btn-soft" data-action="review-stocktake" data-no="' + esc(item.no) + '">Review</button>'
          : '<span class="muted" style="font-size:.68rem">Waiting for a manager</span>';
      } else if (item.status === "REJECTED") {
        actions = '<button class="btn btn-sm btn-tf" data-action="count-stocktake" data-no="' + esc(item.no) + '">Recount</button><button class="btn btn-sm btn-soft" data-action="review-stocktake" data-no="' + esc(item.no) + '">View</button>';
      } else {
        actions = '<button class="btn btn-sm btn-soft" data-action="review-stocktake" data-no="' + esc(item.no) + '">View</button>';
      }
      const progress = item.lineCount ? Math.round((item.countedCount / item.lineCount) * 100) : 0;
      return '<tr data-search="' + esc([item.no, item.status, stocktakeScopeLabel(item), item.createdBy].join(" ")) + '">' +
        '<td data-label="Stocktake"><span class="strong">' + esc(item.no) + '</span><div class="muted" style="font-size:.66rem">' + esc(item.created) + " · " + esc(item.createdBy) + "</div></td>" +
        '<td data-label="Scope">' + esc(stocktakeScopeLabel(item)) + '<div class="muted" style="font-size:.66rem">' + item.lineCount + " lines" + (item.dueLabel ? " · due " + esc(item.dueLabel) : "") + "</div></td>" +
        '<td data-label="Progress"><div class="order-progress"><div class="progress-thin"><div class="progress-bar" style="width:' + progress + '%"></div></div><div class="progress-label"><span>' + item.countedCount + "/" + item.lineCount + "</span><span>" + progress + "%</span></div></div></td>" +
        '<td data-label="Variance"><span class="' + (Number(item.varianceUnits) ? "stocktake-variance" : "muted") + '">' + (Number(item.varianceUnits) ? (Number(item.varianceUnits) > 0 ? "+" : "") + item.varianceUnits : "—") + "</span></td>" +
        '<td data-label="Status">' + stocktakeBadge(item.status) + "</td>" +
        '<td class="text-end" data-label="Action"><div class="row-actions">' + actions + "</div></td></tr>";
    }).join("");

    return pageHead("Inventory management", "Stocktakes & approvals", "Count by zone, category or product; post adjustments only after a manager approves.", '<button class="btn btn-tf" data-action="plan-stocktake"><i class="fa-solid fa-clipboard-check me-1"></i>Plan stocktake</button><a href="#inventory" data-view="inventory" class="btn btn-soft"><i class="fa-solid fa-warehouse me-1"></i>Inventory</a>') +
      '<div class="stat-strip">' +
        statTile("Planned counts", planned.length, "Ready to count") +
        statTile("Awaiting approval", submitted.length, variance + " units in variance", submitted.length ? "down" : "up") +
        statTile("Approved", approved.length, "Posted to the stock ledger") +
        statTile("Count register", items.length, "All stocktakes") +
      "</div>" +
      '<div class="panel"><div class="panel-head"><div><h3>Count register</h3><div class="sub">Counts are posted only after manager approval</div></div><span class="badge-soft badge-amber">' + submitted.length + " awaiting review</span></div>" +
        '<div class="table-wrap"><table class="data-table mobile-stack"><thead><tr><th>Stocktake</th><th>Scope</th><th>Progress</th><th>Variance</th><th>Status</th><th></th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-clipboard-check"></i><h5>No stocktakes yet</h5><p>Plan a count to get started.</p></div></td></tr>') +
        "</tbody></table></div></div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>How approval works</h3><div class="sub">A clean audit trail for every count</div></div><span class="badge-soft badge-green"><i class="fa-solid fa-lock me-1"></i>Controlled</span></div>' +
        '<div class="panel-body"><div class="stocktake-flow">' +
          '<div class="stocktake-step"><span>1</span><div><strong>Plan</strong><p>Choose a zone, category or product. The system snapshots the stock lines.</p></div></div>' +
          '<div class="stocktake-step"><span>2</span><div><strong>Count</strong><p>A clerk enters the physical quantity for every location and lot.</p></div></div>' +
          '<div class="stocktake-step"><span>3</span><div><strong>Approve</strong><p>A manager reviews variances. Approval posts the adjustments and creates movement history.</p></div></div>' +
        "</div></div></div>";
  }

  /* ------------------------------------------------------------------------
     Inventory
     ------------------------------------------------------------------------ */
  function inventoryExpiryBucket(product) {
    return (product.buckets || []).filter(function (bucket) { return bucket.expiry; }).sort(function (a, b) {
      return String(a.expiry).localeCompare(String(b.expiry));
    })[0] || null;
  }

  function adjustmentBadge(status) {
    const map = {
      PENDING: ["badge-amber", "Pending"],
      APPROVED: ["badge-green", "Approved"],
      REJECTED: ["badge-red", "Rejected"],
      CANCELLED: ["badge-grey", "Cancelled"]
    };
    const item = map[status] || ["badge-grey", status];
    return '<span class="badge-soft ' + item[0] + '"><span class="status-dot"></span>' + esc(item[1]) + "</span>";
  }

  function replenishmentBadge(status) {
    const map = {
      OPEN: ["badge-amber", "Open"],
      ORDERED: ["badge-blue", "Ordered"],
      PARTIALLY_RECEIVED: ["badge-amber", "Partially received"],
      RECEIVED: ["badge-green", "Received"],
      CANCELLED: ["badge-grey", "Cancelled"]
    };
    const item = map[status] || ["badge-grey", status];
    return '<span class="badge-soft ' + item[0] + '"><span class="status-dot"></span>' + esc(item[1]) + "</span>";
  }

  function renderInventory() {
    const filter = state.filters.inventory;
    const products = state.data.products.filter(function (product) {
      if (filter === "LOW") return productStatus(product) === "LOW STOCK";
      if (filter === "EXPIRING") {
        const bucket = inventoryExpiryBucket(product);
        if (!bucket) return false;
        return new Date(bucket.expiry + "T23:59:59").getTime() <= Date.now() + 45 * 86400000;
      }
      if (filter === "ALLOCATED") return product.allocated > 0;
      return true;
    });
    const totalOnHand = state.data.products.reduce(function (sum, product) { return sum + product.onHand; }, 0);
    const totalAllocated = state.data.products.reduce(function (sum, product) { return sum + product.allocated; }, 0);
    const lowCount = state.data.products.filter(function (product) { return productStatus(product) === "LOW STOCK"; }).length;
    const adjustments = state.data.adjustments || [];
    const pendingAdjustments = adjustments.filter(function (item) { return item.status === "PENDING"; });
    const quarantined = [];
    state.data.products.forEach(function (product) {
      (product.buckets || []).forEach(function (bucket) {
        if (bucket.damaged > 0) quarantined.push({ product: product, bucket: bucket });
      });
    });
    const rows = products.map(function (product) {
      const hasExpired = (product.buckets || []).some(function (bucket) { return bucket.expired && bucket.onHand > 0; });
      const expiryBucket = inventoryExpiryBucket(product);
      const expiry = expiryBucket ? expiryBucket.expiry : null;
      return '<tr data-search="' + esc([product.sku, product.name, product.location, product.lot, product.expiry, productStatus(product)].join(" ")) + '">' +
        '<td><span class="strong">' + esc(product.name) + '</span><div class="sku mt-1">' + esc(product.sku) + "</div></td>" +
        '<td><span class="strong">' + esc(product.location) + '</span><div class="muted" style="font-size:.68rem">' + esc(product.lot) + "</div></td>" +
        '<td><span class="strong">' + product.onHand + '</span><div class="muted" style="font-size:.68rem">' + product.allocated + " allocated</div></td>" +
        '<td><span class="strong" style="color:var(--tf-green-deep)">' + available(product) + "</span></td>" +
        '<td class="muted">' + esc(fmtDateInput(expiry)) + "</td>" +
        "<td>" + statusBadge(productStatus(product)) + (hasExpired ? '<div class="mt-1"><span class="badge-soft badge-red">Expired stock</span></div>' : "") + "</td>" +
        '<td class="text-end"><div class="row-actions">' +
          '<button class="btn btn-sm btn-soft" data-action="stock-card" data-sku="' + esc(product.sku) + '">Card</button>' +
          '<button class="btn btn-sm btn-soft" data-action="transfer-stock" data-sku="' + esc(product.sku) + '">Transfer</button>' +
          '<button class="btn btn-sm btn-soft" data-action="cycle-count" data-sku="' + esc(product.sku) + '">Count</button>' +
          '<button class="btn btn-sm btn-soft" data-action="adjust-stock" data-sku="' + esc(product.sku) + '">Adjust</button>' +
          (productStatus(product) === "LOW STOCK" ? '<button class="btn btn-sm btn-tf" data-action="reorder" data-sku="' + esc(product.sku) + '">Reorder</button>' : "") +
        "</div></td></tr>";
    }).join("");

    const requests = state.data.replenishment || [];
    const adjustmentRows = adjustments.map(function (item) {
      const actions = item.status === "PENDING"
        ? (can("admin")
          ? '<button class="btn btn-sm btn-tf" data-action="review-adjustment" data-no="' + esc(item.no) + '">Review</button>'
          : '<button class="btn btn-sm btn-soft text-danger" data-action="cancel-adjustment" data-no="' + esc(item.no) + '">Cancel</button>')
        : '<button class="btn btn-sm btn-soft" data-action="review-adjustment" data-no="' + esc(item.no) + '">View</button>';
      return '<tr data-search="' + esc([item.no, item.sku, item.name, item.status, item.reason].join(" ")) + '">' +
        '<td data-label="Adjustment"><span class="strong">' + esc(item.no) + '</span><div class="muted" style="font-size:.66rem">' + esc(item.created) + " · " + esc(item.requestedBy) + "</div></td>" +
        '<td data-label="Product">' + esc(item.name) + '<div class="muted" style="font-size:.66rem">' + esc(item.sku) + "</div></td>" +
        '<td data-label="Delta"><span class="' + (item.delta < 0 ? "stocktake-variance" : "") + '">' + (item.delta > 0 ? "+" : "") + item.delta + "</span></td>" +
        '<td data-label="Reason">' + esc(item.reason) + "</td>" +
        '<td data-label="Status">' + adjustmentBadge(item.status) + "</td>" +
        '<td class="text-end" data-label="Action"><div class="row-actions">' + actions + "</div></td></tr>";
    }).join("");
    const quarantineRows = quarantined.map(function (entry) {
      const product = entry.product;
      const bucket = entry.bucket;
      return '<tr data-search="' + esc([product.sku, product.name, bucket.location, bucket.lot].join(" ")) + '">' +
        '<td data-label="Product"><span class="strong">' + esc(product.name) + '</span><div class="muted" style="font-size:.66rem">' + esc(product.sku) + "</div></td>" +
        '<td data-label="Location">' + esc(bucket.location) + '<div class="muted" style="font-size:.66rem">' + esc(bucket.lot) + "</div></td>" +
        '<td data-label="On hand">' + bucket.onHand + "</td>" +
        '<td data-label="Damaged"><span class="stocktake-variance">' + bucket.damaged + "</span></td>" +
        '<td data-label="Expiry">' + esc(fmtDateInput(bucket.expiry)) + "</td>" +
        '<td class="text-end" data-label="Action"><div class="row-actions">' +
          '<button class="btn btn-sm btn-soft" data-action="release-quarantine" data-sku="' + esc(product.sku) + '" data-location="' + esc(bucket.location) + '" data-lot="' + esc(bucket.lot) + '">Release</button>' +
          '<button class="btn btn-sm btn-soft text-danger" data-action="dispose-quarantine" data-sku="' + esc(product.sku) + '" data-location="' + esc(bucket.location) + '" data-lot="' + esc(bucket.lot) + '">Dispose</button>' +
        "</div></td></tr>";
    }).join("");
    const requestRows = requests.map(function (request) {
      let actions = "";
      if (request.status === "OPEN") {
        actions = '<button class="btn btn-sm btn-tf" data-action="purchase-order" data-id="' + request.id + '">Create PO</button>' +
          '<button class="btn btn-sm btn-soft text-danger" data-action="update-replenishment" data-id="' + request.id + '" data-status="CANCELLED">Cancel</button>';
      } else if (request.status === "ORDERED" || request.status === "PARTIALLY_RECEIVED") {
        actions = '<button class="btn btn-sm btn-tf" data-action="receive-po" data-id="' + request.id + '">' + (request.status === "PARTIALLY_RECEIVED" ? "Receive more" : "Receive PO") + '</button>' +
          '<button class="btn btn-sm btn-soft text-danger" data-action="update-replenishment" data-id="' + request.id + '" data-status="CANCELLED">Cancel</button>';
      } else {
        actions = '<span class="muted" style="font-size:.68rem">Closed</span>';
      }
      const poLine = request.poNo
        ? '<div class="muted" style="font-size:.66rem">' + esc(request.poNo) + " · " + esc(request.supplier || "supplier") + (request.expectedDate ? " · " + esc(fmtDateInput(request.expectedDate)) : "") + "</div>"
        : "";
      return '<tr data-search="' + esc([request.sku, request.name, request.status, request.requestedBy, request.poNo].join(" ")) + '">' +
        '<td><span class="strong">' + esc(request.name) + '</span><div class="sku mt-1">' + esc(request.sku) + "</div>" + poLine + "</td>" +
        "<td>" + (request.orderedQty || request.qty) + (request.orderedQty && request.orderedQty !== request.qty ? '<div class="muted" style="font-size:.66rem">requested ' + request.qty + "</div>" : "") + ((request.status === "PARTIALLY_RECEIVED" || request.status === "RECEIVED") ? '<div class="muted" style="font-size:.66rem">' + (request.receivedQty || 0) + " received</div>" : "") + "</td>" +
        "<td>" + replenishmentBadge(request.status) + "</td>" +
        '<td class="muted">' + esc(request.requestedBy) + '<div style="font-size:.66rem">' + esc(request.created) + "</div></td>" +
        '<td class="text-end"><div class="row-actions">' + actions + "</div></td></tr>";
    }).join("");

    return pageHead("Inventory management", "Stock on hand", "Real-time quantity by product, lot, and location.",
      '<button class="btn btn-soft" data-action="print-labels"><i class="fa-solid fa-print me-1"></i>Labels</button>' +
      '<button class="btn btn-soft" data-action="export-stock"><i class="fa-solid fa-download me-1"></i>Export stock</button>' +
      '<button class="btn btn-soft" data-action="expiry-workbench"><i class="fa-solid fa-hourglass-half me-1"></i>Expiry</button>' +
      '<button class="btn btn-soft" data-action="location-map"><i class="fa-solid fa-map-location-dot me-1"></i>Locations</button>' +
      '<button class="btn btn-soft" data-action="manage-suppliers"><i class="fa-solid fa-truck-field me-1"></i>Suppliers</button>' +
      '<button class="btn btn-soft" data-action="quarantine-stock"><i class="fa-solid fa-triangle-exclamation me-1"></i>Quarantine</button>' +
      '<button class="btn btn-soft" data-action="reconciliation"><i class="fa-solid fa-scale-balanced me-1"></i>Integrity check</button>' +
      '<button class="btn btn-tf" data-action="plan-stocktake"><i class="fa-solid fa-clipboard-check me-1"></i>Plan stocktake</button>') +
      '<div class="stat-strip">' +
        statTile("On hand", totalOnHand.toLocaleString(), "Across all locations") +
        statTile("Allocated", totalAllocated.toLocaleString(), "Reserved for orders") +
        statTile("Low stock", lowCount, "Needs replenishment", lowCount ? "down" : "up") +
        statTile("Stock accuracy", state.data.stats.stockAccuracy + "%", "Last cycle count", "up") +
      "</div>" +
      '<div class="panel"><div class="panel-head"><div><h3>Inventory ledger</h3><div class="sub">Available = on hand − allocated − damaged</div></div></div>' +
        filterBar({
          placeholder: "Search product, location, lot…",
          tabs: '<div class="filter-tabs">' +
            [["ALL", "All"], ["LOW", "Low stock"], ["EXPIRING", "Expiring"], ["ALLOCATED", "Allocated"]].map(function (pair) {
              return '<button class="filter-tab ' + (filter === pair[0] ? "active" : "") + '" data-inventory-filter="' + pair[0] + '">' + pair[1] + "</button>";
            }).join("") + "</div>"
        }) +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Product</th><th>Location / lot</th><th>On hand</th><th>Available</th><th>Expiry</th><th>Status</th><th></th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-warehouse"></i><h5>No stock matches</h5><p>Try another filter.</p></div></td></tr>') +
        "</tbody></table></div></div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>Replenishment queue</h3><div class="sub">Low-stock requests and their purchasing state</div></div><span class="badge-soft badge-amber">' + requests.filter(function (item) { return ["OPEN", "ORDERED", "PARTIALLY_RECEIVED"].indexOf(item.status) !== -1; }).length + " open</span></div>" +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Product</th><th>Qty</th><th>Status</th><th>Requested by</th><th></th></tr></thead><tbody>' +
          (requestRows || '<tr><td colspan="5"><div class="empty-state"><i class="fa-solid fa-cart-plus"></i><h5>No replenishment requests</h5><p>Use Reorder on a low-stock product to create one.</p></div></td></tr>') +
        "</tbody></table></div></div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>Adjustment approvals</h3><div class="sub">Stock changes wait for a manager before posting</div></div><span class="badge-soft ' + (pendingAdjustments.length ? "badge-amber" : "badge-green") + '">' + pendingAdjustments.length + " pending</span></div>" +
        '<div class="table-wrap"><table class="data-table mobile-stack"><thead><tr><th>Adjustment</th><th>Product</th><th>Delta</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>' +
          (adjustmentRows || '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-scale-balanced"></i><h5>No adjustments</h5><p>Use Adjust on an inventory row to request a correction.</p></div></td></tr>') +
        "</tbody></table></div></div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>Quarantine &amp; disposition</h3><div class="sub">Damaged stock stays visible but is not available to orders</div></div><span class="badge-soft ' + (quarantined.length ? "badge-red" : "badge-green") + '">' + quarantined.length + " lots</span></div>" +
        '<div class="table-wrap"><table class="data-table mobile-stack"><thead><tr><th>Product</th><th>Location</th><th>On hand</th><th>Damaged</th><th>Expiry</th><th></th></tr></thead><tbody>' +
          (quarantineRows || '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-circle-check"></i><h5>No quarantined stock</h5><p>Damaged or expired lots will appear here.</p></div></td></tr>') +
        "</tbody></table></div></div>";
  }

  /* ------------------------------------------------------------------------
     Outbound
     ------------------------------------------------------------------------ */
  function renderOutbound() {
    const filter = state.filters.order;
    const orders = state.data.orders.filter(function (order) {
      if (filter === "OPEN") return ["ALLOCATED", "PICKING", "PACKED", "READY_TO_DISPATCH", "DRAFT"].indexOf(order.status) !== -1;
      if (filter === "ALL") return true;
      return order.status === filter;
    });
    const rows = orders.map(function (order) {
      let action = '<button class="btn btn-sm btn-soft" data-action="view-order" data-order="' + order.no + '">View</button>';
      if (order.status === "DRAFT") action = '<button class="btn btn-sm btn-tf" data-action="allocate" data-order="' + order.no + '">Allocate</button>';
      else if (order.status === "ALLOCATED" || order.status === "PICKING" || order.status === "PACKED") action = '<button class="btn btn-sm btn-tf" data-action="pick" data-order="' + order.no + '">Pick</button>';
      else if (order.status === "READY_TO_DISPATCH") action = '<button class="btn btn-sm btn-tf" data-action="dispatch" data-order="' + order.no + '">Dispatch</button>';
      const priorityClass = order.priority === "HIGH" || order.priority === "URGENT" ? "badge-red" : "badge-grey";
      return '<tr data-search="' + esc([order.no, order.customer, order.status, order.priority, order.destination].join(" ")) + '">' +
        '<td><span class="strong">' + esc(order.no) + '</span><div class="muted" style="font-size:.68rem">' + esc(order.customer) + "</div></td>" +
        '<td><span class="badge-soft ' + priorityClass + '">' + esc(order.priority) + "</span></td>" +
        '<td class="muted">' + esc(order.shipDate) + "</td>" +
        "<td>" + statusBadge(order.status) + "</td>" +
        '<td><div class="order-progress"><div class="progress-thin"><div class="progress-bar" style="width:' + order.progress + '%"></div></div><div class="progress-label"><span>' + order.progress + "%</span><span>" + order.lines.length + " line" + (order.lines.length === 1 ? "" : "s") + "</span></div></div></td>" +
        '<td class="text-end">' + action + "</td></tr>";
    }).join("");

    return pageHead("Outbound management", "Orders & dispatch", "Allocate stock, pick, pack, and hand over to the carrier.",
      '<a href="#waves" data-view="waves" class="btn btn-soft"><i class="fa-solid fa-layer-group me-1"></i>Wave picking</a><button class="btn btn-tf" data-action="new-order"><i class="fa-solid fa-plus me-1"></i>Create order</button>') +
      '<div class="stat-strip">' +
        statTile("Open orders", state.data.orders.filter(function (order) { return ["ALLOCATED", "PICKING", "PACKED", "READY_TO_DISPATCH", "DRAFT"].indexOf(order.status) !== -1; }).length, "Across all channels") +
        statTile("Allocated", state.data.orders.filter(function (order) { return order.status === "ALLOCATED"; }).length, "Awaiting picking") +
        statTile("Picking", state.data.orders.filter(function (order) { return order.status === "PICKING"; }).length, "In progress", "down") +
        statTile("Due today", state.data.orders.filter(function (order) { return order.shipDateIso === new Date().toISOString().slice(0, 10); }).length, "Dispatch SLA 96.4%") +
      "</div>" +
      '<div class="panel"><div class="panel-head"><div><h3>Outbound orders</h3><div class="sub">FIFO/FEFO allocation · pick tasks · dispatch validation</div></div></div>' +
        filterBar({
          placeholder: "Search order, customer, destination…",
          tabs: '<div class="filter-tabs">' +
            [["ALL", "All"], ["OPEN", "Open"], ["ALLOCATED", "Allocated"], ["PICKING", "Picking"], ["READY_TO_DISPATCH", "Ready"], ["DISPATCHED", "Dispatched"]].map(function (pair) {
              return '<button class="filter-tab ' + (filter === pair[0] ? "active" : "") + '" data-order-filter="' + pair[0] + '">' + pair[1] + "</button>";
            }).join("") + "</div>"
        }) +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Order</th><th>Priority</th><th>Ship date</th><th>Status</th><th>Progress</th><th></th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-truck-fast"></i><h5>No orders match</h5><p>Try another filter.</p></div></td></tr>') +
        "</tbody></table></div></div>";
  }

  /* ------------------------------------------------------------------------
     Wave picking and packing
     ------------------------------------------------------------------------ */
  function waveBadge(status) {
    const map = {
      OPEN: ["badge-blue", "Planned"],
      PICKING: ["badge-amber", "Picking"],
      READY_TO_PACK: ["badge-amber", "Ready to pack"],
      PACKED: ["badge-green", "Packed"],
      CANCELLED: ["badge-grey", "Cancelled"]
    };
    const item = map[status] || ["badge-grey", status];
    return '<span class="badge-soft ' + item[0] + '"><span class="status-dot"></span>' + esc(item[1]) + "</span>";
  }

  function waveCard(wave) {
    const actions = [];
    if (wave.status === "OPEN") {
      actions.push('<button class="btn btn-sm btn-tf" data-action="start-wave" data-no="' + esc(wave.no) + '">Start picking</button>');
      actions.push('<button class="btn btn-sm btn-soft" data-action="open-wave" data-no="' + esc(wave.no) + '">Pick list</button>');
      actions.push('<button class="btn btn-sm btn-soft text-danger" data-action="cancel-wave" data-no="' + esc(wave.no) + '">Cancel</button>');
    } else if (wave.status === "PICKING") {
      actions.push('<button class="btn btn-sm btn-tf" data-action="open-wave" data-no="' + esc(wave.no) + '">Open pick list</button>');
    } else if (wave.status === "READY_TO_PACK") {
      actions.push('<button class="btn btn-sm btn-tf" data-action="pack-wave" data-no="' + esc(wave.no) + '"><i class="fa-solid fa-box me-1"></i>Pack wave</button>');
      actions.push('<button class="btn btn-sm btn-soft" data-action="open-wave" data-no="' + esc(wave.no) + '">Review picks</button>');
    } else {
      actions.push('<button class="btn btn-sm btn-soft" data-action="open-wave" data-no="' + esc(wave.no) + '">View wave</button>');
    }
    const orderChips = wave.orders.map(function (order) {
      return '<span class="wave-order-chip">' + esc(order.no) + '<small>' + esc(order.customer) + "</small></span>";
    }).join("");
    const pending = wave.tasks.filter(function (task) { return task.status === "PENDING"; }).slice(0, 3);
    return '<article class="wave-card">' +
      '<div class="wave-card-head"><div><span class="wave-kicker">' + esc(wave.no) + '</span><h3>' + esc(wave.carrier || "Wave picking") + '</h3><p>' + wave.orderCount + " order" + (wave.orderCount === 1 ? "" : "s") + " · " + wave.taskCount + " pick tasks · " + esc(wave.createdBy) + "</p></div>" + waveBadge(wave.status) + "</div>" +
      '<div class="wave-progress"><div class="progress-thin"><div class="progress-bar" style="width:' + wave.progress + '%"></div></div><div class="progress-label"><span>' + wave.pickedTasks + "/" + wave.taskCount + " picked</span><span>" + wave.progress + "%</span></div></div>" +
      '<div class="wave-orders">' + (orderChips || '<span class="muted small">No orders</span>') + "</div>" +
      (pending.length ? '<div class="wave-task-preview">' + pending.map(function (task) {
        return '<div class="wave-task-line"><span><i class="fa-solid fa-location-dot"></i> ' + esc(task.location) + '</span><span>' + esc(task.sku) + " × " + task.qty + "</span></div>";
      }).join("") + "</div>" : '<div class="wave-done"><i class="fa-solid fa-circle-check"></i>' + (wave.status === "READY_TO_PACK" ? "All picks confirmed — ready for the packing station." : wave.status === "PACKED" ? "Packed and ready for dispatch." : "Picking complete.") + "</div>") +
      '<div class="wave-card-foot">' + actions.join("") + "</div>" +
    "</article>";
  }

  function renderWaves() {
    const waves = state.data.waves || [];
    const active = waves.filter(function (wave) { return ["OPEN", "PICKING"].indexOf(wave.status) !== -1; });
    const ready = waves.filter(function (wave) { return wave.status === "READY_TO_PACK"; });
    const packed = waves.filter(function (wave) { return wave.status === "PACKED"; });
    const pendingTasks = waves.reduce(function (sum, wave) { return sum + Number(wave.pendingTasks || 0); }, 0);
    const cards = waves.map(waveCard).join("");
    const packing = ready.map(function (wave) {
      return '<div class="packing-card"><div><span class="wave-kicker">' + esc(wave.no) + '</span><strong>' + esc(wave.carrier) + '</strong><small>' + wave.orderCount + " orders · " + wave.pickedTasks + " picks confirmed</small></div><button class=\"btn btn-tf\" data-action=\"pack-wave\" data-no=\"" + esc(wave.no) + "\"><i class=\"fa-solid fa-box me-1\"></i>Pack</button></div>";
    }).join("");
    return pageHead("Outbound management", "Wave picking & packing", "Group orders into waves, scan picks by location, then seal packages at the packing station.", '<button class="btn btn-tf" data-action="create-wave"><i class="fa-solid fa-layer-group me-1"></i>Create wave</button><a href="#outbound" data-view="outbound" class="btn btn-soft"><i class="fa-solid fa-truck-fast me-1"></i>Orders</a>') +
      '<div class="stat-strip">' +
        statTile("Active waves", active.length, "Planned or picking") +
        statTile("Pending picks", pendingTasks, "Across all waves", pendingTasks ? "down" : "up") +
        statTile("Ready to pack", ready.length, "All tasks confirmed") +
        statTile("Packed waves", packed.length, "Waiting for dispatch") +
      "</div>" +
      '<div class="panel mb-4"><div class="panel-head"><div><h3>Packing station</h3><div class="sub">Waves with every pick confirmed</div></div><span class="badge-soft badge-green"><i class="fa-solid fa-box me-1"></i>Seal &amp; stage</span></div><div class="panel-body"><div class="packing-list">' +
        (packing || '<div class="empty-state py-4"><i class="fa-solid fa-box-open"></i><h5>Nothing waiting to pack</h5><p class="mb-0">Finish a wave in the pick list and it will appear here.</p></div>') +
      "</div></div></div>" +
      '<div class="panel"><div class="panel-head"><div><h3>Pick waves</h3><div class="sub">Orders grouped by carrier and pick route</div></div></div><div class="panel-body"><div class="wave-grid">' +
        (cards || '<div class="empty-state py-5"><i class="fa-solid fa-layer-group"></i><h5>No pick waves yet</h5><p>Create a wave from allocated orders.</p></div>') +
      "</div></div></div>";
  }

  function openCreateWaveModal() {
    const eligible = state.data.orders.filter(function (order) {
      return ["ALLOCATED", "PICKING"].indexOf(order.status) !== -1 && !order.waveNo;
    });
    const rows = eligible.map(function (order) {
      const tasks = state.data.pickTasks.filter(function (task) { return task.orderNo === order.no && task.status === "PENDING"; });
      return '<label class="wave-order-option"><input class="form-check-input" type="checkbox" value="' + esc(order.no) + '" data-wave-order>' +
        '<span><strong>' + esc(order.no) + '</strong><small>' + esc(order.customer) + " · " + esc(order.status) + " · " + tasks.length + " pick tasks</small></span>" +
        '<span class="badge-soft badge-grey">' + esc(order.priority) + "</span></label>";
    }).join("");
    openModal({
      title: "Create pick wave",
      body: '<form id="modalForm" data-form="create-wave">' +
        '<div class="alert alert-light border" style="font-size:.76rem"><i class="fa-solid fa-layer-group me-1 text-success"></i>Group allocated orders into one pick route. Every order keeps its own shipment and dispatch record.</div>' +
        (rows ? '<div class="wave-order-list">' + rows + "</div>" : '<div class="empty-state py-4"><i class="fa-solid fa-layer-group"></i><h5>No eligible orders</h5><p>Allocate orders first, then create a wave.</p></div>') +
        '<div class="row g-3 mt-2"><div class="col-md-6"><label class="form-label">Carrier</label><select class="form-select" name="carrier">' + carrierOptions() + "</select></div>" +
        '<div class="col-md-6"><label class="form-label">Wave note</label><input class="form-control" name="notes" placeholder="Aisle route / shift"></div></div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm"' + (eligible.length ? "" : " disabled") + ">Create wave</button>",
      size: "modal-lg"
    });
  }

  function openWaveModal(no) {
    const wave = (state.data.waves || []).find(function (item) { return item.no === no; });
    if (!wave) return;
    const editable = ["OPEN", "PICKING", "READY_TO_PACK"].indexOf(wave.status) !== -1;
    const tasks = wave.tasks.map(function (task) {
      let action = '<span class="badge-soft badge-green">Picked</span>';
      if (task.status === "PENDING") {
        action = '<button class="btn btn-sm btn-tf" data-action="wave-confirm-task" data-wave="' + esc(wave.no) + '" data-task="' + esc(task.no) + '" data-code="' + esc(task.sku) + '">Confirm</button>';
      }
      return '<tr data-search="' + esc([task.no, task.orderNo, task.sku, task.location].join(" ")) + '">' +
        '<td data-label="Task"><span class="strong">' + esc(task.no) + '</span><div class="muted" style="font-size:.64rem">' + esc(task.orderNo) + "</div></td>" +
        '<td data-label="Location">' + esc(task.location) + "</td>" +
        '<td data-label="Product"><span class="strong">' + esc(task.name) + '</span><div class="muted" style="font-size:.64rem">' + esc(task.sku) + " · " + esc(task.lot) + "</div></td>" +
        '<td data-label="Qty">' + task.qty + "</td>" +
        '<td class="text-end" data-label="Action">' + action + "</td></tr>";
    }).join("");
    const footer = '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>' +
      (wave.status === "OPEN" ? '<button class="btn btn-tf" data-action="start-wave" data-no="' + esc(wave.no) + '">Start picking</button>' : "") +
      (wave.status === "READY_TO_PACK" ? '<button class="btn btn-tf" data-action="pack-wave" data-no="' + esc(wave.no) + '"><i class="fa-solid fa-box me-1"></i>Pack wave</button>' : "");
    openModal({
      title: "Wave " + wave.no,
      body: '<div class="wave-detail-head"><div><span class="wave-kicker">' + esc(wave.carrier) + '</span><div class="strong">' + wave.orderCount + " orders · " + wave.taskCount + " tasks · " + wave.progress + '% picked</div><div class="muted small">' + esc(wave.createdBy) + " · " + esc(wave.created) + (wave.packedAt ? " · packed " + esc(wave.packedAt) : "") + "</div></div>" + waveBadge(wave.status) + "</div>" +
        (editable ? '<form class="wave-scan-form" data-wave-lookup><input type="hidden" name="wave" value="' + esc(wave.no) + '"><i class="fa-solid fa-barcode"></i><input name="code" placeholder="Scan task, SKU or location to find the next pick" autocomplete="off"><button class="btn btn-tf" type="submit">Find pick</button></form><div id="waveScanResult" class="wave-scan-result"></div>' : '<div class="alert alert-light border mt-3" style="font-size:.74rem"><i class="fa-solid fa-box me-1 text-success"></i>' + (wave.status === "PACKED" ? "This wave is packed with " + (wave.packageCount || 0) + " package(s). Dispatch the orders from the outbound list." : "This wave is closed.") + "</div>") +
        '<div class="wave-order-chips mt-3">' + wave.orders.map(function (order) { return '<span class="badge-soft badge-grey">' + esc(order.no) + " · " + esc(order.customer) + "</span>"; }).join("") + "</div>" +
        '<div class="table-wrap mt-3"><table class="data-table mobile-stack"><thead><tr><th>Task</th><th>Location</th><th>Product</th><th>Qty</th><th></th></tr></thead><tbody>' + (tasks || '<tr><td colspan="5"><div class="empty-state"><i class="fa-solid fa-clipboard-list"></i><h5>No pick tasks</h5></div></td></tr>') + "</tbody></table></div>",
      footer: footer,
      size: "modal-xl"
    });
  }

  function processWaveScan(no, value) {
    const host = document.getElementById("waveScanResult");
    const wave = (state.data.waves || []).find(function (item) { return item.no === no; });
    if (!host || !wave) return;
    const code = floorCodeFromScan(value).toLowerCase();
    if (!code) return;
    const matches = wave.tasks.filter(function (task) {
      if (task.status !== "PENDING") return false;
      const product = findProduct(task.sku);
      return [task.no, task.sku, task.location, product && product.barcode].filter(Boolean).some(function (value) {
        return String(value).toLowerCase() === code;
      });
    });
    if (!matches.length) {
      host.innerHTML = '<div class="wave-scan-miss"><i class="fa-solid fa-circle-question"></i>No pending pick in this wave matches <strong>' + esc(value) + "</strong>.</div>";
      return;
    }
    host.innerHTML = '<div class="wave-scan-hits">' + matches.map(function (task) {
      return '<div class="wave-scan-hit"><div><strong>' + esc(task.name) + '</strong><small>' + esc(task.no) + " · " + esc(task.location) + " · " + esc(task.orderNo) + " · " + task.qty + ' units</small></div><button class="btn btn-sm btn-tf" data-action="wave-confirm-task" data-wave="' + esc(no) + '" data-task="' + esc(task.no) + '" data-code="' + esc(value) + '">Confirm pick</button></div>';
    }).join("") + "</div>";
  }

  function openPackWaveModal(no) {
    const wave = (state.data.waves || []).find(function (item) { return item.no === no; });
    if (!wave) return;
    const orders = wave.orders.map(function (order) {
      return '<div class="packing-order"><span><strong>' + esc(order.no) + '</strong><small>' + esc(order.customer) + " · " + order.lines.length + " lines</small></span><span class=\"badge-soft badge-blue\">" + esc(order.status.replace(/_/g, " ")) + "</span></div>";
    }).join("");
    openModal({
      title: "Pack wave " + wave.no,
      body: '<form id="modalForm" data-form="pack-wave"><input type="hidden" name="no" value="' + esc(wave.no) + '">' +
        '<div class="alert alert-light border" style="font-size:.76rem"><i class="fa-solid fa-box me-1 text-success"></i>All ' + wave.taskCount + " picks are confirmed. Seal the packages and move the orders to dispatch staging.</div>" +
        '<div class="packing-orders">' + orders + "</div>" +
        '<div class="row g-3 mt-2"><div class="col-md-5"><label class="form-label">Packages</label><input class="form-control" type="number" name="packageCount" min="1" value="' + Math.max(1, wave.orderCount) + '" required></div>' +
        '<div class="col-md-7"><label class="form-label">Packing note</label><input class="form-control" name="note" placeholder="Carton size / seal / staging lane"></div></div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm"><i class="fa-solid fa-box me-1"></i>Confirm packing</button>',
      size: "modal-lg"
    });
  }

  async function confirmWaveTask(no, taskNo, code) {
    try {
      const modal = document.getElementById("tfModal");
      const wasOpen = modal && modal.classList.contains("show");
      state.suppressEventToastUntil = Date.now() + 5000;
      const result = await apiRequest("/pick-tasks/" + encodeURIComponent(taskNo) + "/confirm", {
        method: "POST",
        body: { code: code || undefined }
      });
      await reloadData();
      if (wasOpen && result.waveStatus !== "READY_TO_PACK") {
        setTimeout(function () { openWaveModal(no); }, 220);
      } else if (wasOpen) {
        closeModal();
      }
      toast(result.orderStatus === "READY_TO_DISPATCH" ? "Order picked" : "Pick confirmed",
        taskNo + (result.remaining ? " · " + result.remaining + " task" + (result.remaining === 1 ? "" : "s") + " left" : " · order ready to dispatch.") +
        (result.waveStatus === "READY_TO_PACK" ? " Wave is ready to pack." : ""));
    } catch (error) {
      toastError(error);
    }
  }

  async function startWave(no) {
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      await apiRequest("/outbound/waves/" + encodeURIComponent(no) + "/start", { method: "POST" });
      closeModal();
      await reloadData();
      toast("Wave started", no + " is now in picking.");
    } catch (error) {
      toastError(error);
    }
  }

  async function cancelWave(no) {
    try {
      await apiRequest("/outbound/waves/" + encodeURIComponent(no) + "/cancel", { method: "POST" });
      await reloadData();
      toast("Wave cancelled", no + " was released without changing stock.");
    } catch (error) {
      toastError(error);
    }
  }

  /* ------------------------------------------------------------------------
     Tracking
     ------------------------------------------------------------------------ */
  function renderTracking() {
    if (!state.selectedShipment && state.data.shipments.length) state.selectedShipment = state.data.shipments[0].no;
    const selected = findShipment(state.selectedShipment) || state.data.shipments[0];
    const shipmentRows = state.data.shipments.map(function (shipment) {
      return '<button type="button" class="w-100 border-0 bg-transparent text-start p-0 mb-2" data-select-shipment="' + esc(shipment.no) + '">' +
        '<div class="line-card" style="border-color:' + (selected && selected.no === shipment.no ? "#9fd3b7" : "var(--tf-line)") + ';background:' + (selected && selected.no === shipment.no ? "#f1fbf5" : "#fbfdfc") + '">' +
          '<div class="d-flex justify-content-between align-items-center gap-2"><span class="strong" style="font-size:.8rem">' + esc(shipment.no) + "</span>" + statusBadge(shipment.status) + "</div>" +
          '<div class="line-sub mt-1">' + esc(shipment.carrier) + " · " + esc(shipment.destination) + "</div>" +
          '<div class="d-flex justify-content-between mt-2" style="font-size:.68rem;color:var(--tf-muted)"><span>' + esc(shipment.tracking) + "</span><span>ETA " + esc(shipment.eta) + "</span></div>" +
          (shipment.trackingMode === "DEVICE" || shipment.trackingMode === "CARRIER" ? '<div class="mt-1"><span class="badge-soft ' + trackingModeClass(shipment.trackingMode) + '"><i class="fa-solid fa-satellite-dish me-1"></i>' + esc(trackingModeLabel(shipment.trackingMode)) + "</span></div>" : "") +
        "</div></button>";
    }).join("");

    const timeline = selected ? selected.events.map(function (event) {
      return '<li class="timeline-item ' + (event.done ? "done" : "") + '">' +
        '<div class="tl-time">' + esc(event.time) + " · " + esc(event.source) + "</div>" +
        '<div class="tl-title">' + esc(event.title) + "</div>" +
        '<div class="tl-desc">' + esc(event.desc) + " · " + esc(event.location) + "</div></li>";
    }).join("") : "";

    const exceptionRows = state.data.exceptions.map(function (exception) {
      return '<tr data-search="' + esc([exception.shipment, exception.type, exception.status, exception.owner].join(" ")) + '">' +
        '<td><span class="strong">' + esc(exception.shipment) + "</span></td>" +
        '<td><span class="badge-soft badge-grey">' + esc(exception.type) + "</span></td>" +
        "<td>" + statusBadge(exception.status) + "</td>" +
        '<td class="muted">' + esc(exception.description) + "</td>" +
        '<td class="muted">' + esc(exception.owner) + "</td>" +
        '<td class="text-end">' + (exception.status !== "RESOLVED" ? '<button class="btn btn-sm btn-soft" data-action="resolve-exception" data-id="' + exception.id + '">Resolve</button>' : '<span class="muted" style="font-size:.68rem">Closed</span>') + "</td></tr>";
    }).join("");

    const sharing = selected && state.sharingShipment === selected.no && state.deviceWatchId !== null;
    const gpsButtons = selected
      ? (sharing
        ? '<button class="btn btn-sm btn-soft text-danger" data-action="stop-gps" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-stop me-1"></i>Stop sharing GPS</button>'
        : '<button class="btn btn-sm btn-soft" data-action="share-gps" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-satellite-dish me-1"></i>Share device GPS</button>') +
        (selected.trackingMode !== "SIMULATION" && selected.status !== "DELIVERED"
          ? '<button class="btn btn-sm btn-soft" data-action="tracking-mode" data-mode="SIMULATION" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-play me-1"></i>Resume simulation</button>'
          : "")
      : "";

    return pageHead("Shipment tracking", "Every package, accounted for", "Live GPS positions, carrier events, exceptions, and proof of delivery in one timeline.",
      selected ? '<a href="#livemap" data-view="livemap" class="btn btn-soft"><i class="fa-solid fa-map-location-dot me-1"></i>Live map</a><button class="btn btn-soft" data-action="add-tracking-event" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-plus me-1"></i>Add event</button>' : "") +
      '<div class="stat-strip">' +
        statTile("In transit", state.data.shipments.filter(function (shipment) { return shipment.status === "IN_TRANSIT" || shipment.status === "OUT_FOR_DELIVERY"; }).length, "Moving through the network") +
        statTile("Delivered", state.data.shipments.filter(function (shipment) { return shipment.status === "DELIVERED"; }).length, "Proof captured") +
        statTile("Open exceptions", state.data.exceptions.filter(function (exception) { return exception.status !== "RESOLVED"; }).length, "Needs attention", "down") +
        statTile("Live GPS", state.data.shipments.filter(function (shipment) { return shipment.trackingMode === "DEVICE"; }).length, "Devices sharing position") +
      "</div>" +
      '<div class="row g-4">' +
        '<div class="col-xl-4"><div class="panel h-100"><div class="panel-head"><div><h3>Shipments</h3><div class="sub">Select a shipment to view its timeline</div></div></div><div class="panel-body">' + shipmentRows + "</div></div></div>" +
        '<div class="col-xl-8"><div class="panel h-100"><div class="panel-head"><div><h3>' + (selected ? esc(selected.no) : "No shipment selected") + "</h3><div class=\"sub\">" + (selected ? esc(selected.carrier) + " · " + esc(selected.tracking) : "") + "</div></div>" + (selected ? statusBadge(selected.status) : "") + "</div>" +
          '<div class="panel-body">' +
            (selected ? '<div id="trackingMap" class="tracking-map mb-3"></div>' : "") +
            (selected ? '<div class="row g-3 mb-4">' +
              '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">Destination</div><div class="value" style="font-size:.85rem">' + esc(selected.destination) + "</div></div></div>" +
              '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">ETA</div><div class="value" style="font-size:.95rem">' + esc(selected.eta) + "</div></div></div>" +
              '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">Speed</div><div class="value" style="font-size:.95rem">' + esc(selected.speed) + " km/h</div></div></div>" +
              '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">Last ping</div><div class="value" style="font-size:.85rem">' + esc(selected.lastPing) + "</div></div></div>" +
            "</div>" : "") +
            '<ul class="timeline">' + timeline + "</ul>" +
            (selected ? '<div class="d-flex flex-wrap gap-2 mt-4">' + gpsButtons +
              '<button class="btn btn-sm btn-soft" data-action="add-tracking-event" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-plus me-1"></i>Manual event</button>' +
              '<button class="btn btn-sm btn-soft" data-action="upload-pod" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-camera me-1"></i>Proof of delivery</button>' +
              (selected.podUrl ? '<a class="btn btn-sm btn-soft" href="' + esc(selected.podUrl) + '" target="_blank" rel="noopener"><i class="fa-solid fa-image me-1"></i>View POD</a>' : "") +
            "</div>" : "") +
          "</div></div></div>" +
      "</div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>Shipment exceptions</h3><div class="sub">Assign, investigate, resolve</div></div></div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Shipment</th><th>Type</th><th>Status</th><th>Description</th><th>Owner</th><th></th></tr></thead><tbody>' + exceptionRows + "</tbody></table></div></div>";
  }

  /* ------------------------------------------------------------------------
     Live map
     ------------------------------------------------------------------------ */
  function shipmentColor(status) {
    if (status === "DELIVERED") return "#1f9d63";
    if (status === "EXCEPTION" || status === "RETURNED") return "#d9534f";
    if (status === "OUT_FOR_DELIVERY") return "#f2b84b";
    if (status === "IN_TRANSIT" || status === "PICKED_UP") return "#0b6b41";
    return "#6b7c73";
  }

  function mapMarkerIcon(shipment, selected) {
    const color = shipmentColor(shipment.status);
    const pulse = selected ? " map-pin-active" : "";
    return window.L.divIcon({
      className: "tf-map-icon" + pulse,
      html: '<span class="tf-map-pin" style="background:' + color + '"><i class="fa-solid ' + (shipment.status === "DELIVERED" ? "fa-check" : "fa-truck") + '"></i></span>',
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -18]
    });
  }

  function shipmentPopup(shipment) {
    return '<div class="map-popup"><strong>' + esc(shipment.no) + '</strong><div>' + esc(shipment.carrier) + " · " + esc(shipment.status.replace(/_/g, " ")) + "</div>" +
      '<div>' + esc(shipment.progress) + "% · ETA " + esc(shipment.eta) + "</div>" +
      '<div class="muted">' + esc(shipment.origin) + " → " + esc(shipment.destinationCity) + "</div>" +
      '<div class="muted">' + esc(shipment.speed) + " km/h · ping " + esc(shipment.lastPing) + "</div></div>";
  }

  function drawShipment(map, shipment, selected) {
    if (!shipment.route || !shipment.route.length) return;
    const points = shipment.route.map(function (point) { return [point.lat, point.lng]; });
    const color = shipmentColor(shipment.status);
    const routeLine = window.L.polyline(points, {
      color: color,
      weight: selected ? 4 : 2.5,
      opacity: selected ? 0.75 : 0.35,
      dashArray: shipment.status === "DELIVERED" ? null : "6 7"
    }).addTo(map);
    const marker = window.L.marker([shipment.current.lat, shipment.current.lng], {
      icon: mapMarkerIcon(shipment, selected),
      zIndexOffset: selected ? 1000 : 0
    }).addTo(map);
    marker.bindPopup(shipmentPopup(shipment));
    if (selected) marker.openPopup();
    state.mapRoutes[shipment.no] = routeLine;
    state.mapMarkers[shipment.no] = marker;
  }

  function activeShipments() {
    return state.data.shipments.filter(function (shipment) { return shipment.status !== "DELIVERED" && shipment.status !== "RETURNED"; });
  }

  function renderLiveMap() {
    const shipments = state.data.shipments;
    const active = activeShipments();
    if (!state.selectedShipment && shipments.length) {
      state.selectedShipment = (active[0] || shipments[0]).no;
    }
    const selected = findShipment(state.selectedShipment) || active[0] || shipments[0];
    const sharing = selected && state.sharingShipment === selected.no && state.deviceWatchId !== null;
    const rows = shipments.map(function (shipment) {
      const isSelected = selected && selected.no === shipment.no;
      return '<button type="button" class="w-100 border-0 bg-transparent text-start p-0 mb-2" data-select-shipment-map="' + esc(shipment.no) + '">' +
        '<div class="line-card live-ship-card" style="border-color:' + (isSelected ? "#9fd3b7" : "var(--tf-line)") + ';background:' + (isSelected ? "#f1fbf5" : "#fbfdfc") + '">' +
          '<div class="d-flex justify-content-between align-items-center gap-2"><span class="strong" style="font-size:.8rem">' + esc(shipment.no) + "</span>" + statusBadge(shipment.status) + "</div>" +
          '<div class="line-sub mt-1">' + esc(shipment.carrier) + " · " + esc(shipment.destinationCity) + "</div>" +
          '<div class="d-flex justify-content-between mt-2" style="font-size:.68rem;color:var(--tf-muted)">' +
            '<span data-live-progress="' + esc(shipment.no) + '">' + esc(shipment.progress) + '% · ' + esc(shipment.speed) + ' km/h</span>' +
            '<span data-live-ping="' + esc(shipment.no) + '">' + esc(shipment.lastPing) + "</span>" +
          "</div>" +
          '<div class="progress-thin mt-2"><div class="progress-bar" data-live-bar="' + esc(shipment.no) + '" style="width:' + esc(shipment.progress) + '%"></div></div>' +
        "</div></button>";
    }).join("");

    const detail = selected
      ? '<div class="map-detail">' +
          '<div><div class="muted small">Selected shipment</div><div class="strong">' + esc(selected.no) + " · " + esc(selected.carrier) + "</div>" +
          '<div class="muted" style="font-size:.72rem">' + esc(selected.origin) + " → " + esc(selected.destinationCity) + " · " + esc(selected.tracking) + "</div></div>" +
          '<div class="d-flex flex-wrap gap-2 align-items-center">' +
            '<span class="badge-soft badge-grey" data-live-speed="' + esc(selected.no) + '"><i class="fa-solid fa-gauge-high me-1"></i>' + esc(selected.speed) + " km/h</span>" +
            '<span class="badge-soft badge-grey" data-live-remaining="' + esc(selected.no) + '"><i class="fa-solid fa-route me-1"></i>' + esc(selected.remainingKm) + " km left</span>" +
            '<span class="badge-soft ' + trackingModeClass(selected.trackingMode) + '" data-live-mode="' + esc(selected.no) + '"><i class="fa-solid fa-satellite-dish me-1"></i>' + esc(trackingModeLabel(selected.trackingMode)) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="d-flex flex-wrap gap-2 mt-3">' +
          (sharing
            ? '<button class="btn btn-sm btn-soft text-danger" data-action="stop-gps" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-stop me-1"></i>Stop sharing GPS</button>'
            : '<button class="btn btn-sm btn-tf" data-action="share-gps" data-shipment="' + esc(selected.no) + '"><i class="fa-solid fa-satellite-dish me-1"></i>Share this device\'s GPS</button>') +
          '<button class="btn btn-sm btn-soft" data-action="refresh-live"><i class="fa-solid fa-rotate me-1"></i>Refresh</button>' +
          '<a class="btn btn-sm btn-soft" href="track.html?tracking=' + encodeURIComponent(selected.tracking) + '" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square me-1"></i>Public tracking</a>' +
        "</div>" +
        (sharing ? '<div class="live-share-note mt-3"><span class="pulse-dot"></span> Sharing this browser\'s GPS every 8 seconds. The shipment now follows your device.</div>' : "")
      : "";

    return pageHead("Live map", "Shipments on the road", "Real device GPS and simulated carrier telemetry, streamed from the MySQL ledger.",
      '<button class="btn btn-soft" data-action="refresh-live"><i class="fa-solid fa-rotate me-1"></i>Refresh</button><a href="track.html" target="_blank" rel="noopener" class="btn btn-tf"><i class="fa-solid fa-arrow-up-right-from-square me-1"></i>Public tracking</a>') +
      '<div class="stat-strip">' +
        statTile("Active shipments", active.length, "Moving now") +
        statTile("Device GPS", shipments.filter(function (shipment) { return shipment.trackingMode === "DEVICE"; }).length, "Courier devices sharing") +
        statTile("Delivered", shipments.filter(function (shipment) { return shipment.status === "DELIVERED"; }).length, "Completed deliveries") +
        statTile("Open exceptions", state.data.exceptions.filter(function (exception) { return exception.status !== "RESOLVED"; }).length, "Needs attention", "down") +
      "</div>" +
      '<div class="row g-4">' +
        '<div class="col-xl-4"><div class="panel h-100"><div class="panel-head"><div><h3>Shipments</h3><div class="sub">' + shipments.length + " tracked consignments</div></div></div><div class=\"panel-body live-ship-list\">" + rows + "</div></div></div>" +
        '<div class="col-xl-8"><div class="panel h-100"><div class="panel-head"><div><h3>Live positions</h3><div class="sub">OpenStreetMap · updated by server-sent events</div></div><span class="badge-soft badge-green"><span class="status-dot"></span>Live sync</span></div>' +
          '<div class="panel-body"><div id="liveTrackingMap" class="live-map"></div>' + detail + "</div>" +
        "</div></div>" +
      "</div>";
  }

  function mountLiveMap() {
    const el = document.getElementById("liveTrackingMap");
    if (!el) return;
    if (!window.L) {
      el.innerHTML = '<div class="empty-state py-5"><i class="fa-solid fa-map"></i><h5>Map library unavailable</h5><p>Check the Leaflet CDN connection.</p></div>';
      return;
    }
    if (state.liveMap) {
      try { state.liveMap.remove(); } catch (error) { /* noop */ }
      state.liveMap = null;
    }
    state.mapMarkers = {};
    state.mapRoutes = {};
    const map = window.L.map(el, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView([31.2, 120.6], 5);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    state.liveMap = map;
    const selected = findShipment(state.selectedShipment);
    state.data.shipments.forEach(function (shipment) {
      drawShipment(map, shipment, selected && selected.no === shipment.no);
    });
    if (selected) {
      map.setView([selected.current.lat, selected.current.lng], 7, { animate: false });
    } else {
      const active = activeShipments();
      if (active.length) {
        const bounds = window.L.latLngBounds(active.map(function (shipment) { return [shipment.current.lat, shipment.current.lng]; }));
        map.fitBounds(bounds.pad(0.35), { animate: false });
      }
    }
    window.setTimeout(function () { try { map.invalidateSize(); } catch (error) { /* noop */ } }, 180);
  }

  function mountTrackingMap() {
    const el = document.getElementById("trackingMap");
    const selected = findShipment(state.selectedShipment);
    if (!el || !selected || !window.L) return;
    if (state.trackingMap) {
      try { state.trackingMap.remove(); } catch (error) { /* noop */ }
      state.trackingMap = null;
    }
    const map = window.L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView([selected.current.lat, selected.current.lng], 7);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    state.trackingMap = map;
    const points = selected.route.map(function (point) { return [point.lat, point.lng]; });
    window.L.polyline(points, { color: shipmentColor(selected.status), weight: 4, opacity: 0.75, dashArray: "6 7" }).addTo(map);
    state.trackingMarker = window.L.marker([selected.current.lat, selected.current.lng], { icon: mapMarkerIcon(selected, true) }).addTo(map).bindPopup(shipmentPopup(selected)).openPopup();
    window.setTimeout(function () { try { map.invalidateSize(); } catch (error) { /* noop */ } }, 180);
  }

  function updateMapPositions(updates) {
    updates.forEach(function (shipment) {
      const marker = state.mapMarkers[shipment.no];
      if (marker && state.liveMap) {
        marker.setLatLng([shipment.current.lat, shipment.current.lng]);
        marker.setPopupContent(shipmentPopup(shipment));
      }
      if (state.trackingMarker && state.trackingMap && state.selectedShipment === shipment.no) {
        state.trackingMarker.setLatLng([shipment.current.lat, shipment.current.lng]);
        state.trackingMarker.setPopupContent(shipmentPopup(shipment));
      }
      const progressLabel = document.querySelector('[data-live-progress="' + shipment.no + '"]');
      if (progressLabel) progressLabel.textContent = shipment.progress + "% · " + shipment.speed + " km/h";
      const pingLabel = document.querySelector('[data-live-ping="' + shipment.no + '"]');
      if (pingLabel) pingLabel.textContent = shipment.lastPing;
      const bar = document.querySelector('[data-live-bar="' + shipment.no + '"]');
      if (bar) bar.style.width = shipment.progress + "%";
      const speedLabel = document.querySelector('[data-live-speed="' + shipment.no + '"]');
      if (speedLabel) speedLabel.innerHTML = '<i class="fa-solid fa-gauge-high me-1"></i>' + esc(shipment.speed) + " km/h";
      const remainingLabel = document.querySelector('[data-live-remaining="' + shipment.no + '"]');
      if (remainingLabel) remainingLabel.innerHTML = '<i class="fa-solid fa-route me-1"></i>' + esc(shipment.remainingKm) + " km left";
      const modeLabel = document.querySelector('[data-live-mode="' + shipment.no + '"]');
      if (modeLabel) {
        modeLabel.className = "badge-soft " + trackingModeClass(shipment.trackingMode);
        modeLabel.innerHTML = '<i class="fa-solid fa-satellite-dish me-1"></i>' + esc(trackingModeLabel(shipment.trackingMode));
      }
    });
  }

  function applyShipmentUpdates(updates) {
    let statusChanged = false;
    updates.forEach(function (incoming) {
      const index = state.data.shipments.findIndex(function (shipment) { return shipment.no === incoming.no; });
      if (index === -1) {
        state.data.shipments.unshift(incoming);
        statusChanged = true;
        return;
      }
      const previous = state.data.shipments[index];
      if (previous.status !== incoming.status || previous.trackingMode !== incoming.trackingMode) statusChanged = true;
      state.data.shipments[index] = incoming;
    });
    if (state.view === "livemap" || state.view === "tracking") {
      if (statusChanged) {
        renderView();
      } else {
        updateMapPositions(updates);
        if (state.view === "tracking") {
          const selected = findShipment(state.selectedShipment);
          if (selected) {
            const timeLabel = document.querySelector("[data-live-selected-ping]");
            if (timeLabel) timeLabel.textContent = selected.lastPing;
          }
        }
      }
    }
  }

  function connectTrackingStream() {
    if (!can("shipment") || !window.EventSource) return;
    disconnectTrackingStream();
    const stream = new EventSource(window.TF_API.trackingStreamUrl());
    state.trackingStream = stream;
    stream.addEventListener("tracking", function (event) {
      let payload = null;
      try { payload = JSON.parse(event.data); } catch (error) { return; }
      if (!payload || payload.type !== "positions" || !Array.isArray(payload.shipments)) return;
      applyShipmentUpdates(payload.shipments);
    });
    stream.addEventListener("error", function () {
      const title = document.getElementById("syncStatusTitle");
      if (title && stream.readyState === 2) title.textContent = "Reconnecting live sync…";
    });
    stream.addEventListener("ready", function () {
      const title = document.getElementById("syncStatusTitle");
      if (title) title.textContent = "Live sync connected";
    });
  }

  function disconnectTrackingStream() {
    if (state.trackingStream) {
      try { state.trackingStream.close(); } catch (error) { /* noop */ }
      state.trackingStream = null;
    }
  }

  function handleRealtimeNotification(notification) {
    if (!notification || !notification.title) return;
    const list = state.data.notifications || (state.data.notifications = []);
    if (notification.id && list.some(function (item) { return item.id === notification.id; })) return;
    const entry = {
      id: notification.id || "live-" + Date.now(),
      title: notification.title,
      message: notification.message || "",
      icon: notification.icon || "fa-bell",
      time: notification.time || "Just now",
      unread: true
    };
    list.unshift(entry);
    if (list.length > 30) list.length = 30;
    renderNotifications();
    if (Date.now() > state.suppressEventToastUntil) {
      const danger = /reject|disabled|failed|exception|short|cancel/i.test(entry.title + " " + entry.message);
      toast(entry.title, entry.message, danger ? "danger" : "success");
    }
    if (state.eventRefreshTimer) window.clearTimeout(state.eventRefreshTimer);
    state.eventRefreshTimer = window.setTimeout(function () {
      reloadData().catch(function () { /* keep the last good screen */ });
    }, 900);
  }

  function connectEventStream() {
    if (!window.EventSource) return;
    disconnectEventStream();
    const stream = new EventSource(window.TF_API.eventsStreamUrl());
    state.eventStream = stream;
    stream.addEventListener("notification", function (event) {
      let payload = null;
      try { payload = JSON.parse(event.data); } catch (error) { return; }
      handleRealtimeNotification(payload);
    });
    stream.addEventListener("error", function () {
      /* EventSource reconnects automatically; the polling fallback covers gaps. */
    });
  }

  function disconnectEventStream() {
    if (state.eventStream) {
      try { state.eventStream.close(); } catch (error) { /* noop */ }
      state.eventStream = null;
    }
    if (state.eventRefreshTimer) {
      window.clearTimeout(state.eventRefreshTimer);
      state.eventRefreshTimer = null;
    }
  }

  function startFallbackPolling() {
    if (state.pollTimer) window.clearInterval(state.pollTimer);
    state.pollTimer = window.setInterval(function () {
      if (document.hidden) return;
      if (state.eventStream && state.eventStream.readyState === 1) return;
      reloadData().catch(function () { /* server may be restarting */ });
    }, 45000);
  }


  /* ------------------------------------------------------------------------
     Reports
     ------------------------------------------------------------------------ */
  function renderReports() {
    const reportCards = [
      { type: "DAILY_OPERATIONS", icon: "fa-calendar-day", title: "Daily operations", sub: "Receipts, put-aways, dispatches, exceptions and adjustments for a day." },
      { type: "MONTHLY_OPERATIONS", icon: "fa-calendar-days", title: "Monthly operations", sub: "Monthly trends, throughput, SLA compliance and exception rate." },
      { type: "INVENTORY_VALUATION", icon: "fa-coins", title: "Inventory valuation", sub: "On-hand value, ageing buckets, expiry exposure and location utilisation." },
      { type: "SHIPMENT_PERFORMANCE", icon: "fa-truck-fast", title: "Shipment performance", sub: "On-time dispatch, transit time and exception rate by carrier." }
    ];
    const cards = reportCards.map(function (card) {
      return '<div class="col-md-6 col-xl-3"><div class="module-card h-100" style="min-height:190px">' +
        '<div class="module-icon"><i class="fa-solid ' + card.icon + '"></i></div>' +
        "<h3>" + esc(card.title) + "</h3><p>" + esc(card.sub) + "</p>" +
        '<button class="btn btn-sm btn-soft mt-3" data-run-report="' + card.type + '"><i class="fa-solid fa-play me-1"></i>Generate</button>' +
      "</div></div>";
    }).join("");

    const runs = state.data.reportRuns.map(function (run) {
      return '<tr data-search="' + esc([run.type, run.period, run.format, run.status].join(" ")) + '">' +
        '<td><span class="strong">' + esc(run.type.replace(/_/g, " ")) + '</span><div class="muted" style="font-size:.68rem">' + esc(run.period) + "</div></td>" +
        '<td><span class="badge-soft badge-grey">' + esc(run.format) + "</span></td>" +
        "<td>" + statusBadge(run.status) + "</td>" +
        '<td class="muted">' + esc(run.created) + "</td>" +
        '<td class="muted">' + esc(run.size) + "</td>" +
        '<td class="text-end">' + (run.status === "COMPLETED"
          ? '<button class="btn btn-sm btn-soft" data-download-report="' + run.id + '"><i class="fa-solid fa-download me-1"></i>Download</button>'
          : '<span class="muted" style="font-size:.68rem">' + (run.status === "RUNNING" ? '<i class="fa-solid fa-spinner fa-spin me-1"></i>Generating…' : "—") + "</span>") + "</td></tr>";
    }).join("");

    const throughput = state.data.throughput;
    const maxThroughput = Math.max.apply(null, throughput.inbound.concat(throughput.outbound));
    const bars = throughput.labels.map(function (label, index) {
      return '<div class="bar-group"><div class="bar-stack">' +
        '<div class="bar primary" data-h="' + Math.round((throughput.inbound[index] / maxThroughput) * 100) + '%" style="height:0"></div>' +
        '<div class="bar secondary" data-h="' + Math.round((throughput.outbound[index] / maxThroughput) * 100) + '%" style="height:0"></div>' +
        '</div><div class="bar-label">' + label + "</div></div>";
    }).join("");

    return pageHead("Reports & maintenance", "Operational reporting", "Turn live warehouse data into decisions, exports, and audits.",
      '<button class="btn btn-soft" data-action="export-audit"><i class="fa-solid fa-download me-1"></i>Export audit</button>') +
      '<div class="row g-3 mb-4">' + cards + "</div>" +
      '<div class="row g-4">' +
        '<div class="col-xl-8"><div class="panel"><div class="panel-head"><div><h3>Recent report runs</h3><div class="sub">Generated asynchronously; download when complete</div></div></div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Report</th><th>Format</th><th>Status</th><th>Created</th><th>Size</th><th></th></tr></thead><tbody>' + runs + "</tbody></table></div></div></div>" +
        '<div class="col-xl-4"><div class="panel h-100"><div class="panel-head"><div><h3>Weekly throughput</h3><div class="sub">Inbound vs outbound</div></div></div><div class="panel-body"><div class="bar-chart" style="height:200px">' + bars + '</div><div class="bar-legend mt-3"><span><i style="background:#1f9d63"></i>Inbound</span><span><i style="background:#b9f6d3"></i>Outbound</span></div></div></div></div>' +
      "</div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>Maintenance & system health</h3><div class="sub">Keep the operation and the platform running</div></div></div><div class="panel-body"><div class="row g-3">' +
        '<div class="col-md-4"><div class="stat-tile"><div class="label">API health</div><div class="value" style="font-size:1rem"><span class="pulse-dot me-2"></span>Operational</div><div class="trend up">p95 312 ms</div></div></div>' +
        '<div class="col-md-4"><div class="stat-tile"><div class="label">Last backup</div><div class="value" style="font-size:1rem">Today 03:00</div><div class="trend up">1.4 GB · verified</div></div></div>' +
        '<div class="col-md-4"><div class="stat-tile"><div class="label">Open tickets</div><div class="value">2</div><div class="trend down">1 high priority</div></div></div>' +
      "</div></div></div>";
  }

  /* ------------------------------------------------------------------------
     Administration
     ------------------------------------------------------------------------ */
  function renderAdmin() {
    const pendingUsers = state.data.users.filter(function (user) { return !user.active && !user.lastLogin; }).length;
    const users = state.data.users.map(function (user) {
      const pending = !user.active && !user.lastLogin;
      const statusLabel = user.active ? "Active" : pending ? "Pending approval" : "Disabled";
      const statusClass = user.active ? "badge-green" : pending ? "badge-amber" : "badge-grey";
      return '<tr data-search="' + esc([user.name, user.email, user.role, user.title].join(" ")) + '">' +
        '<td><span class="table-avatar">' + esc(user.initials) + "</span><span class=\"strong\">" + esc(user.name) + "</span></td>" +
        '<td class="muted">' + esc(user.email) + "</td>" +
        '<td><span class="badge-soft badge-green">' + esc(user.role) + "</span></td>" +
        '<td><span class="badge-soft ' + statusClass + '"><span class="status-dot"></span>' + statusLabel + "</span></td>" +
        '<td class="text-end"><div class="row-actions justify-content-end">' +
          (!user.active ? '<button class="btn btn-sm btn-soft" data-action="approve-user" data-id="' + user.id + '"><i class="fa-solid fa-user-check me-1"></i>' + (pending ? "Approve" : "Activate") + "</button>" : "") +
          '<button class="btn btn-sm btn-soft" data-action="manage-user" data-id="' + user.id + '"><i class="fa-solid fa-gear"></i></button>' +
        "</div></td></tr>";
    }).join("");
    const roleNames = ["Administrator", "Warehouse Manager", "Inbound Clerk", "Inventory Officer", "Outbound Clerk", "Auditor"];
    const settings = state.data.settings || [];
    const audit = state.data.audit.map(function (item) {
      return '<tr data-search="' + esc([item.user, item.action, item.entity, item.detail].join(" ")) + '">' +
        '<td class="muted" style="white-space:nowrap">' + esc(item.time) + "</td>" +
        '<td><span class="strong">' + esc(item.user) + "</span></td>" +
        '<td><span class="badge-soft badge-grey">' + esc(item.action) + "</span></td>" +
        '<td class="muted">' + esc(item.entity) + "</td>" +
        '<td class="muted">' + esc(item.detail) + "</td></tr>";
    }).join("");

    return pageHead("Administration", "People, roles & audit", "The controls behind the operation.",
      '<button class="btn btn-soft" data-action="export-audit"><i class="fa-solid fa-download me-1"></i>Export log</button>' +
      '<button class="btn btn-tf" data-action="add-user"><i class="fa-solid fa-user-plus me-1"></i>Add user</button>') +
      '<div class="stat-strip">' +
        statTile("Users", state.data.users.length, pendingUsers ? pendingUsers + " pending approval" : roleNames.length + " roles configured") +
        statTile("Audit events", state.data.audit.length, "Latest ledger entries") +
        statTile("Nightly backups", settings.find(function (item) { return item.key === "nightly_backups"; }) && settings.find(function (item) { return item.key === "nightly_backups"; }).value ? "On" : "Off", "Managed by the server") +
        statTile("Session", "Server-side", "Bearer token · scrypt hashes") +
      "</div>" +
      '<div class="row g-4">' +
        '<div class="col-xl-7"><div class="panel h-100"><div class="panel-head"><div><h3>Users</h3><div class="sub">Role-based access to the workspace</div></div></div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>' + users + "</tbody></table></div></div></div>" +
        '<div class="col-xl-5"><div class="panel h-100"><div class="panel-head"><div><h3>Roles</h3><div class="sub">Least-privilege permissions</div></div></div><div class="panel-body">' +
          roleNames.map(function (role) {
            const count = state.data.users.filter(function (user) { return user.role === role; }).length;
            return '<div class="d-flex align-items-center justify-content-between py-2 border-bottom"><span style="font-size:.8rem;font-weight:600">' + role + '</span><span class="badge-soft badge-green">' + count + (count === 1 ? " user" : " users") + "</span></div>";
          }).join("") +
        "</div></div></div>" +
      "</div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>Audit log</h3><div class="sub">Append-only history of sensitive actions</div></div><span class="badge-soft badge-green"><i class="fa-solid fa-lock me-1"></i>Immutable</span></div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead><tbody>' + audit + "</tbody></table></div></div>" +
      '<div class="panel mt-4"><div class="panel-head"><div><h3>System settings</h3><div class="sub">Stored in MySQL and applied by the server</div></div></div><div class="panel-body"><div class="row g-3">' +
        (settings.length ? settings.map(function (setting) {
          return '<div class="col-md-4"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" data-setting="' + esc(setting.key) + '"' + (setting.value ? " checked" : "") + '><label class="form-check-label small">' + esc(setting.label) + "</label></div></div>";
        }).join("") : '<div class="col-12 text-muted small">No settings available.</div>') +
      "</div></div></div>";
  }

  /* ------------------------------------------------------------------------
     Filtering & charts
     ------------------------------------------------------------------------ */
  function filterRows(query) {
    const q = String(query || "").trim().toLowerCase();
    $$("#viewRoot [data-search]").forEach(function (row) {
      const text = (row.getAttribute("data-search") + " " + row.textContent).toLowerCase();
      row.style.display = !q || text.indexOf(q) !== -1 ? "" : "none";
    });
  }

  function animateBars() {
    $$("#viewRoot .bar[data-h]").forEach(function (bar) {
      bar.style.height = "0";
      const target = bar.getAttribute("data-h");
      window.setTimeout(function () { bar.style.height = target; }, 40);
    });
  }

  /* ------------------------------------------------------------------------
     Modals - create/receive/allocate/dispatch/etc.
     ------------------------------------------------------------------------ */
  function openNewReceiptModal() {
    const body = '<form id="modalForm" data-form="new-receipt"><div class="row g-3">' +
      '<div class="col-md-6"><label class="form-label">Customer</label><select class="form-select" name="customer">' + customerOptions() + "</select></div>" +
      '<div class="col-md-3"><label class="form-label">Expected date</label><input class="form-control" type="date" name="expected" value="' + new Date(Date.now() + 86400000).toISOString().slice(0, 10) + '"></div>' +
      '<div class="col-md-3"><label class="form-label">Dock</label><select class="form-select" name="dock"><option>D-01</option><option>D-02</option><option selected>D-03</option></select></div>' +
      '<div class="col-md-5"><label class="form-label">Product</label><select class="form-select" name="sku" data-role="receipt-product">' + productOptions() + "</select></div>" +
      '<div class="col-md-2"><label class="form-label">Qty</label><input class="form-control" type="number" name="qty" min="1" value="20"></div>' +
      '<div class="col-md-2"><label class="form-label">Lot</label><input class="form-control" name="lot" data-role="receipt-lot" value="LOT-EL-2601"></div>' +
      '<div class="col-md-3"><label class="form-label">Location</label><select class="form-select" name="location" data-role="receipt-location">' + locationOptions("STO-A-01-01") + "</select></div>" +
      "</div></form>";
    openModal({
      title: "Create inbound receipt",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Create receipt</button>',
      size: "modal-lg"
    });
  }

  function openReceiveModal(no) {
    const receipt = findReceipt(no);
    if (!receipt) return;
    const lines = receipt.lines.map(function (line, index) {
      const received = line.received || line.expected;
      return '<div class="line-card"><div class="d-flex justify-content-between gap-2"><div><div class="line-title">' + esc(line.name) +
        '</div><div class="line-sub">' + esc(line.sku) + " · expected " + line.expected + " · " + esc(line.lot) + "</div></div>" +
        '<span class="badge-soft badge-grey">Line ' + (index + 1) + "</span></div>" +
        '<div class="row g-2 mt-1">' +
          '<div class="col-4"><label class="form-label">Received</label><input class="form-control qty-input" type="number" name="received_' + index + '" min="0" max="' + line.expected + '" value="' + received + '"></div>' +
          '<div class="col-4"><label class="form-label">Damaged</label><input class="form-control qty-input" type="number" name="damaged_' + index + '" min="0" max="' + line.expected + '" value="' + line.damaged + '"></div>' +
          '<div class="col-4"><label class="form-label">Quality check</label><select class="form-select" name="qc_' + index + '">' + qcOptions(line.qc === "PENDING" ? "PASSED" : line.qc) + "</select></div>" +
        "</div></div>";
    }).join("");
    openModal({
      title: "Receive " + receipt.no,
      body: '<form id="modalForm" data-form="receive"><input type="hidden" name="receipt" value="' + esc(receipt.no) + '">' +
        '<div class="d-flex flex-wrap gap-2 mb-3"><span class="badge-soft badge-blue">' + esc(receipt.customer) + '</span><span class="badge-soft badge-grey">Dock ' + esc(receipt.dock) + '</span><span class="badge-soft badge-amber">' + receipt.lines.length + " lines</span></div>" +
        lines +
        '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-circle-info me-1 text-success"></i>Accepted quantity is available for put-away. Damaged quantity is quarantined and linked to a discrepancy.</div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Complete receiving</button>',
      size: "modal-lg"
    });
  }

  function openPutawayModal(no) {
    const receipt = findReceipt(no);
    if (!receipt) return;
    const lines = receipt.lines.map(function (line) {
      return '<tr><td><span class="strong">' + esc(line.name) + '</span><div class="muted" style="font-size:.68rem">' + esc(line.sku) + "</div></td>" +
        '<td>' + esc(line.location) + "</td><td>" + (line.received - line.damaged) + "</td><td>" + esc(line.lot) + "</td></tr>";
    }).join("");
    openModal({
      title: "Put away " + receipt.no,
      body: '<form id="modalForm" data-form="putaway"><input type="hidden" name="receipt" value="' + esc(receipt.no) + '">' +
        '<div class="alert alert-light border" style="font-size:.74rem"><i class="fa-solid fa-location-crosshairs me-1 text-success"></i>Scan the destination location and confirm. Waypoint validates zone, capacity and product compatibility.</div>' +
        '<div class="table-responsive"><table class="data-table"><thead><tr><th>Product</th><th>Suggested location</th><th>Qty</th><th>Lot</th></tr></thead><tbody>' + lines + "</tbody></table></div></form>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Confirm put-away</button>',
      size: "modal-lg"
    });
  }

  function openProductModal() {
    const body = '<form id="modalForm" data-form="add-product"><div class="row g-3">' +
      '<div class="col-md-4"><label class="form-label">SKU</label><input class="form-control" name="sku" placeholder="SKU-EL-1004" required></div>' +
      '<div class="col-md-8"><label class="form-label">Product name</label><input class="form-control" name="name" placeholder="Wireless Barcode Scanner" required></div>' +
      '<div class="col-md-6"><label class="form-label">Category</label><select class="form-select" name="category"><option>Electronics</option><option>Apparel</option><option>Documents</option><option>General</option></select></div>' +
      '<div class="col-md-6"><label class="form-label">Barcode</label><div class="d-flex gap-2"><input class="form-control" name="barcode" data-role="product-barcode" placeholder="8901001000097"><button type="button" class="btn btn-soft" data-action="scan-code" data-scan-target="product-barcode" data-scan-mode="barcode" aria-label="Scan barcode"><i class="fa-solid fa-barcode"></i></button></div></div>' +
      '<div class="col-md-4"><label class="form-label">Opening qty</label><input class="form-control" type="number" name="onHand" min="0" value="0"></div>' +
      '<div class="col-md-4"><label class="form-label">Reorder level</label><input class="form-control" type="number" name="reorder" min="0" value="10"></div>' +
      '<div class="col-md-4"><label class="form-label">Unit cost</label><input class="form-control" type="number" name="unitCost" min="0" step="0.01" value="0"></div>' +
      '<div class="col-md-6"><label class="form-label">Location</label><select class="form-select" name="location">' + locationOptions("STO-A-01-01") + "</select></div>" +
      '<div class="col-md-6"><label class="form-label">Expiry date (optional)</label><input class="form-control" type="date" name="expiry"></div>' +
      "</div></form>";
    openModal({
      title: "Add product",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Add product</button>',
      size: "modal-lg"
    });
  }

  function openProductDetail(sku) {
    const product = findProduct(sku);
    if (!product) return;
    const body = '<div class="row g-3">' +
      '<div class="col-12"><div class="d-flex align-items-center gap-3"><div class="module-icon mb-0" style="width:54px;height:54px"><i class="fa-solid fa-cube"></i></div><div><h5 class="mb-0">' + esc(product.name) + '</h5><div class="muted small">' + esc(product.sku) + " · " + esc(product.barcode) + "</div></div></div></div>" +
      '<div class="col-md-4"><div class="stat-tile"><div class="label">On hand</div><div class="value">' + product.onHand + "</div></div></div>" +
      '<div class="col-md-4"><div class="stat-tile"><div class="label">Available</div><div class="value">' + available(product) + "</div></div></div>" +
      '<div class="col-md-4"><div class="stat-tile"><div class="label">Unit cost</div><div class="value">' + money(product.unitCost) + "</div></div></div>" +
      '<div class="col-md-6"><div class="stat-tile"><div class="label">Location</div><div class="value" style="font-size:.9rem">' + esc(product.location) + " · " + esc(product.lot) + "</div></div></div>" +
      '<div class="col-md-6"><div class="stat-tile"><div class="label">Expiry</div><div class="value" style="font-size:.9rem">' + esc(fmtDateInput(product.expiry)) + "</div></div></div>" +
      "</div>";
    openModal({ title: "Product detail", body: body, footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>' });
  }

  function movementBadge(type) {
    const map = {
      PUTAWAY: ["badge-green", "Put-away"],
      DISPATCH: ["badge-blue", "Dispatch"],
      TRANSFER: ["badge-blue", "Transfer"],
      CYCLE_COUNT: ["badge-amber", "Cycle count"],
      ADJUSTMENT: ["badge-amber", "Adjustment"],
      ALLOCATION: ["badge-grey", "Allocation"],
      OPENING_BALANCE: ["badge-green", "Opening"],
      PURCHASE_RECEIPT: ["badge-green", "PO receipt"],
      DAMAGE_QUARANTINE: ["badge-red", "Quarantine"]
    };
    const item = map[type] || ["badge-grey", String(type || "").replace(/_/g, " ")];
    return '<span class="badge-soft ' + item[0] + '">' + esc(item[1]) + "</span>";
  }

  function expiryBadge(days) {
    if (days < 0) return '<span class="badge-soft badge-red"><span class="status-dot"></span>Expired</span>';
    if (days <= 7) return '<span class="badge-soft badge-red"><span class="status-dot"></span>' + days + " days</span>";
    if (days <= 30) return '<span class="badge-soft badge-amber"><span class="status-dot"></span>' + days + " days</span>";
    return '<span class="badge-soft badge-green"><span class="status-dot"></span>' + days + " days</span>";
  }

  function labelValue() {
    const type = (document.querySelector("[data-label-type]") || {}).value || "product";
    const sku = (document.querySelector("[data-label-product]") || {}).value || "";
    const product = findProduct(sku) || state.data.products[0];
    const location = (document.querySelector("[data-label-location]") || {}).value || (product && product.location) || "STO-A-01-01";
    const lotInput = document.querySelector("[data-label-lot]");
    const lot = lotInput && lotInput.value ? lotInput.value : (product && product.lot) || "";
    if (type === "location") return { type: "location", code: location, qr: location, title: "Storage location", lines: [location, state.data.warehouse.code] };
    if (type === "lot") return { type: "lot", code: product ? product.sku : "SKU", qr: product ? product.sku : "SKU", title: product ? product.name : "Product", lines: [product ? product.sku : "", lot, product && product.expiry !== "—" ? "Exp " + fmtDateInput(product.expiry) : ""] };
    return { type: "product", code: product ? (product.barcode || product.sku) : "SKU", qr: product ? product.sku : "SKU", title: product ? product.name : "Product", lines: [product ? product.sku : "", product ? product.location : "", product ? product.lot : ""] };
  }

  function toggleLabelFields() {
    const type = (document.querySelector("[data-label-type]") || {}).value || "product";
    const productField = document.querySelector("[data-label-product-field]");
    const locationField = document.querySelector("[data-label-location-field]");
    const lotField = document.querySelector("[data-label-lot-field]");
    if (productField) productField.style.display = type === "location" ? "none" : "";
    if (locationField) locationField.style.display = type === "location" ? "" : "none";
    if (lotField) lotField.style.display = type === "lot" ? "" : "none";
  }

  function renderLabelPreview() {
    const host = document.getElementById("labelPreview");
    if (!host) return;
    const value = labelValue();
    const lines = value.lines.filter(Boolean).map(function (line) { return "<div>" + esc(line) + "</div>"; }).join("");
    host.innerHTML = '<div class="label-card"><div class="label-main"><strong>' + esc(value.title) + "</strong>" + lines + '</div><div class="label-codes"><canvas id="labelBarcode"></canvas><div id="labelQr" class="label-qr"></div></div></div>';
    const barcode = document.getElementById("labelBarcode");
    if (barcode && window.JsBarcode) {
      try { window.JsBarcode(barcode, value.code, { format: "CODE128", width: 1.6, height: 42, displayValue: true, fontSize: 11, margin: 0 }); } catch (error) { /* noop */ }
    }
    const qr = document.getElementById("labelQr");
    if (qr && window.QRCode) {
      qr.innerHTML = "";
      try {
        new window.QRCode(qr, {
          text: value.qr,
          width: 82,
          height: 82,
          colorDark: "#10231a",
          colorLight: "#ffffff",
          correctLevel: window.QRCode.CorrectLevel.M
        });
      } catch (error) { /* noop */ }
    }
  }

  function openLabelModal() {
    if (!window.JsBarcode || !window.QRCode) {
      toast("Label tools unavailable", "The barcode/QR libraries could not be loaded. Check the internet connection.", "danger");
      return;
    }
    const body = '<div class="row g-3"><div class="col-md-4"><label class="form-label">Label type</label><select class="form-select" data-label-type><option value="product">Product</option><option value="lot">Product lot</option><option value="location">Storage location</option></select></div>' +
      '<div class="col-md-4" data-label-product-field><label class="form-label">Product</label><select class="form-select" data-label-product>' + productOptions() + "</select></div>" +
      '<div class="col-md-4" data-label-location-field style="display:none"><label class="form-label">Location</label><select class="form-select" data-label-location>' + locationOptions() + "</select></div>" +
      '<div class="col-md-4" data-label-lot-field style="display:none"><label class="form-label">Lot</label><input class="form-control" data-label-lot value="' + esc((state.data.products[0] && state.data.products[0].lot) || "") + '"></div>' +
      '<div class="col-md-3"><label class="form-label">Copies</label><input class="form-control" type="number" min="1" max="50" value="1" data-label-copies></div>' +
      '<div class="col-12"><div id="labelPreview" class="label-preview"></div></div></div>' +
      '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-print me-1 text-success"></i>The label contains a CODE128 barcode and a QR code. Print on A4 or a label printer; each label is 90 × 55 mm.</div>';
    openModal({
      title: "Print inventory labels",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" data-action="print-labels-print"><i class="fa-solid fa-print me-1"></i>Print labels</button>',
      size: "modal-xl"
    });
    window.setTimeout(function () { toggleLabelFields(); renderLabelPreview(); }, 80);
  }

  async function printLabels() {
    const value = labelValue();
    const copies = Math.max(1, Math.min(50, num((document.querySelector("[data-label-copies]") || {}).value, 1)));
    let barcodeUrl = "";
    let qrUrl = "";
    try {
      const canvas = document.createElement("canvas");
      window.JsBarcode(canvas, value.code, { format: "CODE128", width: 2, height: 55, displayValue: true, fontSize: 12, margin: 0 });
      barcodeUrl = canvas.toDataURL("image/png");
    } catch (error) { /* noop */ }
    try {
      const qrHost = document.createElement("div");
      new window.QRCode(qrHost, {
        text: value.qr,
        width: 180,
        height: 180,
        colorDark: "#10231a",
        colorLight: "#ffffff",
        correctLevel: window.QRCode.CorrectLevel.M
      });
      const qrCanvas = qrHost.querySelector("canvas");
      qrUrl = qrCanvas ? qrCanvas.toDataURL("image/png") : ((qrHost.querySelector("img") || {}).src || "");
    } catch (error) { /* noop */ }
    const label = '<div class="print-label"><div class="pl-copy"><strong>' + esc(value.title) + "</strong>" + value.lines.filter(Boolean).map(function (line) { return "<div>" + esc(line) + "</div>"; }).join("") + '</div><div class="pl-codes">' + (barcodeUrl ? '<img src="' + barcodeUrl + '" alt="">' : "") + (qrUrl ? '<img src="' + qrUrl + '" alt="">' : "") + "</div></div>";
    const win = window.open("", "_blank");
    if (!win) {
      toast("Popup blocked", "Allow popups for this site to print labels.", "warning");
      return;
    }
    win.document.write('<!doctype html><html><head><title>Waypoint labels</title><style>' +
      "@page{size:A4;margin:8mm}body{font-family:Segoe UI,Arial,sans-serif;margin:0;color:#10231a}.sheet{display:grid;grid-template-columns:1fr 1fr;gap:4mm}.print-label{border:1px dashed #c9dccf;border-radius:3mm;padding:4mm;min-height:50mm;display:flex;justify-content:space-between;gap:3mm;break-inside:avoid}.pl-copy{font-size:8pt;line-height:1.35}.pl-copy strong{display:block;font-size:10pt;margin-bottom:1mm}.pl-codes{display:flex;flex-direction:column;align-items:flex-end;justify-content:center}.pl-codes img{max-width:44mm;max-height:16mm}.pl-codes img:last-child{width:18mm;height:18mm;margin-top:1mm}" +
      "</style></head><body><div class=\"sheet\">" + label.repeat(copies) + "</div><script>window.onload=function(){window.print()}<\/script></body></html>");
    win.document.close();
    toast("Print ready", copies + " label" + (copies === 1 ? "" : "s") + " opened in the print dialog.");
  }

  async function openStockCard(sku) {
    try {
      const data = await apiRequest("/inventory/stock-card/" + encodeURIComponent(sku));
      state.stockCard = data;
      const product = data.product;
      const metrics = data.metrics;
      const bucketRows = data.buckets.map(function (bucket) {
        return "<tr><td><span class=\"strong\">" + esc(bucket.location) + "</span></td>" +
          "<td class=\"muted\">" + esc(bucket.lot) + "</td>" +
          "<td>" + bucket.onHand + "</td><td>" + bucket.allocated + "</td><td>" + bucket.damaged + "</td>" +
          "<td><span class=\"strong\" style=\"color:var(--tf-green-deep)\">" + bucket.available + "</span></td>" +
          "<td class=\"muted\">" + esc(fmtDateInput(bucket.expiry)) + "</td></tr>";
      }).join("");
      const movementRows = data.movements.map(function (movement) {
        return "<tr><td class=\"muted\" style=\"white-space:nowrap\">" + esc(movement.time) + "</td>" +
          "<td>" + movementBadge(movement.type) + "</td>" +
          "<td><span class=\"strong\" style=\"color:" + (movement.qty < 0 ? "var(--tf-red)" : "var(--tf-green-deep)") + "\">" + (movement.qty > 0 ? "+" : "") + movement.qty + "</span></td>" +
          "<td class=\"muted\">" + esc([movement.from, movement.to].filter(Boolean).join(" → ") || "—") + "</td>" +
          "<td class=\"muted\">" + esc(movement.reference || "—") + "</td>" +
          "<td class=\"muted\">" + esc(movement.actor) + "</td></tr>";
      }).join("");
      const body = '<div class="row g-3 mb-3">' +
        '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">On hand</div><div class="value">' + metrics.onHand + "</div></div></div>" +
        '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">Available</div><div class="value">' + metrics.available + "</div></div></div>" +
        '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">Stock value</div><div class="value">' + money(metrics.stockValue) + "</div></div></div>" +
        '<div class="col-6 col-md-3"><div class="stat-tile"><div class="label">30-day turnover</div><div class="value">' + metrics.turnover30 + "×</div></div></div>" +
        "</div>" +
        '<div class="d-flex flex-wrap gap-2 mb-3"><span class="badge-soft badge-grey">' + esc(product.category) + "</span>" +
        '<span class="badge-soft badge-grey">Reorder ' + product.reorder + "</span>" +
        '<span class="badge-soft badge-grey">Last movement ' + esc(metrics.lastMovement) + "</span></div>" +
        '<div class="row g-4"><div class="col-lg-5"><h6 class="fw-bold">Buckets by location</h6>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Location</th><th>Lot</th><th>On hand</th><th>Allocated</th><th>Damaged</th><th>Available</th><th>Expiry</th></tr></thead><tbody>' +
        (bucketRows || '<tr><td colspan="7" class="muted">No stock buckets.</td></tr>') + "</tbody></table></div></div>" +
        '<div class="col-lg-7"><h6 class="fw-bold">Movement history</h6><div style="max-height:310px;overflow:auto">' +
        '<table class="data-table"><thead><tr><th>Time</th><th>Type</th><th>Qty</th><th>Location</th><th>Reference</th><th>Actor</th></tr></thead><tbody>' +
        (movementRows || '<tr><td colspan="6" class="muted">No movements yet.</td></tr>') + "</tbody></table></div></div></div>";
      openModal({
        title: "Stock card · " + product.name,
        body: body,
        footer: '<button class="btn btn-soft" data-action="export-stock-card"><i class="fa-solid fa-download me-1"></i>Export CSV</button><button class="btn btn-tf" data-bs-dismiss="modal">Close</button>',
        size: "modal-xl"
      });
    } catch (error) {
      toastError(error);
    }
  }

  function exportStockCard() {
    const data = state.stockCard;
    if (!data) return;
    const rows = [["Stock card", data.product.name, data.product.sku], ["On hand", data.metrics.onHand], ["Allocated", data.metrics.allocated], ["Damaged", data.metrics.damaged], ["Available", data.metrics.available], ["Stock value", data.metrics.stockValue], [], ["Location", "Lot", "On hand", "Allocated", "Damaged", "Available", "Expiry"]];
    data.buckets.forEach(function (bucket) { rows.push([bucket.location, bucket.lot, bucket.onHand, bucket.allocated, bucket.damaged, bucket.available, bucket.expiry || ""]); });
    rows.push([], ["Time", "Type", "Qty", "From", "To", "Reference", "Actor", "Note"]);
    data.movements.forEach(function (movement) { rows.push([movement.time, movement.type, movement.qty, movement.from || "", movement.to || "", movement.reference || "", movement.actor, movement.note || ""]); });
    downloadCsv("waypoint-stock-card-" + data.product.sku + ".csv", rows);
    toast("Stock card exported", data.product.name + " history saved as CSV.");
  }

  function openReorderModal(sku) {
    const product = findProduct(sku);
    if (!product) return;
    const suggested = Number(product.suggestedOrder) > 0
      ? Number(product.suggestedOrder)
      : Math.max(1, Number(product.reorder) - available(product));
    const body = '<form id="modalForm" data-form="reorder"><input type="hidden" name="sku" value="' + esc(product.sku) + '">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><div class="module-icon mb-0" style="width:48px;height:48px"><i class="fa-solid fa-cart-plus"></i></div><div><div class="strong">' + esc(product.name) + '</div><div class="muted small">' + esc(product.sku) + " · " + product.onHand + " on hand · reorder at " + product.reorder + "</div></div></div>" +
      '<div class="stocktake-review-stats mb-3"><div><span>Daily usage</span><strong>' + Number(product.avgDailyUsage || 0).toFixed(2) + '</strong></div><div><span>Lead time</span><strong>' + (product.leadTimeDays || 7) + ' days</strong></div><div><span>On order</span><strong>' + Number(product.incoming || 0) + '</strong></div></div>' +
      '<div class="row g-3"><div class="col-md-4"><label class="form-label">Requested quantity</label><input class="form-control" type="number" name="qty" min="1" value="' + suggested + '" required></div>' +
      '<div class="col-md-8"><label class="form-label">Notes</label><input class="form-control" name="notes" value="Low stock replenishment"></div></div>' +
      '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-circle-info me-1 text-success"></i>Suggested quantity uses recent dispatch usage, a 7-day lead time, reorder level, available stock and open purchase orders.</div></form>';
    openModal({
      title: "Reorder " + product.name,
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Create request</button>',
      size: "modal-lg"
    });
  }

  function openPurchaseOrderModal(id) {
    const request = (state.data.replenishment || []).find(function (item) { return item.id === id; });
    if (!request) return;
    const expected = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const body = '<form id="modalForm" data-form="purchase-order"><input type="hidden" name="id" value="' + request.id + '">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><div class="module-icon mb-0" style="width:48px;height:48px"><i class="fa-solid fa-file-invoice"></i></div><div><div class="strong">' + esc(request.name) + '</div><div class="muted small">' + esc(request.sku) + " · request #" + request.id + " · " + request.qty + " units</div></div></div>" +
      '<div class="row g-3"><div class="col-md-7"><label class="form-label">Supplier</label><div class="d-flex gap-2"><select class="form-select" name="supplierId">' + supplierOptions(request.supplierId) + '</select><button type="button" class="btn btn-soft" data-action="manage-suppliers" aria-label="Manage suppliers"><i class="fa-solid fa-plus"></i></button></div></div>' +
      '<div class="col-md-5"><label class="form-label">Expected date</label><input class="form-control" type="date" name="expectedDate" value="' + expected + '" required></div>' +
      '<div class="col-md-4"><label class="form-label">Order quantity</label><input class="form-control" type="number" name="qty" min="1" value="' + request.qty + '" required></div>' +
      '<div class="col-md-8"><label class="form-label">Notes</label><input class="form-control" name="notes" value="' + esc(request.notes || "") + '"></div></div>' +
      '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-circle-info me-1 text-success"></i>This creates a purchase order number. Receiving it later will add the stock and movement automatically.</div></form>';
    openModal({
      title: "Create purchase order",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Create PO</button>',
      size: "modal-lg"
    });
  }

  function openReceivePurchaseModal(id) {
    const request = (state.data.replenishment || []).find(function (item) { return item.id === id; });
    if (!request) return;
    const product = findProduct(request.sku);
    const location = product ? product.location : "RCV-01";
    const lot = product ? product.lot : "LOT-PO-" + new Date().getFullYear();
    const orderedQty = Number(request.orderedQty || request.qty);
    const receivedQty = Number(request.receivedQty || 0);
    const remaining = Math.max(0, Number(request.remainingQty == null ? orderedQty - receivedQty : request.remainingQty));
    const qty = remaining > 0 ? remaining : 1;
    const body = '<form id="modalForm" data-form="receive-po"><input type="hidden" name="id" value="' + request.id + '">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><div class="module-icon mb-0" style="width:48px;height:48px"><i class="fa-solid fa-boxes-stacked"></i></div><div><div class="strong">' + esc(request.name) + '</div><div class="muted small">' + esc(request.poNo || "PO") + " · " + esc(request.supplier || "supplier") + " · " + esc(request.expectedDate ? fmtDateInput(request.expectedDate) : "no ETA") + "</div></div></div>" +
      '<div class="stocktake-review-stats mb-3"><div><span>Ordered</span><strong>' + orderedQty + '</strong></div><div><span>Received</span><strong>' + receivedQty + '</strong></div><div><span>Outstanding</span><strong>' + remaining + '</strong></div></div>' +
      '<div class="row g-3"><div class="col-md-4"><label class="form-label">Received quantity</label><input class="form-control" type="number" name="qty" min="1" max="' + remaining + '" value="' + qty + '" required></div>' +
      '<div class="col-md-4"><label class="form-label">Location</label><select class="form-select" name="location">' + locationOptions(location) + "</select></div>" +
      '<div class="col-md-4"><label class="form-label">Lot</label><input class="form-control" name="lot" value="' + esc(lot) + '" required></div></div>' +
      '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-arrow-down me-1 text-success"></i>This adds the received quantity to the stock bucket and writes a PURCHASE_RECEIPT movement.</div></form>';
    openModal({
      title: receivedQty > 0 ? "Receive more stock" : "Receive purchase order",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Receive into stock</button>',
      size: "modal-lg"
    });
  }

  function openExpiryWorkbench() {
    const rows = [];
    state.data.products.forEach(function (product) {
      (product.buckets || []).forEach(function (bucket) {
        if (!bucket.expiry) return;
        const days = Math.ceil((new Date(bucket.expiry + "T23:59:59").getTime() - Date.now()) / 86400000);
        if (days > 60) return;
        rows.push({ product: product, bucket: bucket, days: days });
      });
    });
    rows.sort(function (a, b) { return a.days - b.days; });
    const body = '<div class="alert alert-light border mb-3" style="font-size:.76rem"><i class="fa-solid fa-hourglass-half me-1 text-success"></i>Lots expiring within 60 days. FEFO allocation already prioritises the earliest expiry; use the stock card to review each lot.</div>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>Product</th><th>Location / lot</th><th>On hand</th><th>Expiry</th><th>Days</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (row) {
        return "<tr><td><span class=\"strong\">" + esc(row.product.name) + "</span><div class=\"sku mt-1\">" + esc(row.product.sku) + "</div></td>" +
          "<td>" + esc(row.bucket.location) + '<div class="muted" style="font-size:.68rem">' + esc(row.bucket.lot) + "</div></td>" +
          "<td>" + row.bucket.onHand + "</td><td>" + esc(fmtDateInput(row.bucket.expiry)) + "</td>" +
          "<td>" + expiryBadge(row.days) + "</td>" +
          '<td class="text-end"><button class="btn btn-sm btn-soft" data-action="stock-card" data-sku="' + esc(row.product.sku) + '">Card</button>' +
            (row.days <= 0 ? '<button class="btn btn-sm btn-soft text-danger" data-action="quarantine-stock" data-sku="' + esc(row.product.sku) + '" data-location="' + esc(row.bucket.location) + '" data-lot="' + esc(row.bucket.lot) + '">Quarantine</button>' : "") + "</td></tr>";
      }).join("") : '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-hourglass-half"></i><h5>No lots near expiry</h5><p>Nothing expires within 60 days.</p></div></td></tr>') +
      "</tbody></table></div>";
    openModal({ title: "Expiry workbench", body: body, footer: '<button class="btn btn-tf" data-bs-dismiss="modal">Close</button>', size: "modal-xl" });
  }

  function openLocationMap() {
    const locations = {};
    state.data.products.forEach(function (product) {
      (product.buckets || []).forEach(function (bucket) {
        if (!locations[bucket.location]) locations[bucket.location] = { location: bucket.location, skus: new Set(), onHand: 0, allocated: 0, damaged: 0 };
        const entry = locations[bucket.location];
        entry.skus.add(product.sku);
        entry.onHand += bucket.onHand;
        entry.allocated += bucket.allocated;
        entry.damaged += bucket.damaged;
      });
    });
    const cards = Object.values(locations).sort(function (a, b) { return b.onHand - a.onHand; }).map(function (entry) {
      const available = Math.max(0, entry.onHand - entry.allocated - entry.damaged);
      return '<div class="col-sm-6 col-lg-4"><div class="line-card h-100"><div class="d-flex justify-content-between align-items-start"><div><div class="line-title">' + esc(entry.location) + '</div><div class="line-sub">' + entry.skus.size + " SKU" + (entry.skus.size === 1 ? "" : "s") + "</div></div><span class=\"badge-soft badge-green\">" + entry.onHand + " on hand</span></div>" +
        '<div class="progress-thin mt-3"><div class="progress-bar" style="width:' + Math.min(100, Math.round((available / Math.max(1, entry.onHand)) * 100)) + '%"></div></div>' +
        '<div class="d-flex justify-content-between mt-2 muted" style="font-size:.68rem"><span>' + entry.allocated + " allocated</span><span>" + available + " available</span></div></div></div>";
    }).join("");
    openModal({
      title: "Stock by location",
      body: '<div class="alert alert-light border mb-3" style="font-size:.76rem"><i class="fa-solid fa-location-dot me-1 text-success"></i>Current buckets grouped by storage location. Quarantine is shown as QUA-01.</div><div class="row g-3">' + (cards || '<div class="col-12 muted">No stock locations.</div>') + "</div>",
      footer: '<button class="btn btn-tf" data-bs-dismiss="modal">Close</button>',
      size: "modal-xl"
    });
  }

  function exportStock() {
    const rows = [["SKU", "Product", "Location", "Lot", "On hand", "Allocated", "Damaged", "Available", "Expiry"]];
    state.data.products.forEach(function (product) {
      const buckets = product.buckets && product.buckets.length ? product.buckets : [{ location: product.location, lot: product.lot, onHand: product.onHand, allocated: product.allocated, damaged: product.damaged, expiry: product.expiry === "—" ? "" : product.expiry }];
      buckets.forEach(function (bucket) {
        rows.push([product.sku, product.name, bucket.location, bucket.lot, bucket.onHand, bucket.allocated, bucket.damaged, Math.max(0, bucket.onHand - bucket.allocated - bucket.damaged), bucket.expiry || ""]);
      });
    });
    downloadCsv("waypoint-inventory.csv", rows);
    toast("Inventory exported", "The stock ledger was exported as CSV.");
  }

  async function updateReplenishment(id, status) {
    try {
      await apiRequest("/inventory/replenishment/" + id, { method: "PATCH", body: { status: status } });
      await reloadData();
      toast("Replenishment updated", "Request marked " + status.toLowerCase() + ".");
    } catch (error) {
      toastError(error);
    }
  }

  function stopScanner() {
    const scanner = state.scanner;
    state.scanner = null;
    if (!scanner) return;
    try {
      scanner.stop().then(function () { try { scanner.clear(); } catch (error) { /* noop */ } }).catch(function () { /* noop */ });
    } catch (error) { /* noop */ }
  }

  function startScanner(targetRole, mode) {
    if (!window.Html5Qrcode) {
      toast("Scanner unavailable", "The camera scanner library could not be loaded. Check the internet connection or type the code.", "danger");
      return;
    }
    const target = document.querySelector('[data-role="' + targetRole + '"]');
    if (!target) return;
    openModal({
      title: "Scan " + (mode === "location" ? "location" : "product"),
      body: '<div id="scannerRegion" style="width:100%;max-width:420px;margin:0 auto;border-radius:14px;overflow:hidden"></div><div id="scannerStatus" class="alert alert-light border mt-3 mb-0" style="font-size:.76rem">Point the camera at a barcode or QR code.</div>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button>',
      size: "modal-lg"
    });
    const modalEl = document.getElementById("tfModal");
    const onHide = function () { modalEl.removeEventListener("hidden.bs.modal", onHide); stopScanner(); };
    if (modalEl) modalEl.addEventListener("hidden.bs.modal", onHide);
    window.setTimeout(function () {
      const status = document.getElementById("scannerStatus");
      const scanner = new window.Html5Qrcode("scannerRegion");
      state.scanner = scanner;
      scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 160 } }, function (decodedText) {
        const code = String(decodedText || "").trim();
        if (mode === "barcode") {
          target.value = code;
          target.dispatchEvent(new Event("change", { bubbles: true }));
          stopScanner();
          closeModal();
          toast("Barcode scanned", code + " added to the form.");
          return;
        }
        const product = state.data.products.find(function (item) {
          return String(item.sku).toLowerCase() === code.toLowerCase() || String(item.barcode || "").toLowerCase() === code.toLowerCase();
        });
        if (mode === "location") {
          const location = String(code).toUpperCase();
          if (LOCATIONS.indexOf(location) === -1) {
            if (status) status.textContent = "Scanned “" + code + "” is not a known location.";
            return;
          }
          target.value = location;
          target.dispatchEvent(new Event("change", { bubbles: true }));
          stopScanner();
          closeModal();
          toast("Location scanned", location + " selected.");
          return;
        }
        if (!product) {
          if (status) status.textContent = "Scanned “" + code + "” is not a known product.";
          return;
        }
        target.value = product.sku;
        target.dispatchEvent(new Event("change", { bubbles: true }));
        stopScanner();
        closeModal();
        toast("Product scanned", product.name + " selected.");
      }, function () { /* scan errors are normal between frames */ }).catch(function (error) {
        if (status) status.textContent = "Camera could not start: " + (error && error.message ? error.message : "permission denied") + ".";
      });
    }, 250);
  }

  function floorCodeFromScan(value) {
    let code = String(value == null ? "" : value).trim();
    if (/^https?:\/\//i.test(code)) {
      try {
        const url = new URL(code);
        code = url.searchParams.get("code") || url.searchParams.get("sku") || url.searchParams.get("location") || code;
      } catch (error) { /* keep the original text */ }
    }
    return code;
  }

  function floorScanAction(label, icon, attrs) {
    return '<button class="btn btn-sm btn-soft" ' + attrs + '><i class="fa-solid ' + icon + ' me-1"></i>' + label + "</button>";
  }

  function floorProductResult(product, scanned) {
    const buckets = (product.buckets || []).map(function (bucket) {
      return '<div class="scan-bucket"><span><i class="fa-solid fa-location-dot"></i> ' + esc(bucket.location) + '</span><span>' + esc(bucket.lot) + '</span><strong>' + bucket.onHand + "</strong></div>";
    }).join("");
    return '<div class="scan-hit">' +
      '<div class="scan-hit-head"><span class="scan-hit-ico"><i class="fa-solid fa-box"></i></span><div><span class="scan-kicker">Product found</span><h3>' + esc(product.name) + '</h3><p>' + esc(product.sku) + " · " + esc(product.category) + " · scanned " + esc(scanned) + "</p></div></div>" +
      '<div class="scan-figures"><div><span>On hand</span><strong>' + product.onHand + '</strong></div><div><span>Available</span><strong>' + available(product) + '</strong></div><div><span>Allocated</span><strong>' + product.allocated + '</strong></div><div><span>Reorder</span><strong>' + product.reorder + "</strong></div></div>" +
      '<div class="scan-buckets">' + (buckets || '<div class="scan-muted">No stock buckets for this product.</div>') + "</div>" +
      '<div class="scan-hit-actions">' +
        floorScanAction("Stock card", "fa-chart-simple", 'data-action="floor-stock-card" data-sku="' + esc(product.sku) + '"') +
        floorScanAction("Count", "fa-clipboard-check", 'data-action="floor-count" data-sku="' + esc(product.sku) + '"') +
        floorScanAction("Transfer", "fa-right-left", 'data-action="floor-transfer" data-sku="' + esc(product.sku) + '"') +
        floorScanAction("Reorder", "fa-cart-plus", 'data-action="floor-reorder" data-sku="' + esc(product.sku) + '"') +
      "</div></div>";
  }

  function floorLocationResult(location) {
    const products = state.data.products.filter(function (product) {
      return (product.buckets || []).some(function (bucket) { return String(bucket.location).toUpperCase() === location; });
    });
    const rows = products.map(function (product) {
      const bucket = (product.buckets || []).find(function (item) { return String(item.location).toUpperCase() === location; });
      return '<div class="scan-bucket scan-bucket-action"><span><strong>' + esc(product.name) + '</strong><small>' + esc(product.sku) + " · " + esc(bucket.lot) + "</small></span><span>" + bucket.onHand + " on hand</span>" + floorScanAction("Card", "fa-arrow-right", 'data-action="floor-stock-card" data-sku="' + esc(product.sku) + '"') + "</div>";
    }).join("");
    return '<div class="scan-hit">' +
      '<div class="scan-hit-head"><span class="scan-hit-ico blue"><i class="fa-solid fa-location-dot"></i></span><div><span class="scan-kicker">Storage location</span><h3>' + esc(location) + '</h3><p>' + products.length + " products currently stored here</p></div></div>" +
      '<div class="scan-buckets">' + (rows || '<div class="scan-muted">No stock is stored at this location.</div>') + "</div>" +
      '<div class="scan-hit-actions"><a href="#inventory" data-view="inventory" class="btn btn-sm btn-soft"><i class="fa-solid fa-warehouse me-1"></i>Open inventory</a></div></div>';
  }

  function floorReceiptResult(receipt) {
    const action = receipt.status === "PUTAWAY" ? "putaway" : "receive";
    const label = receipt.status === "PUTAWAY" ? "Put away" : "Receive";
    return '<div class="scan-hit">' +
      '<div class="scan-hit-head"><span class="scan-hit-ico amber"><i class="fa-solid fa-truck-ramp-box"></i></span><div><span class="scan-kicker">Inbound receipt</span><h3>' + esc(receipt.no) + '</h3><p>' + esc(receipt.customer) + " · dock " + esc(receipt.dock) + " · " + esc(receipt.expected) + "</p></div></div>" +
      '<div class="scan-figures"><div><span>Status</span><strong style="font-size:.85rem">' + esc(receipt.status.replace(/_/g, " ")) + '</strong></div><div><span>Lines</span><strong>' + receipt.lines.length + '</strong></div><div><span>Expected</span><strong>' + receipt.lines.reduce(function (sum, line) { return sum + line.expected; }, 0) + "</strong></div></div>" +
      '<div class="scan-hit-actions"><button class="btn btn-tf" data-action="floor-open-receipt" data-no="' + esc(receipt.no) + '" data-mode="' + action + '"><i class="fa-solid fa-check me-1"></i>' + label + '</button>' + floorScanAction("View receipt", "fa-eye", 'data-action="floor-open-receipt" data-no="' + esc(receipt.no) + '" data-mode="view"') + "</div></div>";
  }

  function floorOrderResult(order) {
    const mode = order.status === "DRAFT" ? "allocate" : order.status === "READY_TO_DISPATCH" ? "dispatch" : ["ALLOCATED", "PICKING", "PACKED"].indexOf(order.status) !== -1 ? "pick" : "view";
    const label = mode === "allocate" ? "Allocate stock" : mode === "pick" ? "Pick & pack" : mode === "dispatch" ? "Dispatch" : "View order";
    const lines = order.lines.map(function (line) {
      return '<div class="scan-bucket"><span><strong>' + esc(line.name) + '</strong><small>' + esc(line.sku) + "</small></span><span>" + line.ordered + " ordered · " + line.picked + " picked</span></div>";
    }).join("");
    return '<div class="scan-hit">' +
      '<div class="scan-hit-head"><span class="scan-hit-ico blue"><i class="fa-solid fa-truck-fast"></i></span><div><span class="scan-kicker">Outbound order</span><h3>' + esc(order.no) + '</h3><p>' + esc(order.customer) + " · " + esc(order.destination) + "</p></div></div>" +
      '<div class="scan-figures"><div><span>Status</span><strong style="font-size:.82rem">' + esc(order.status.replace(/_/g, " ")) + '</strong></div><div><span>Lines</span><strong>' + order.lines.length + '</strong></div><div><span>Progress</span><strong>' + order.progress + "%</strong></div></div>" +
      '<div class="scan-buckets">' + lines + "</div>" +
      '<div class="scan-hit-actions"><button class="btn btn-tf" data-action="floor-open-order" data-no="' + esc(order.no) + '" data-mode="' + mode + '"><i class="fa-solid fa-check me-1"></i>' + label + "</button></div></div>";
  }

  function floorTaskResult(task, scanned) {
    return '<div class="scan-hit">' +
      '<div class="scan-hit-head"><span class="scan-hit-ico"><i class="fa-solid fa-clipboard-list"></i></span><div><span class="scan-kicker">Pick task</span><h3>' + esc(task.no) + '</h3><p>' + esc(task.orderNo) + " · " + esc(task.location) + " · " + esc(task.lot) + "</p></div></div>" +
      '<div class="scan-figures"><div><span>Product</span><strong style="font-size:.82rem">' + esc(task.name) + '</strong></div><div><span>SKU</span><strong style="font-size:.82rem">' + esc(task.sku) + '</strong></div><div><span>Pick qty</span><strong>' + task.qty + "</strong></div></div>" +
      '<div class="scan-hit-actions">' + (task.status === "PICKED"
        ? '<span class="badge-soft badge-green"><i class="fa-solid fa-check me-1"></i>Already picked</span>'
        : '<button class="btn btn-tf" data-action="floor-confirm-task" data-task="' + esc(task.no) + '" data-code="' + esc(scanned) + '"><i class="fa-solid fa-barcode me-1"></i>Confirm pick</button>') + "</div></div>";
  }

  function floorUnknownResult(code) {
    const needle = String(code).toLowerCase();
    const suggestions = state.data.products.filter(function (product) {
      return String(product.sku).toLowerCase().indexOf(needle) !== -1 || String(product.barcode || "").toLowerCase().indexOf(needle) !== -1 || String(product.name).toLowerCase().indexOf(needle) !== -1;
    }).slice(0, 4).map(function (product) {
      return '<button class="scan-suggestion" data-floor-code="' + esc(product.sku) + '"><i class="fa-solid fa-box"></i><span><strong>' + esc(product.name) + '</strong><small>' + esc(product.sku) + "</small></span></button>";
    }).join("");
    return '<div class="scan-hit scan-miss"><div class="scan-hit-head"><span class="scan-hit-ico red"><i class="fa-solid fa-circle-question"></i></span><div><span class="scan-kicker">No exact match</span><h3>' + esc(code) + '</h3><p>Check the label or type a product SKU, barcode, location, receipt, order or pick task.</p></div></div>' +
      (suggestions ? '<div class="scan-suggestions">' + suggestions + "</div>" : "") + "</div>";
  }

  function processFloorCode(value) {
    const host = document.getElementById("floorScanResult");
    if (!host) return;
    const code = floorCodeFromScan(value);
    if (!code) return;
    const needle = code.toLowerCase();
    const product = state.data.products.find(function (item) {
      return String(item.sku).toLowerCase() === needle || String(item.barcode || "").toLowerCase() === needle;
    });
    if (product) {
      host.innerHTML = floorProductResult(product, code);
      host.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const locations = Array.from(new Set([].concat(LOCATIONS, state.data.products.flatMap(function (item) {
      return (item.buckets || []).map(function (bucket) { return String(bucket.location).toUpperCase(); });
    }))));
    const location = locations.find(function (item) { return item.toLowerCase() === needle; });
    if (location) {
      host.innerHTML = floorLocationResult(location);
      host.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const receipt = state.data.receipts.find(function (item) { return String(item.no).toLowerCase() === needle; });
    if (receipt) {
      host.innerHTML = floorReceiptResult(receipt);
      host.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const order = state.data.orders.find(function (item) { return String(item.no).toLowerCase() === needle; });
    if (order) {
      host.innerHTML = floorOrderResult(order);
      host.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const task = state.data.pickTasks.find(function (item) { return String(item.no).toLowerCase() === needle; });
    if (task) {
      host.innerHTML = floorTaskResult(task, code);
      host.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    host.innerHTML = floorUnknownResult(code);
    host.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function startFloorCamera() {
    const status = document.getElementById("floorScannerStatus");
    const region = document.getElementById("floorScannerRegion");
    if (!region) return;
    if (!window.Html5Qrcode) {
      if (status) status.textContent = "The camera library could not be loaded. Type the code below instead.";
      return;
    }
    if (!window.isSecureContext) {
      if (status) status.textContent = "Camera scanning needs HTTPS or localhost. Type the code below on this connection.";
      return;
    }
    stopScanner();
    const scanner = new window.Html5Qrcode("floorScannerRegion");
    state.scanner = scanner;
    scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 160 } }, function (decodedText) {
      stopScanner();
      if (status) status.textContent = "Scanned " + decodedText;
      processFloorCode(decodedText);
    }, function () { /* scan errors are normal between frames */ }).catch(function (error) {
      if (status) status.textContent = "Camera could not start: " + (error && error.message ? error.message : "permission denied") + ". Type the code below instead.";
    });
  }

  function openFloorScanModal(code) {
    openModal({
      title: "Scan anything",
      body: '<div class="floor-scanner-wrap">' +
        '<div class="scan-camera"><div id="floorScannerRegion"></div><div id="floorScannerStatus" class="scan-camera-status">Starting camera…</div></div>' +
        '<form class="floor-lookup floor-lookup-modal" data-floor-lookup><i class="fa-solid fa-keyboard"></i><input name="code" id="floorScanCode" placeholder="Type SKU, barcode, location, receipt, order or task" autocomplete="off"><button class="btn btn-tf" type="submit">Look up</button></form>' +
        '<div id="floorScanResult" class="scan-result-host"><div class="scan-placeholder"><i class="fa-solid fa-barcode"></i><span>Point the camera at a label, or type a code above.</span></div></div>' +
        "</div>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>',
      size: "modal-lg"
    });
    const modalEl = document.getElementById("tfModal");
    const onHide = function () {
      modalEl.removeEventListener("hidden.bs.modal", onHide);
      stopScanner();
    };
    if (modalEl) modalEl.addEventListener("hidden.bs.modal", onHide);
    setTimeout(function () {
      if (code) {
        const input = document.getElementById("floorScanCode");
        if (input) input.value = code;
        processFloorCode(code);
      } else {
        startFloorCamera();
      }
    }, 260);
  }

  async function confirmFloorPick(taskNo, code) {
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      const result = await apiRequest("/pick-tasks/" + encodeURIComponent(taskNo) + "/confirm", {
        method: "POST",
        body: { code: code || undefined }
      });
      await reloadData();
      closeModal();
      toast(result.orderStatus === "READY_TO_DISPATCH" ? "Pick complete" : "Pick confirmed",
        taskNo + (result.remaining ? " · " + result.remaining + " task" + (result.remaining === 1 ? "" : "s") + " left" : " · order ready to dispatch."));
    } catch (error) {
      toastError(error);
    }
  }

  function openTransferModal(sku) {
    const body = '<form id="modalForm" data-form="transfer"><div class="row g-3">' +
      '<div class="col-md-6"><label class="form-label">Product</label><div class="d-flex gap-2"><select class="form-select" name="sku" data-role="transfer-product">' + productOptions(sku) + '</select><button type="button" class="btn btn-soft" data-action="scan-code" data-scan-target="transfer-product" data-scan-mode="product" aria-label="Scan product"><i class="fa-solid fa-barcode"></i></button></div></div>' +
      '<div class="col-md-6"><label class="form-label">Destination location</label><div class="d-flex gap-2"><select class="form-select" name="destination" data-role="transfer-destination">' + locationOptions("STO-A-02-01") + '</select><button type="button" class="btn btn-soft" data-action="scan-code" data-scan-target="transfer-destination" data-scan-mode="location" aria-label="Scan location"><i class="fa-solid fa-qrcode"></i></button></div></div>' +
      '<div class="col-md-4"><label class="form-label">Quantity</label><input class="form-control" type="number" name="qty" min="1" value="10"></div>' +
      '<div class="col-md-8"><label class="form-label">Note</label><input class="form-control" name="note" placeholder="Consolidation / space release"></div>' +
      '</div><div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem" id="transferHint"></div></form>';
    openModal({
      title: "Transfer stock",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Request transfer</button>',
      size: "modal-lg"
    });
    setTimeout(updateTransferHint, 20);
  }

  function updateTransferHint() {
    const select = document.querySelector('[data-role="transfer-product"]');
    const hint = document.getElementById("transferHint");
    if (!select || !hint) return;
    const product = findProduct(select.value);
    if (product) hint.innerHTML = '<i class="fa-solid fa-circle-info me-1 text-success"></i>' + esc(product.name) + " · " + available(product) + " available at " + esc(product.location) + ".";
  }

  function stocktakeCountLine(line) {
    const reserved = Number(line.allocated || 0) + Number(line.damaged || 0);
    return '<div class="stocktake-line">' +
      '<div class="stocktake-line-main"><strong>' + esc(line.location) + '</strong><small>' + esc(line.lot) + " · " + esc(line.name) + " · " + esc(line.sku) + (line.expiry ? " · exp " + esc(fmtDateInput(line.expiry)) : "") + "</small></div>" +
      '<div class="stocktake-line-system"><span>System</span><strong>' + line.system + '</strong>' + (reserved ? '<small>' + reserved + " reserved/damaged</small>" : "") + "</div>" +
      '<div class="stocktake-line-input"><label>Counted</label><input class="form-control" type="number" min="0" required data-count-line data-line-id="' + line.id + '" data-system="' + line.system + '" value="' + (line.counted == null ? "" : line.counted) + '" placeholder="' + line.system + '"></div>' +
    "</div>";
  }

  function openProductCountModal(sku) {
    const product = findProduct(sku);
    if (!product) {
      toast("Choose a product", "Open inventory and select a product to count.", "warning");
      return;
    }
    const buckets = product.buckets || [];
    if (!buckets.length) {
      toast("No stock lines", product.name + " has no stock buckets to count.", "warning");
      return;
    }
    const lines = buckets.map(function (bucket) {
      return stocktakeCountLine({
        id: bucket.id, location: bucket.location, lot: bucket.lot, name: product.name, sku: product.sku,
        expiry: bucket.expiry, system: bucket.onHand, allocated: bucket.allocated, damaged: bucket.damaged, counted: null
      });
    }).join("");
    openModal({
      title: "Count " + product.name,
      body: '<form id="modalForm" data-form="product-stocktake"><input type="hidden" name="sku" value="' + esc(product.sku) + '">' +
        '<div class="stocktake-modal-head"><div><span class="scan-kicker">Physical count</span><div class="strong">' + esc(product.name) + '</div><div class="muted small">' + esc(product.sku) + " · " + buckets.length + " stock line" + (buckets.length === 1 ? "" : "s") + "</div></div>" +
        '<button type="button" class="btn btn-sm btn-soft" data-action="stocktake-system-all"><i class="fa-solid fa-wand-magic-sparkles me-1"></i>Use system</button></div>' +
        '<div class="stocktake-count-tools"><span>Enter the physical quantity for every location and lot.</span><span id="stocktakeSummary"></span></div>' +
        '<div class="stocktake-lines">' + lines + "</div>" +
        '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-user-check me-1 text-success"></i>Submitting creates a stocktake and sends it to a manager. Stock does not change until it is approved.</div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Submit for approval</button>',
      size: "modal-xl"
    });
    setTimeout(updateStocktakeSummary, 30);
  }

  function openPlanStocktakeModal() {
    const categories = Array.from(new Set(state.data.products.map(function (product) { return product.category; }))).sort();
    const zones = ["STO-A", "STO-B", "STO-C", "RCV", "DSP", "QUA"];
    const assignees = [{ id: state.user.id, name: state.user.name + " (me)" }];
    (state.data.users || []).forEach(function (user) {
      if (user.active && user.id !== state.user.id && (user.permissions || []).some(function (permission) { return permission === "inventory" || permission === "*"; })) {
        assignees.push({ id: user.id, name: user.name });
      }
    });
    openModal({
      title: "Plan stocktake",
      body: '<form id="modalForm" data-form="plan-stocktake"><div class="row g-3">' +
        '<div class="col-md-6"><label class="form-label">Scope</label><select class="form-select" name="scope" data-stocktake-scope><option value="ZONE">Zone</option><option value="CATEGORY">Category</option><option value="PRODUCT">Single product</option><option value="ALL">All stock</option></select></div>' +
        '<div class="col-md-6" data-stocktake-field="ZONE"><label class="form-label">Zone</label><select class="form-select" name="zone">' + zones.map(function (zone) { return '<option>' + zone + "</option>"; }).join("") + "</select></div>" +
        '<div class="col-md-6" data-stocktake-field="CATEGORY" style="display:none"><label class="form-label">Category</label><select class="form-select" name="category">' + categories.map(function (category) { return "<option>" + esc(category) + "</option>"; }).join("") + "</select></div>" +
        '<div class="col-md-6" data-stocktake-field="PRODUCT" style="display:none"><label class="form-label">Product</label><select class="form-select" name="sku">' + productOptions() + "</select></div>" +
        '<div class="col-md-6"><label class="form-label">Assign to</label><select class="form-select" name="assignedTo">' + assignees.map(function (user) { return '<option value="' + user.id + '">' + esc(user.name) + "</option>"; }).join("") + "</select></div>" +
        '<div class="col-md-6"><label class="form-label">Due date</label><input class="form-control" type="date" name="dueDate" value="' + new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) + '"></div>' +
        '<div class="col-12"><label class="form-label">Instructions</label><input class="form-control" name="notes" placeholder="Optional note for the counting team"></div>' +
        '</div><div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-clipboard-list me-1 text-success"></i>The system snapshots every matching location and lot. After planning, the count opens for physical quantities.</div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Create stocktake</button>',
      size: "modal-lg"
    });
    setTimeout(toggleStocktakeScope, 30);
  }

  function toggleStocktakeScope() {
    const select = document.querySelector("[data-stocktake-scope]");
    if (!select) return;
    $$("[data-stocktake-field]").forEach(function (field) {
      field.style.display = field.getAttribute("data-stocktake-field") === select.value ? "" : "none";
    });
  }

  function updateStocktakeSummary() {
    const host = document.getElementById("stocktakeSummary");
    if (!host) return;
    const inputs = $$("[data-count-line]");
    let counted = 0;
    let variance = 0;
    inputs.forEach(function (input) {
      if (input.value === "") return;
      counted += 1;
      variance += Number(input.value || 0) - Number(input.dataset.system || 0);
    });
    host.innerHTML = '<strong>' + counted + "/" + inputs.length + "</strong> counted · variance <strong class=\"" + (variance ? "stocktake-variance" : "") + "\">" + (variance > 0 ? "+" : "") + variance + "</strong>";
  }

  async function openStocktakeCountModal(no) {
    let item = (state.data.stocktakes || []).find(function (stocktake) { return stocktake.no === no; });
    if (!item) {
      try {
        item = await apiRequest("/inventory/stocktakes/" + encodeURIComponent(no));
      } catch (error) {
        toastError(error);
        return;
      }
    }
    if (["APPROVED", "CANCELLED"].indexOf(item.status) !== -1) {
      openStocktakeReviewModal(no);
      return;
    }
    const lines = item.lines.map(stocktakeCountLine).join("");
    openModal({
      title: "Count " + item.no,
      body: '<form id="modalForm" data-form="stocktake-count"><input type="hidden" name="no" value="' + esc(item.no) + '">' +
        '<div class="stocktake-modal-head"><div><span class="scan-kicker">' + esc(stocktakeScopeLabel(item)) + '</span><div class="strong">' + esc(item.no) + '</div><div class="muted small">' + item.lineCount + " lines · " + esc(item.assignedToName) + (item.dueLabel ? " · due " + esc(item.dueLabel) : "") + "</div></div>" + (item.notes ? '<div class="stocktake-note">' + esc(item.notes) + "</div>" : "") + "</div>" +
        '<div class="stocktake-count-tools"><span>Count every location and lot. Blank lines are not accepted.</span><button type="button" class="btn btn-sm btn-soft" data-action="stocktake-system-all"><i class="fa-solid fa-wand-magic-sparkles me-1"></i>Use system</button></div>' +
        '<div class="stocktake-lines">' + lines + "</div>" +
        '<div class="stocktake-summary" id="stocktakeSummary"></div>' +
        '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-user-check me-1 text-success"></i>Submitting does not change stock. A manager must approve the variances first.</div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Submit for approval</button>',
      size: "modal-xl"
    });
    setTimeout(updateStocktakeSummary, 30);
  }

  function openStocktakeReviewModal(no) {
    const item = (state.data.stocktakes || []).find(function (stocktake) { return stocktake.no === no; });
    if (!item) return;
    const pending = item.status === "SUBMITTED";
    const rows = item.lines.map(function (line) {
      const variance = line.counted == null ? null : line.counted - line.system;
      return '<tr><td data-label="Product"><span class="strong">' + esc(line.name) + '</span><div class="muted" style="font-size:.66rem">' + esc(line.sku) + " · " + esc(line.lot) + "</div></td>" +
        '<td data-label="Location">' + esc(line.location) + "</td>" +
        '<td data-label="System">' + line.system + "</td>" +
        '<td data-label="Counted">' + (line.counted == null ? "—" : line.counted) + "</td>" +
        '<td data-label="Variance"><span class="' + (variance ? "stocktake-variance" : "muted") + '">' + (variance == null ? "—" : (variance > 0 ? "+" : "") + variance) + "</span></td></tr>";
    }).join("");
    const footer = '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>' +
      (pending && can("admin")
        ? '<button class="btn btn-soft text-danger" data-action="reject-stocktake" data-no="' + esc(item.no) + '">Reject</button><button class="btn btn-tf" data-action="approve-stocktake" data-no="' + esc(item.no) + '"><i class="fa-solid fa-check me-1"></i>Approve &amp; post</button>'
        : pending ? '<span class="badge-soft badge-amber">Awaiting manager approval</span>' : "");
    openModal({
      title: "Review " + item.no,
      body: '<div class="stocktake-review-head"><div class="d-flex flex-wrap gap-2 align-items-center">' + stocktakeBadge(item.status) + '<span class="badge-soft badge-grey">' + esc(stocktakeScopeLabel(item)) + '</span><span class="badge-soft badge-grey">' + item.lineCount + ' lines</span></div>' +
        '<div class="stocktake-review-stats"><div><span>Variance units</span><strong>' + (item.varianceUnits ? (item.varianceUnits > 0 ? "+" : "") + item.varianceUnits : "0") + '</strong></div><div><span>Variance lines</span><strong>' + item.varianceLines + '</strong></div><div><span>Submitted</span><strong style="font-size:.8rem">' + (item.submitted || "Not submitted") + "</strong></div></div>" +
        (item.reviewNote ? '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><strong>Review note:</strong> ' + esc(item.reviewNote) + "</div>" : "") +
        '</div><div class="table-wrap mt-3"><table class="data-table mobile-stack"><thead><tr><th>Product</th><th>Location</th><th>System</th><th>Counted</th><th>Variance</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        '<div class="mt-3"><label class="form-label">Review note</label><input class="form-control" id="stocktakeReviewNote" placeholder="Reason for approval or recount request" value="' + esc(item.reviewNote || "") + '"></div>' +
        '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-lock me-1 text-success"></i>Approval posts the counted quantities to stock and creates cycle-count movements in the audit trail.</div>',
      footer: footer,
      size: "modal-xl"
    });
  }

  async function approveStocktake(no) {
    const noteInput = document.getElementById("stocktakeReviewNote");
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      const result = await apiRequest("/inventory/stocktakes/" + encodeURIComponent(no) + "/approve", {
        method: "POST",
        body: { note: noteInput ? noteInput.value.trim() : "" }
      });
      closeModal();
      await reloadData();
      toast("Stocktake approved", result.changedLines + " line" + (result.changedLines === 1 ? "" : "s") + " adjusted · net " + (result.netVariance > 0 ? "+" : "") + result.netVariance + " units.");
    } catch (error) {
      toastError(error);
    }
  }

  async function rejectStocktake(no) {
    const noteInput = document.getElementById("stocktakeReviewNote");
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      await apiRequest("/inventory/stocktakes/" + encodeURIComponent(no) + "/reject", {
        method: "POST",
        body: { note: noteInput ? noteInput.value.trim() : "Rejected for recount" }
      });
      closeModal();
      await reloadData();
      toast("Stocktake rejected", no + " was returned for recount.");
    } catch (error) {
      toastError(error);
    }
  }

  async function cancelStocktake(no) {
    try {
      await apiRequest("/inventory/stocktakes/" + encodeURIComponent(no) + "/cancel", { method: "POST" });
      await reloadData();
      toast("Stocktake cancelled", no + " was closed without changing stock.");
    } catch (error) {
      toastError(error);
    }
  }

  function openAdjustModal(sku) {
    const body = '<form id="modalForm" data-form="adjust"><div class="row g-3">' +
      '<div class="col-md-8"><label class="form-label">Product</label><div class="d-flex gap-2"><select class="form-select" name="sku" data-role="adjust-product">' + productOptions(sku) + '</select><button type="button" class="btn btn-soft" data-action="scan-code" data-scan-target="adjust-product" data-scan-mode="product" aria-label="Scan product"><i class="fa-solid fa-barcode"></i></button></div></div>' +
      '<div class="col-md-4"><label class="form-label">Quantity delta</label><input class="form-control" type="number" name="delta" value="-1" required></div>' +
      '<div class="col-md-5"><label class="form-label">Reason</label><select class="form-select" name="reason"><option>DAMAGE</option><option>LOSS</option><option>FOUND</option><option>DATA_CORRECTION</option><option>EXPIRY</option></select></div>' +
      '<div class="col-md-7"><label class="form-label">Notes</label><input class="form-control" name="notes" placeholder="Required for the audit trail"></div>' +
      '</div><div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-lock me-1 text-success"></i>Adjustments above the threshold require manager approval in the full system.</div></form>';
    openModal({
      title: "Adjust stock",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Request adjustment</button>',
      size: "modal-lg"
    });
  }

  function openSupplierModal() {
    const suppliers = state.data.suppliers || [];
    const rows = suppliers.map(function (supplier) {
      return '<tr><td><span class="strong">' + esc(supplier.code) + '</span></td>' +
        '<td><span class="strong">' + esc(supplier.name) + '</span><div class="muted" style="font-size:.66rem">' + esc(supplier.email || "No email") + "</div></td>" +
        '<td>' + esc(supplier.contact || "—") + '</td>' +
        '<td>' + supplier.leadTimeDays + " days</td>" +
        '<td><span class="badge-soft ' + (supplier.active ? "badge-green" : "badge-grey") + '">' + (supplier.active ? "Active" : "Inactive") + "</span></td>" +
        '<td class="text-end">' + (supplier.openOrders ? '<span class="badge-soft badge-blue">' + supplier.openOrders + " open</span>" : "") + "</td></tr>";
    }).join("");
    openModal({
      title: "Suppliers",
      body: '<div class="alert alert-light border mb-3" style="font-size:.76rem"><i class="fa-solid fa-truck-field me-1 text-success"></i>Suppliers are used for purchase orders and their lead times are used in reorder suggestions.</div>' +
        '<div class="table-wrap mb-3"><table class="data-table"><thead><tr><th>Code</th><th>Supplier</th><th>Contact</th><th>Lead time</th><th>Status</th><th></th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-truck-field"></i><h5>No suppliers yet</h5></div></td></tr>') + "</tbody></table></div>" +
        '<form id="supplierForm" data-form="add-supplier"><div class="row g-3">' +
        '<div class="col-md-5"><label class="form-label">Supplier name</label><input class="form-control" name="name" placeholder="New supplier" required></div>' +
        '<div class="col-md-3"><label class="form-label">Contact</label><input class="form-control" name="contact" placeholder="Contact person"></div>' +
        '<div class="col-md-4"><label class="form-label">Lead time (days)</label><input class="form-control" type="number" name="leadTimeDays" min="0" max="365" value="7" required></div>' +
        '<div class="col-md-6"><label class="form-label">Email</label><input class="form-control" type="email" name="email" placeholder="orders@supplier.example"></div>' +
        '<div class="col-md-6"><label class="form-label">Phone</label><input class="form-control" name="phone" placeholder="+86 ..."></div>' +
        '</div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button><button class="btn btn-tf" type="submit" form="supplierForm"><i class="fa-solid fa-plus me-1"></i>Add supplier</button>',
      size: "modal-xl"
    });
  }

  function openAdjustmentReviewModal(no) {
    const item = (state.data.adjustments || []).find(function (adjustment) { return adjustment.no === no; });
    if (!item) return;
    const pending = item.status === "PENDING";
    const footer = '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>' +
      (pending && can("admin")
        ? '<button class="btn btn-soft text-danger" data-action="reject-adjustment" data-no="' + esc(item.no) + '">Reject</button><button class="btn btn-tf" data-action="approve-adjustment" data-no="' + esc(item.no) + '"><i class="fa-solid fa-check me-1"></i>Approve &amp; post</button>'
        : pending ? '<button class="btn btn-soft text-danger" data-action="cancel-adjustment" data-no="' + esc(item.no) + '">Cancel request</button><span class="badge-soft badge-amber">Awaiting manager approval</span>' : "");
    openModal({
      title: "Adjustment " + item.no,
      body: '<div class="stocktake-review-head"><div class="d-flex flex-wrap gap-2 align-items-center">' + adjustmentBadge(item.status) + '<span class="badge-soft badge-grey">' + esc(item.reason) + '</span></div>' +
        '<div class="stocktake-review-stats"><div><span>Product</span><strong style="font-size:.8rem">' + esc(item.name) + '</strong></div><div><span>Delta</span><strong class="' + (item.delta < 0 ? "stocktake-variance" : "") + '">' + (item.delta > 0 ? "+" : "") + item.delta + '</strong></div><div><span>Requested by</span><strong style="font-size:.8rem">' + esc(item.requestedBy) + "</strong></div></div>" +
        '<div class="mt-3 muted small">' + esc(item.notes || "No notes") + "</div></div>" +
        '<div class="mt-3"><label class="form-label">Review note</label><input class="form-control" id="adjustmentReviewNote" placeholder="Optional note for the audit trail" value="' + esc(item.reviewNote || "") + '"></div>' +
        '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-lock me-1 text-success"></i>Approval applies the adjustment to stock and writes an ADJUSTMENT movement.</div>',
      footer: footer,
      size: "modal-lg"
    });
  }

  async function approveAdjustment(no) {
    const note = document.getElementById("adjustmentReviewNote");
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      const result = await apiRequest("/inventory/adjustments/" + encodeURIComponent(no) + "/approve", {
        method: "POST",
        body: { note: note ? note.value.trim() : "" }
      });
      closeModal();
      await reloadData();
      toast("Adjustment approved", result.no + " posted " + (result.delta > 0 ? "+" : "") + result.delta + " units.");
    } catch (error) {
      toastError(error);
    }
  }

  async function rejectAdjustment(no) {
    const note = document.getElementById("adjustmentReviewNote");
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      await apiRequest("/inventory/adjustments/" + encodeURIComponent(no) + "/reject", {
        method: "POST",
        body: { note: note ? note.value.trim() : "Rejected after review" }
      });
      closeModal();
      await reloadData();
      toast("Adjustment rejected", no + " was closed without changing stock.");
    } catch (error) {
      toastError(error);
    }
  }

  async function cancelAdjustment(no) {
    try {
      await apiRequest("/inventory/adjustments/" + encodeURIComponent(no) + "/cancel", { method: "POST" });
      closeModal();
      await reloadData();
      toast("Adjustment cancelled", no + " was withdrawn.");
    } catch (error) {
      toastError(error);
    }
  }

  function openQuarantineModal(sku, location, lot) {
    const options = [];
    state.data.products.forEach(function (product) {
      (product.buckets || []).forEach(function (bucket) {
        const available = Math.max(0, bucket.onHand - bucket.allocated - bucket.damaged);
        if (available <= 0) return;
        options.push({
          value: product.sku + "|" + bucket.location + "|" + bucket.lot,
          label: product.name + " · " + bucket.location + " · " + bucket.lot + " · " + available + " available"
        });
      });
    });
    if (!options.length) {
      toast("Nothing to quarantine", "There is no available stock to quarantine.", "warning");
      return;
    }
    const selected = sku && location && lot ? sku + "|" + location + "|" + lot : options[0].value;
    openModal({
      title: "Quarantine stock",
      body: '<form id="modalForm" data-form="quarantine"><div class="row g-3">' +
        '<div class="col-12"><label class="form-label">Stock line</label><select class="form-select" name="bucket">' + options.map(function (option) {
          return '<option value="' + esc(option.value) + '"' + selectedAttr(option.value, selected) + ">" + esc(option.label) + "</option>";
        }).join("") + "</select></div>" +
        '<div class="col-md-4"><label class="form-label">Quantity</label><input class="form-control" type="number" name="qty" min="1" value="1" required></div>' +
        '<div class="col-md-8"><label class="form-label">Reason</label><select class="form-select" name="reason"><option>DAMAGED</option><option>EXPIRED</option><option>QUALITY_HOLD</option><option>RECALL</option><option>OTHER</option></select></div>' +
        '<div class="col-12"><label class="form-label">Notes</label><input class="form-control" name="notes" placeholder="Optional inspection note"></div>' +
        '</div><div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-triangle-exclamation me-1 text-warning"></i>Quarantined stock remains on hand but is removed from available stock.</div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Quarantine</button>',
      size: "modal-lg"
    });
  }

  function openDispositionModal(action, sku, location, lot) {
    const product = findProduct(sku);
    if (!product) return;
    const bucket = (product.buckets || []).find(function (item) { return item.location === location && item.lot === lot; });
    if (!bucket) return;
    const isDispose = action === "dispose";
    openModal({
      title: isDispose ? "Dispose quarantined stock" : "Release quarantined stock",
      body: '<form id="modalForm" data-form="disposition"><input type="hidden" name="action" value="' + esc(action) + '"><input type="hidden" name="sku" value="' + esc(sku) + '"><input type="hidden" name="location" value="' + esc(location) + '"><input type="hidden" name="lot" value="' + esc(lot) + '">' +
        '<div class="d-flex align-items-center gap-3 mb-3"><div class="module-icon mb-0" style="width:48px;height:48px"><i class="fa-solid ' + (isDispose ? "fa-trash-can" : "fa-arrow-rotate-left") + '"></i></div><div><div class="strong">' + esc(product.name) + '</div><div class="muted small">' + esc(location) + " · " + esc(lot) + " · " + bucket.damaged + " quarantined</div></div></div>" +
        '<div class="row g-3"><div class="col-md-4"><label class="form-label">Quantity</label><input class="form-control" type="number" name="qty" min="1" max="' + bucket.damaged + '" value="' + bucket.damaged + '" required></div>' +
        '<div class="col-md-8"><label class="form-label">Reason</label><input class="form-control" name="reason" value="' + (isDispose ? "Disposed after inspection" : "Released after inspection") + '" required></div>' +
        '<div class="col-12"><label class="form-label">Notes</label><input class="form-control" name="notes" placeholder="Optional note"></div></div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn ' + (isDispose ? "btn-tf" : "btn-tf") + '" type="submit" form="modalForm">' + (isDispose ? "Dispose" : "Release") + "</button>",
      size: "modal-lg"
    });
  }

  async function openReconciliationModal() {
    openModal({
      title: "Inventory integrity check",
      body: '<div class="empty-state py-4"><span class="spinner-border text-success mb-3"></span><h5>Checking stock buckets and counts...</h5></div>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>',
      size: "modal-xl"
    });
    try {
      const result = await apiRequest("/inventory/reconciliation");
      const modal = document.getElementById("tfModal");
      const body = modal ? modal.querySelector(".modal-body") : null;
      if (!body) return;
      const rows = result.issues.map(function (issue) {
        return '<tr><td><span class="badge-soft ' + (issue.severity === "danger" ? "badge-red" : "badge-amber") + '">' + esc(issue.type.replace(/_/g, " ")) + '</span></td><td><span class="strong">' + esc(issue.sku) + '</span></td><td>' + esc(issue.location) + " · " + esc(issue.lot) + '</td><td class="muted">' + esc(issue.detail) + "</td></tr>";
      }).join("");
      body.innerHTML = '<div class="stocktake-review-stats mb-3"><div><span>Buckets checked</span><strong>' + result.summary.buckets + '</strong></div><div><span>Warnings</span><strong>' + result.summary.warning + '</strong></div><div><span>Critical issues</span><strong class="' + (result.summary.danger ? "stocktake-variance" : "") + '">' + result.summary.danger + "</strong></div></div>" +
        (result.issues.length
          ? '<div class="table-wrap"><table class="data-table"><thead><tr><th>Type</th><th>SKU</th><th>Location / lot</th><th>Detail</th></tr></thead><tbody>' + rows + "</tbody></table></div>"
          : '<div class="empty-state py-4"><i class="fa-solid fa-circle-check"></i><h5>All checks passed</h5><p class="mb-0">No negative, over-allocated, expired or stale count issues were found.</p></div>');
    } catch (error) {
      toastError(error);
      closeModal();
    }
  }

  function openNewOrderModal() {
    const body = '<form id="modalForm" data-form="new-order"><div class="row g-3">' +
      '<div class="col-md-6"><label class="form-label">Customer</label><select class="form-select" name="customer">' + customerOptions() + "</select></div>" +
      '<div class="col-md-3"><label class="form-label">Ship date</label><input class="form-control" type="date" name="shipDate" value="' + new Date(Date.now() + 172800000).toISOString().slice(0, 10) + '"></div>' +
      '<div class="col-md-3"><label class="form-label">Priority</label><select class="form-select" name="priority"><option>LOW</option><option selected>NORMAL</option><option>HIGH</option><option>URGENT</option></select></div>' +
      '<div class="col-12"><label class="form-label">Destination</label><input class="form-control" name="destination" value="No. 8 Keji Road, Shenzhen" required></div>' +
      '<div class="col-md-8"><label class="form-label">Product</label><select class="form-select" name="sku">' + productOptions() + "</select></div>" +
      '<div class="col-md-4"><label class="form-label">Quantity</label><input class="form-control" type="number" name="qty" min="1" value="10"></div>' +
      "</div><div class=\"alert alert-light border mt-3 mb-0\" style=\"font-size:.74rem\"><i class=\"fa-solid fa-circle-info me-1 text-success\"></i>The order starts as DRAFT. Allocate stock after saving to create pick tasks.</div></form>";
    openModal({
      title: "Create outbound order",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Create order</button>',
      size: "modal-lg"
    });
  }

  function openAllocateModal(no) {
    const order = findOrder(no);
    if (!order) return;
    let shortage = false;
    const rows = order.lines.map(function (line) {
      const product = findProduct(line.sku);
      const avail = product ? available(product) : 0;
      const ok = avail >= line.ordered;
      if (!ok) shortage = true;
      return '<tr><td><span class="strong">' + esc(line.name) + '</span><div class="muted" style="font-size:.68rem">' + esc(line.sku) + "</div></td>" +
        "<td>" + line.ordered + "</td><td>" + avail + "</td>" +
        "<td>" + (ok ? '<span class="badge-soft badge-green">Available</span>' : '<span class="badge-soft badge-red">Shortage ' + (line.ordered - avail) + "</span>") + "</td></tr>";
    }).join("");
    openModal({
      title: "Allocate " + order.no,
      body: '<form id="modalForm" data-form="allocate"><input type="hidden" name="order" value="' + esc(order.no) + '">' +
        '<div class="d-flex flex-wrap gap-2 mb-3"><span class="badge-soft badge-grey">' + esc(order.customer) + '</span><span class="badge-soft badge-grey">FEFO</span><span class="badge-soft badge-blue">' + esc(order.shipDate) + "</span></div>" +
        '<div class="table-responsive"><table class="data-table"><thead><tr><th>Product</th><th>Requested</th><th>Available</th><th>Check</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        (shortage ? '<div class="alert alert-danger mt-3 mb-0" style="font-size:.76rem"><i class="fa-solid fa-triangle-exclamation me-1"></i>Not enough available stock. Reduce the order or use manager-approved partial allocation.</div>' : '<div class="alert alert-light border mt-3 mb-0" style="font-size:.76rem"><i class="fa-solid fa-circle-check me-1 text-success"></i>Stock is available. Allocation will reserve quantity and generate pick tasks.</div>') +
        "</form>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm"' + (shortage ? " disabled" : "") + ">Allocate stock</button>",
      size: "modal-lg"
    });
  }

  function openPickModal(no) {
    const order = findOrder(no);
    if (!order) return;
    const tasks = state.data.pickTasks.filter(function (task) { return task.orderNo === order.no; });
    const rows = tasks.length ? tasks.map(function (task) {
      return '<tr><td><span class="strong">' + esc(task.no) + '</span></td><td>' + esc(task.location) + "</td><td>" + esc(task.name) + '<div class="muted" style="font-size:.68rem">' + esc(task.lot) + "</div></td><td>" + task.qty + "</td><td>" + statusBadge(task.status) + "</td></tr>";
    }).join("") : '<tr><td colspan="5"><div class="empty-state"><i class="fa-solid fa-clipboard-list"></i><h5>No pick tasks yet</h5><p>Allocate stock first.</p></div></td></tr>';
    openModal({
      title: "Pick & pack " + order.no,
      body: '<form id="modalForm" data-form="pick"><input type="hidden" name="order" value="' + esc(order.no) + '">' +
        '<div class="alert alert-light border" style="font-size:.76rem"><i class="fa-solid fa-route me-1 text-success"></i>Tasks are ordered by aisle, rack and bin. Confirming all picks moves stock to dispatch staging and marks the order ready.</div>' +
        '<div class="table-responsive"><table class="data-table"><thead><tr><th>Task</th><th>Location</th><th>Product</th><th>Qty</th><th>Status</th></tr></thead><tbody>' + rows + "</tbody></table></div></form>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm"' + (tasks.length ? "" : " disabled") + ">Confirm picks &amp; pack</button>",
      size: "modal-lg"
    });
  }

  function openDispatchModal(no) {
    const order = findOrder(no);
    if (!order) return;
    const ready = order.status === "READY_TO_DISPATCH" || order.status === "PACKED";
    openModal({
      title: "Dispatch " + order.no,
      body: '<form id="modalForm" data-form="dispatch"><input type="hidden" name="order" value="' + esc(order.no) + '">' +
        '<div class="d-flex flex-wrap gap-2 mb-3"><span class="badge-soft badge-grey">' + esc(order.customer) + '</span><span class="badge-soft badge-grey">' + esc(order.destination) + "</span></div>" +
        '<div class="line-card"><div class="d-flex justify-content-between"><span class="line-title">Dispatch validation</span><span class="badge-soft ' + (ready ? "badge-green" : "badge-red") + '">' + (ready ? "Ready" : "Blocked") + "</span></div>" +
        '<div class="line-sub mt-2"><i class="fa-solid ' + (ready ? "fa-circle-check text-success" : "fa-circle-xmark text-danger") + ' me-1"></i>All lines picked and packed</div>' +
        '<div class="line-sub"><i class="fa-solid ' + (ready ? "fa-circle-check text-success" : "fa-circle-xmark text-danger") + ' me-1"></i>Packages sealed and staged</div>' +
        '<div class="line-sub"><i class="fa-solid fa-circle-check text-success me-1"></i>Carrier and tracking number provided</div></div>' +
        '<div class="row g-3 mt-2"><div class="col-md-6"><label class="form-label">Carrier</label><select class="form-select" name="carrier">' + carrierOptions(order.carrier) + "</select></div>" +
        '<div class="col-md-6"><label class="form-label">Tracking number</label><input class="form-control" name="tracking" placeholder="SF1234567890" value="' + (order.tracking || "") + '"></div></div>' +
        "</form>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm"' + (ready ? "" : " disabled") + ">Dispatch &amp; create shipment</button>",
      size: "modal-lg"
    });
  }

  function openOrderDetail(no) {
    const order = findOrder(no);
    if (!order) return;
    const lines = order.lines.map(function (line) {
      return '<tr><td><span class="strong">' + esc(line.name) + '</span><div class="muted" style="font-size:.68rem">' + esc(line.sku) + "</div></td><td>" + line.ordered + "</td><td>" + line.allocated + "</td><td>" + line.picked + "</td></tr>";
    }).join("");
    openModal({
      title: order.no,
      body: '<div class="d-flex flex-wrap gap-2 mb-3">' + statusBadge(order.status) + '<span class="badge-soft badge-grey">' + esc(order.priority) + '</span><span class="badge-soft badge-grey">Ship ' + esc(order.shipDate) + "</span></div>" +
        '<div class="mb-3"><div class="muted small">Customer</div><div class="strong">' + esc(order.customer) + '</div><div class="muted small mt-1">' + esc(order.destination) + "</div></div>" +
        '<div class="table-responsive"><table class="data-table"><thead><tr><th>Product</th><th>Ordered</th><th>Allocated</th><th>Picked</th></tr></thead><tbody>' + lines + "</tbody></table></div>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>',
      size: "modal-lg"
    });
  }

  function openReceiptDetail(no) {
    const receipt = findReceipt(no);
    if (!receipt) return;
    const lines = receipt.lines.map(function (line) {
      return '<tr><td><span class="strong">' + esc(line.name) + '</span><div class="muted" style="font-size:.68rem">' + esc(line.sku) + "</div></td><td>" + line.expected + "</td><td>" + line.received + "</td><td>" + line.damaged + "</td><td>" + esc(line.qc) + "</td></tr>";
    }).join("");
    openModal({
      title: receipt.no,
      body: '<div class="d-flex flex-wrap gap-2 mb-3">' + statusBadge(receipt.status) + '<span class="badge-soft badge-grey">Dock ' + esc(receipt.dock) + '</span><span class="badge-soft badge-grey">' + esc(receipt.expected) + "</span></div>" +
        '<div class="mb-3"><div class="muted small">Customer</div><div class="strong">' + esc(receipt.customer) + "</div></div>" +
        '<div class="table-responsive"><table class="data-table"><thead><tr><th>Product</th><th>Expected</th><th>Received</th><th>Damaged</th><th>QC</th></tr></thead><tbody>' + lines + "</tbody></table></div>",
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Close</button>',
      size: "modal-lg"
    });
  }

  function openTrackingEventModal(no) {
    const shipment = findShipment(no);
    if (!shipment) return;
    openModal({
      title: "Add tracking event",
      body: '<form id="modalForm" data-form="tracking-event"><input type="hidden" name="shipment" value="' + esc(shipment.no) + '">' +
        '<div class="row g-3"><div class="col-md-6"><label class="form-label">Status</label><select class="form-select" name="status"><option>PICKED_UP</option><option>IN_TRANSIT</option><option>OUT_FOR_DELIVERY</option><option>DELIVERED</option><option>EXCEPTION</option></select></div>' +
        '<div class="col-md-6"><label class="form-label">Location</label><input class="form-control" name="location" value="Shanghai Transit Hub"></div>' +
        '<div class="col-12"><label class="form-label">Description</label><input class="form-control" name="description" placeholder="Courier scan / handover note" required></div></div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Add event</button>',
      size: "modal-lg"
    });
  }

  function openManageUserModal(id) {
    const user = state.data.users.find(function (item) { return item.id === id; });
    if (!user) return;
    const self = state.user && state.user.id === user.id;
    const roleNames = ["Administrator", "Warehouse Manager", "Inbound Clerk", "Inventory Officer", "Outbound Clerk", "Auditor"];
    const body = '<form id="modalForm" data-form="manage-user"><input type="hidden" name="id" value="' + user.id + '">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><span class="table-avatar">' + esc(user.initials) + '</span><div><div class="strong">' + esc(user.name) + '</div><div class="muted small">' + esc(user.email) + "</div></div></div>" +
      '<div class="row g-3"><div class="col-md-6"><label class="form-label">Role</label><select class="form-select" name="role"' + (self ? " disabled" : "") + '>' + roleNames.map(function (role) { return '<option' + selectedAttr(role, user.role) + ">" + role + "</option>"; }).join("") + "</select></div>" +
      '<div class="col-md-6"><label class="form-label">Status</label><select class="form-select" name="active"' + (self ? " disabled" : "") + '><option value="true"' + (user.active ? " selected" : "") + '>Active</option><option value="false"' + (!user.active ? " selected" : "") + ">Disabled</option></select></div>" +
      '<div class="col-md-6"><label class="form-label">New temporary password</label><input class="form-control" type="password" name="password" minlength="8" placeholder="Leave blank to keep current"></div>' +
      '<div class="col-md-6"><label class="form-label">Confirm temporary password</label><input class="form-control" type="password" name="confirmPassword" minlength="8" placeholder="Repeat if changing"></div></div>' +
      (self ? '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-circle-info me-1 text-success"></i>Use the profile menu to change your own password. Another administrator must change your role or status.</div>' : "") +
      '<div class="alert alert-light border mt-3 mb-0" style="font-size:.74rem"><i class="fa-solid fa-shield-halved me-1 text-success"></i>Changing the role or disabling the account revokes the user\'s active sessions.</div></form>';
    openModal({
      title: "Manage " + user.name,
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Save changes</button>',
      size: "modal-lg"
    });
  }

  function openChangePasswordModal() {
    const body = '<form id="modalForm" data-form="change-password"><div class="row g-3">' +
      '<div class="col-12"><div class="alert alert-light border mb-0" style="font-size:.76rem"><i class="fa-solid fa-key me-1 text-success"></i>Use at least 8 characters. Changing your password signs out every active session, including this one.</div></div>' +
      '<div class="col-12"><label class="form-label">Current password</label><input class="form-control" type="password" name="currentPassword" required autocomplete="current-password"></div>' +
      '<div class="col-md-6"><label class="form-label">New password</label><input class="form-control" type="password" name="newPassword" minlength="8" required autocomplete="new-password"></div>' +
      '<div class="col-md-6"><label class="form-label">Confirm new password</label><input class="form-control" type="password" name="confirmPassword" minlength="8" required autocomplete="new-password"></div>' +
      "</div></form>";
    openModal({
      title: "Change password",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Update password</button>',
      size: "modal-lg"
    });
  }

  function openAddUserModal() {
    const body = '<form id="modalForm" data-form="add-user"><div class="row g-3">' +
      '<div class="col-md-6"><label class="form-label">Full name</label><input class="form-control" name="name" placeholder="New team member" required></div>' +
      '<div class="col-md-6"><label class="form-label">Work email</label><input class="form-control" type="email" name="email" placeholder="name@transitflow.local" required></div>' +
      '<div class="col-md-6"><label class="form-label">Temporary password</label><input class="form-control" type="password" name="password" minlength="8" placeholder="At least 8 characters" required></div>' +
      '<div class="col-md-6"><label class="form-label">Role</label><select class="form-select" name="role"><option>Inbound Clerk</option><option>Inventory Officer</option><option>Outbound Clerk</option><option>Auditor</option></select></div>' +
      '<div class="col-md-6"><label class="form-label">Job title</label><input class="form-control" name="title" placeholder="Receiving dock"></div>' +
      "</div></form>";
    openModal({
      title: "Add user",
      body: body,
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Create user</button>',
      size: "modal-lg"
    });
  }

  function openHelpModal() {
    openModal({
      title: "Help & shortcuts",
      body: '<div class="row g-3"><div class="col-md-6"><div class="stat-tile"><div class="label">Global search</div><div class="value" style="font-size:.95rem"><kbd>/</kbd> or the navbar search</div></div></div>' +
        '<div class="col-md-6"><div class="stat-tile"><div class="label">Close a dialog</div><div class="value" style="font-size:.95rem"><kbd>Esc</kbd></div></div></div>' +
        '<div class="col-12"><div class="alert alert-light border mb-0" style="font-size:.78rem"><strong>Live workspace.</strong> This session is connected to the Waypoint MySQL ledger. Changes are saved server-side and reflected for every signed-in user.</div></div>' +
        '<div class="col-12"><div style="font-size:.78rem" class="text-muted">Roles control which modules appear in the sidebar. Sign in with a different account to see the clerk or auditor view.</div></div></div>',
      footer: '<button class="btn btn-tf" data-bs-dismiss="modal">Got it</button>'
    });
  }

  /* ------------------------------------------------------------------------
     Actions
     ------------------------------------------------------------------------ */
  function handleAction(action, el) {
    const requiredPermission = ACTION_PERMISSIONS[action];
    if (requiredPermission && !can(requiredPermission)) {
      toast("Not permitted", "Your role does not include this permission. Ask a warehouse manager or administrator.", "danger");
      return;
    }
    switch (action) {
      case "floor-scan": openFloorScanModal(); break;
      case "floor-stock-card": closeModal(); setTimeout(function () { openStockCard(el.dataset.sku); }, 220); break;
      case "floor-transfer": closeModal(); setTimeout(function () { openTransferModal(el.dataset.sku); }, 220); break;
      case "floor-count": closeModal(); setTimeout(function () { openProductCountModal(el.dataset.sku); }, 220); break;
      case "floor-reorder": closeModal(); setTimeout(function () { openReorderModal(el.dataset.sku); }, 220); break;
      case "floor-confirm-task": confirmFloorPick(el.dataset.task, el.dataset.code); break;
      case "create-wave": openCreateWaveModal(); break;
      case "open-wave": openWaveModal(el.dataset.no); break;
      case "start-wave": startWave(el.dataset.no); break;
      case "pack-wave": openPackWaveModal(el.dataset.no); break;
      case "cancel-wave": cancelWave(el.dataset.no); break;
      case "wave-confirm-task": confirmWaveTask(el.dataset.wave, el.dataset.task, el.dataset.code); break;
      case "floor-open-order":
        closeModal();
        setTimeout(function () {
          if (el.dataset.mode === "allocate") openAllocateModal(el.dataset.no);
          else if (el.dataset.mode === "pick") openPickModal(el.dataset.no);
          else if (el.dataset.mode === "dispatch") openDispatchModal(el.dataset.no);
          else openOrderDetail(el.dataset.no);
        }, 220);
        break;
      case "floor-open-receipt":
        closeModal();
        setTimeout(function () {
          if (el.dataset.mode === "receive") openReceiveModal(el.dataset.no);
          else if (el.dataset.mode === "putaway") openPutawayModal(el.dataset.no);
          else openReceiptDetail(el.dataset.no);
        }, 220);
        break;
      case "new-receipt": openNewReceiptModal(); break;
      case "receive": openReceiveModal(el.dataset.receipt); break;
      case "putaway": openPutawayModal(el.dataset.receipt); break;
      case "view-receipt": openReceiptDetail(el.dataset.receipt); break;
      case "add-product": openProductModal(); break;
      case "view-product": openProductDetail(el.dataset.sku); break;
      case "transfer-stock": openTransferModal(el.dataset.sku); break;
      case "cycle-count": openProductCountModal(el.dataset.sku); break;
      case "adjust-stock": openAdjustModal(el.dataset.sku); break;
      case "plan-stocktake": openPlanStocktakeModal(); break;
      case "count-stocktake": openStocktakeCountModal(el.dataset.no); break;
      case "review-stocktake": openStocktakeReviewModal(el.dataset.no); break;
      case "approve-stocktake": approveStocktake(el.dataset.no); break;
      case "reject-stocktake": rejectStocktake(el.dataset.no); break;
      case "cancel-stocktake": cancelStocktake(el.dataset.no); break;
      case "stocktake-system-all":
        $$("[data-count-line]").forEach(function (input) {
          input.value = input.dataset.system;
        });
        updateStocktakeSummary();
        break;
      case "stock-card": openStockCard(el.dataset.sku); break;
      case "reorder": openReorderModal(el.dataset.sku); break;
      case "update-replenishment": updateReplenishment(Number(el.dataset.id), el.dataset.status); break;
      case "purchase-order": openPurchaseOrderModal(Number(el.dataset.id)); break;
      case "receive-po": openReceivePurchaseModal(Number(el.dataset.id)); break;
      case "manage-suppliers": openSupplierModal(); break;
      case "review-adjustment": openAdjustmentReviewModal(el.dataset.no); break;
      case "approve-adjustment": approveAdjustment(el.dataset.no); break;
      case "reject-adjustment": rejectAdjustment(el.dataset.no); break;
      case "cancel-adjustment": cancelAdjustment(el.dataset.no); break;
      case "quarantine-stock": openQuarantineModal(el.dataset.sku, el.dataset.location, el.dataset.lot); break;
      case "release-quarantine": openDispositionModal("release", el.dataset.sku, el.dataset.location, el.dataset.lot); break;
      case "dispose-quarantine": openDispositionModal("dispose", el.dataset.sku, el.dataset.location, el.dataset.lot); break;
      case "reconciliation": openReconciliationModal(); break;
      case "expiry-workbench": openExpiryWorkbench(); break;
      case "location-map": openLocationMap(); break;
      case "export-stock": exportStock(); break;
      case "print-labels": openLabelModal(); break;
      case "print-labels-print": printLabels(); break;
      case "export-stock-card": exportStockCard(); break;
      case "scan-code": startScanner(el.dataset.scanTarget, el.dataset.scanMode); break;
      case "new-order": openNewOrderModal(); break;
      case "allocate": openAllocateModal(el.dataset.order); break;
      case "pick": openPickModal(el.dataset.order); break;
      case "dispatch": openDispatchModal(el.dataset.order); break;
      case "view-order": openOrderDetail(el.dataset.order); break;
      case "add-tracking-event": openTrackingEventModal(el.dataset.shipment); break;
      case "upload-pod": openPodModal(el.dataset.shipment); break;
      case "share-gps": startGpsSharing(el.dataset.shipment); break;
      case "stop-gps": stopGpsSharing(); break;
      case "tracking-mode": setTrackingMode(el.dataset.shipment, el.dataset.mode); break;
      case "refresh-live": refreshLive(); break;
      case "resolve-exception": resolveException(Number(el.dataset.id)); break;
      case "add-user": openAddUserModal(); break;
      case "approve-user": approveUser(Number(el.dataset.id)); break;
      case "manage-user": openManageUserModal(Number(el.dataset.id)); break;
      case "change-password": openChangePasswordModal(); break;
      case "export-audit": downloadAudit(); break;
      case "export-products": downloadProducts(); break;
      case "read-notification": readNotification(Number(el.dataset.id)); break;
      default: break;
    }
  }

  async function approveUser(id) {
    const user = state.data.users.find(function (item) { return item.id === id; });
    if (!user) return;
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      const result = await apiRequest("/users/" + id + "/approve", { method: "POST" });
      await reloadData();
      toast("Account approved", user.name + " can now sign in as " + user.role + "." + (result.emailSent ? " An approval email was sent." : ""));
    } catch (error) {
      toastError(error);
    }
  }

  async function resolveException(id) {
    const exception = state.data.exceptions.find(function (item) { return item.id === id; });
    if (!exception) return;
    try {
      state.suppressEventToastUntil = Date.now() + 5000;
      await apiRequest("/exceptions/" + id + "/resolve", { method: "POST" });
      await reloadData();
      toast("Exception resolved", exception.shipment + " was closed and the shipment returned to the carrier network.");
    } catch (error) {
      toastError(error);
    }
  }

  async function readNotification(id) {
    const notification = state.data.notifications.find(function (item) { return item.id === id; });
    if (!notification) return;
    try {
      await apiRequest("/notifications/" + id + "/read", { method: "POST" });
      notification.unread = false;
      renderNotifications();
      toast("Notification", notification.title);
    } catch (error) {
      toastError(error);
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/notifications/read-all", { method: "POST" });
      state.data.notifications.forEach(function (notification) { notification.unread = false; });
      renderNotifications();
      toast("Notifications", "All notifications marked as read.");
    } catch (error) {
      toastError(error);
    }
  }

  function openPodModal(no) {
    const shipment = findShipment(no);
    if (!shipment) return;
    openModal({
      title: "Proof of delivery · " + shipment.no,
      body: '<form id="modalForm" data-form="pod"><input type="hidden" name="shipment" value="' + esc(shipment.no) + '">' +
        '<div class="alert alert-light border" style="font-size:.76rem"><i class="fa-solid fa-camera me-1 text-success"></i>Upload a photo of the signed delivery note. PNG, JPG or WebP up to 3 MB.</div>' +
        '<input class="form-control" type="file" name="file" accept="image/png,image/jpeg,image/webp" required>' +
        '<div class="mt-3"><label class="form-label">Note (optional)</label><input class="form-control" name="note" placeholder="Received by …"></div></form>',
      footer: '<button class="btn btn-soft" data-bs-dismiss="modal">Cancel</button><button class="btn btn-tf" type="submit" form="modalForm">Upload POD</button>'
    });
  }

  function readFileDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error("The selected file could not be read.")); };
      reader.readAsDataURL(file);
    });
  }

  async function refreshLive() {
    try {
      await reloadData();
      toast("Live map refreshed", "Positions synced from the MySQL ledger.");
    } catch (error) {
      toastError(error);
    }
  }

  async function setTrackingMode(no, mode) {
    try {
      await apiRequest("/shipments/" + encodeURIComponent(no) + "/gps/mode", { method: "POST", body: { mode: mode } });
      await reloadData();
      toast("Tracking mode updated", no + " now uses " + (mode === "SIMULATION" ? "simulated carrier telemetry." : mode.toLowerCase() + " mode."));
    } catch (error) {
      toastError(error);
    }
  }

  async function startGpsSharing(no) {
    if (!navigator.geolocation) {
      toast("GPS unavailable", "This browser does not expose a geolocation API.", "danger");
      return;
    }
    if (state.deviceWatchId !== null) {
      navigator.geolocation.clearWatch(state.deviceWatchId);
      state.deviceWatchId = null;
    }
    try {
      await apiRequest("/shipments/" + encodeURIComponent(no) + "/gps/mode", { method: "POST", body: { mode: "DEVICE" } });
    } catch (error) {
      toastError(error);
      return;
    }
    let lastSent = 0;
    state.sharingShipment = no;
    state.deviceWatchId = navigator.geolocation.watchPosition(function (position) {
      const now = Date.now();
      if (now - lastSent < 7000) return;
      lastSent = now;
      apiRequest("/shipments/" + encodeURIComponent(no) + "/gps/ping", {
        method: "POST",
        body: {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          speed: (position.coords.speed || 0) * 3.6,
          heading: position.coords.heading || 0,
          note: "Live device GPS position"
        }
      }).then(function (result) {
        if (result && result.shipment) applyShipmentUpdates([result.shipment]);
      }).catch(function (error) {
        if (error.status === 409) stopGpsSharing(true);
      });
    }, function (error) {
      toast("GPS permission", error.message || "Location sharing was blocked. Allow location access and try again.", "danger");
      stopGpsSharing();
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 25000 });

    await reloadData();
    toast("GPS sharing started", "This device is now the live position source for " + no + ".");
  }

  async function stopGpsSharing(silent) {
    const no = state.sharingShipment;
    if (state.deviceWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(state.deviceWatchId);
    }
    state.deviceWatchId = null;
    state.sharingShipment = null;
    if (no) {
      try {
        await apiRequest("/shipments/" + encodeURIComponent(no) + "/gps/mode", { method: "POST", body: { mode: "SIMULATION" } });
        await reloadData();
        if (!silent) toast("GPS sharing stopped", no + " resumed simulated carrier tracking.");
      } catch (error) {
        if (!silent) toastError(error);
      }
    }
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map(function (row) {
      return row.map(function (cell) {
        return '"' + String(cell == null ? "" : cell).replace(/"/g, '""') + '"';
      }).join(",");
    }).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function downloadAudit() {
    const rows = [["Time", "Actor", "Action", "Entity", "Detail"]].concat(state.data.audit.map(function (item) {
      return [item.time, item.user, item.action, item.entity, item.detail];
    }));
    downloadCsv("waypoint-audit.csv", rows);
    toast("Audit export", "The audit log was exported as CSV.");
  }

  function downloadProducts() {
    const rows = [["SKU", "Product", "Category", "Location", "Lot", "On hand", "Allocated", "Available", "Reorder", "Status"]].concat(state.data.products.map(function (product) {
      return [product.sku, product.name, product.category, product.location, product.lot, product.onHand, product.allocated, available(product), product.reorder, productStatus(product)];
    }));
    downloadCsv("waypoint-products.csv", rows);
    toast("Product export", "The product catalogue was exported as CSV.");
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  async function downloadReport(id) {
    const run = state.data.reportRuns.find(function (item) { return item.id === id; });
    if (!run) return;
    if (run.status !== "COMPLETED") {
      toast("Report still running", "The report is being generated. Try again in a moment.", "warning");
      return;
    }
    try {
      const blob = await apiRequest("/reports/" + id + "/download", { blob: true });
      downloadBlob(blob, "waypoint-" + run.type.toLowerCase() + "-" + id + ".csv");
      toast("Report downloaded", run.type.replace(/_/g, " ") + " · " + run.period);
    } catch (error) {
      toastError(error);
    }
  }

  async function runReport(type) {
    try {
      const result = await apiRequest("/reports", { method: "POST", body: { type: type } });
      await reloadData();
      toast("Report ready", type.replace(/_/g, " ") + " · " + result.period + " is ready to download.");
    } catch (error) {
      toastError(error);
    }
  }

  /* ------------------------------------------------------------------------
     Form submissions
     ------------------------------------------------------------------------ */
  async function runForm(form, task, successTitle) {
    if (form.dataset.busy === "1") return;
    form.dataset.busy = "1";
    setFormBusy(form, true);
    try {
      const message = await task();
      state.suppressEventToastUntil = Date.now() + 5000;
      closeModal();
      await reloadData();
      if (message) toast(successTitle || "Saved", message);
    } catch (error) {
      toastError(error);
    } finally {
      form.dataset.busy = "";
      setFormBusy(form, false);
    }
  }

  function handleSubmit(event) {
    const waveLookup = event.target.closest("[data-wave-lookup]");
    if (waveLookup) {
      event.preventDefault();
      const wave = waveLookup.querySelector("input[name='wave']");
      const code = waveLookup.querySelector("input[name='code']");
      if (wave && code && code.value.trim()) processWaveScan(wave.value, code.value.trim());
      else toast("Scan a pick code", "Enter a task, SKU or location to find the next pick.", "warning");
      return;
    }
    const floorLookup = event.target.closest("[data-floor-lookup]");
    if (floorLookup) {
      event.preventDefault();
      const input = floorLookup.querySelector("input[name='code']");
      const code = input ? input.value.trim() : "";
      if (!code) {
        toast("Scan or type a code", "Enter a product, location, receipt, order or task code.", "warning");
        return;
      }
      const modal = document.getElementById("tfModal");
      if (modal && modal.classList.contains("show") && document.getElementById("floorScanResult")) processFloorCode(code);
      else openFloorScanModal(code);
      return;
    }
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();
    const type = form.getAttribute("data-form");
    const values = Object.fromEntries(new FormData(form).entries());

    if (type === "new-receipt") {
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Quantity must be greater than zero.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/receipts", {
          method: "POST",
          body: {
            customer: values.customer,
            expected: values.expected,
            dock: values.dock,
            sku: values.sku,
            qty: qty,
            lot: values.lot,
            location: values.location
          }
        });
        return result.no + " is waiting at " + values.dock + " for receiving.";
      }, "Receipt created");
      return;
    }

    if (type === "receive") {
      const receipt = findReceipt(values.receipt);
      if (!receipt) return;
      const lines = receipt.lines.map(function (line, index) {
        return {
          line: index + 1,
          received: num(values["received_" + index]),
          damaged: num(values["damaged_" + index]),
          qc: values["qc_" + index] || "PENDING"
        };
      });
      const invalid = lines.some(function (line, index) {
        return line.received + line.damaged > receipt.lines[index].expected || line.received < 0 || line.damaged < 0;
      });
      if (invalid) {
        toast("Check quantities", "Received + damaged cannot exceed the expected quantity.", "danger");
        return;
      }
      runForm(form, async function () {
        await apiRequest("/receipts/" + encodeURIComponent(receipt.no) + "/receive", { method: "POST", body: { lines: lines } });
        return receipt.no + " is ready for put-away.";
      }, "Receiving saved");
      return;
    }

    if (type === "putaway") {
      const receipt = findReceipt(values.receipt);
      if (!receipt) return;
      runForm(form, async function () {
        const result = await apiRequest("/receipts/" + encodeURIComponent(receipt.no) + "/putaway", { method: "POST" });
        return receipt.no + " is now in stock · " + result.moved + " units available.";
      }, "Put-away complete");
      return;
    }

    if (type === "add-product") {
      const sku = String(values.sku || "").trim().toUpperCase();
      if (!sku || !values.name) {
        toast("Missing fields", "SKU and product name are required.", "danger");
        return;
      }
      if (findProduct(sku)) {
        toast("Duplicate SKU", "A product with that SKU already exists.", "danger");
        return;
      }
      runForm(form, async function () {
        await apiRequest("/goods/products", {
          method: "POST",
          body: {
            sku: sku,
            name: values.name,
            category: values.category,
            barcode: values.barcode,
            onHand: num(values.onHand),
            reorder: num(values.reorder),
            unitCost: num(values.unitCost),
            location: values.location,
            expiry: values.expiry || null
          }
        });
        return values.name + " is now in the catalogue.";
      }, "Product added");
      return;
    }

    if (type === "transfer") {
      const qty = num(values.qty);
      const product = findProduct(values.sku);
      if (!product) return;
      if (qty <= 0 || qty > available(product)) {
        toast("Insufficient stock", "You can transfer up to " + available(product) + " units.", "danger");
        return;
      }
      if (values.destination === product.location) {
        toast("Choose another location", "Source and destination must be different.", "danger");
        return;
      }
      runForm(form, async function () {
        await apiRequest("/inventory/transfer", {
          method: "POST",
          body: { sku: values.sku, destination: values.destination, qty: qty, note: values.note }
        });
        return qty + " × " + product.name + " moved to " + values.destination + ".";
      }, "Transfer recorded");
      return;
    }

    if (type === "create-wave") {
      const orderNos = $$("[data-wave-order]:checked", form).map(function (input) { return input.value; });
      if (!orderNos.length) {
        toast("Choose orders", "Select at least one allocated order for the wave.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/outbound/waves", {
          method: "POST",
          body: { orderNos: orderNos, carrier: values.carrier, notes: values.notes }
        });
        return result.no + " grouped " + orderNos.length + " orders for " + values.carrier + ".";
      }, "Wave created");
      return;
    }

    if (type === "pack-wave") {
      const qty = num(values.packageCount);
      if (qty <= 0) {
        toast("Check packages", "The package count must be at least one.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/outbound/waves/" + encodeURIComponent(values.no) + "/pack", {
          method: "POST",
          body: { packageCount: qty, note: values.note }
        });
        return result.no + " packed into " + qty + " package" + (qty === 1 ? "" : "s") + " and ready for dispatch.";
      }, "Wave packed");
      return;
    }

    if (type === "plan-stocktake") {
      const body = {
        scope: values.scope,
        zone: values.scope === "ZONE" ? values.zone : null,
        category: values.scope === "CATEGORY" ? values.category : null,
        sku: values.scope === "PRODUCT" ? values.sku : null,
        assignedTo: values.assignedTo || null,
        dueDate: values.dueDate || null,
        notes: values.notes || ""
      };
      setFormBusy(form, true);
      apiRequest("/inventory/stocktakes", { method: "POST", body: body })
        .then(async function (result) {
          closeModal();
          await reloadData();
          toast("Stocktake planned", result.no + " covers " + result.lineCount + " stock lines.");
          setTimeout(function () { openStocktakeCountModal(result.no); }, 320);
        })
        .catch(function (error) {
          setFormBusy(form, false);
          toastError(error);
        });
      return;
    }

    if (type === "product-stocktake") {
      const counts = {};
      let missing = false;
      $$("[data-count-line]", form).forEach(function (input) {
        if (input.value === "") missing = true;
        else counts[input.dataset.lineId] = num(input.value);
      });
      if (missing) {
        toast("Count every line", "Enter a counted quantity for each location and lot.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/inventory/stocktakes", {
          method: "POST",
          body: { scope: "PRODUCT", sku: values.sku, counts: counts, notes: "Product count from inventory" }
        });
        return result.no + " submitted with " + result.lineCount + " lines and is now awaiting approval.";
      }, "Stocktake submitted");
      return;
    }

    if (type === "stocktake-count") {
      const lines = [];
      let missing = false;
      $$("[data-count-line]", form).forEach(function (input) {
        if (input.value === "") missing = true;
        lines.push({ id: Number(input.dataset.lineId), counted: input.value });
      });
      if (missing) {
        toast("Count every line", "Use the system quantity button for lines that match exactly.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/inventory/stocktakes/" + encodeURIComponent(values.no) + "/count", {
          method: "PUT",
          body: { lines: lines }
        });
        return result.no + " submitted with " + result.lineCount + " lines and is now awaiting approval.";
      }, "Count submitted");
      return;
    }

    if (type === "adjust") {
      const delta = num(values.delta);
      if (!delta) {
        toast("Invalid adjustment", "Quantity delta cannot be zero.", "danger");
        return;
      }
      const product = findProduct(values.sku);
      runForm(form, async function () {
        const result = await apiRequest("/inventory/adjust", {
          method: "POST",
          body: { sku: values.sku, delta: delta, reason: values.reason, notes: values.notes }
        });
        return result.no + " for " + (product ? product.name : values.sku) + " (" + (delta > 0 ? "+" : "") + delta + ") is waiting for manager approval.";
      }, "Adjustment submitted");
      return;
    }

    if (type === "add-supplier") {
      runForm(form, async function () {
        const result = await apiRequest("/suppliers", {
          method: "POST",
          body: {
            name: values.name,
            contact: values.contact,
            email: values.email,
            phone: values.phone,
            leadTimeDays: num(values.leadTimeDays)
          }
        });
        return result.code + " · " + result.name + " added.";
      }, "Supplier added");
      return;
    }

    if (type === "quarantine") {
      const parts = String(values.bucket || "").split("|");
      if (parts.length !== 3) {
        toast("Choose stock", "Select the stock line to quarantine.", "danger");
        return;
      }
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Quarantine quantity must be greater than zero.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/inventory/quarantine", {
          method: "POST",
          body: { sku: parts[0], location: parts[1], lot: parts[2], qty: qty, reason: values.reason, notes: values.notes }
        });
        return qty + " x " + result.sku + " quarantined at " + result.location + ".";
      }, "Stock quarantined");
      return;
    }

    if (type === "disposition") {
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Quantity must be greater than zero.", "danger");
        return;
      }
      const endpoint = values.action === "dispose" ? "/inventory/quarantine/dispose" : "/inventory/quarantine/release";
      runForm(form, async function () {
        const result = await apiRequest(endpoint, {
          method: "POST",
          body: { sku: values.sku, location: values.location, lot: values.lot, qty: qty, reason: values.reason, notes: values.notes }
        });
        return qty + " x " + result.sku + " " + (values.action === "dispose" ? "disposed" : "released") + ".";
      }, values.action === "dispose" ? "Stock disposed" : "Stock released");
      return;
    }

    if (type === "reorder") {
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Requested quantity must be greater than zero.", "danger");
        return;
      }
      const product = findProduct(values.sku);
      runForm(form, async function () {
        const result = await apiRequest("/inventory/replenishment", {
          method: "POST",
          body: { sku: values.sku, qty: qty, notes: values.notes }
        });
        return "Request #" + result.id + " opened for " + qty + " × " + (product ? product.name : values.sku) + ".";
      }, "Replenishment requested");
      return;
    }

    if (type === "purchase-order") {
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Order quantity must be greater than zero.", "danger");
        return;
      }
      const supplier = (state.data.suppliers || []).find(function (item) { return String(item.id) === String(values.supplierId); });
      runForm(form, async function () {
        const result = await apiRequest("/inventory/replenishment/" + values.id + "/order", {
          method: "POST",
          body: {
            supplierId: values.supplierId ? Number(values.supplierId) : undefined,
            supplier: supplier ? supplier.name : undefined,
            expectedDate: values.expectedDate,
            qty: qty,
            notes: values.notes
          }
        });
        return result.poNo + " created with " + result.supplier + " for " + result.qty + " units.";
      }, "Purchase order created");
      return;
    }

    if (type === "receive-po") {
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Received quantity must be greater than zero.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/inventory/replenishment/" + values.id + "/receive", {
          method: "POST",
          body: { qty: qty, location: values.location, lot: values.lot }
        });
        return qty + " x " + result.sku + " received into " + result.location + ". " +
          result.receivedQty + "/" + result.orderedQty + " units received" +
          (result.remaining ? "; " + result.remaining + " still outstanding." : "; purchase order complete.");
      }, "Stock received");
      return;
    }

    if (type === "new-order") {
      const qty = num(values.qty);
      if (qty <= 0) {
        toast("Check quantity", "Order quantity must be greater than zero.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/orders", {
          method: "POST",
          body: {
            customer: values.customer,
            destination: values.destination,
            shipDate: values.shipDate,
            priority: values.priority,
            sku: values.sku,
            qty: qty
          }
        });
        return result.no + " saved as DRAFT. Allocate stock to generate pick tasks.";
      }, "Order created");
      return;
    }

    if (type === "allocate") {
      const order = findOrder(values.order);
      if (!order) return;
      runForm(form, async function () {
        const result = await apiRequest("/orders/" + encodeURIComponent(order.no) + "/allocate", { method: "POST" });
        return order.no + " reserved · " + result.allocated + " units allocated and pick tasks created.";
      }, "Stock allocated");
      return;
    }

    if (type === "pick") {
      const order = findOrder(values.order);
      if (!order) return;
      runForm(form, async function () {
        await apiRequest("/orders/" + encodeURIComponent(order.no) + "/pick", { method: "POST" });
        return order.no + " is packed and ready to dispatch.";
      }, "Picks confirmed");
      return;
    }

    if (type === "dispatch") {
      const order = findOrder(values.order);
      if (!order) return;
      runForm(form, async function () {
        const result = await apiRequest("/orders/" + encodeURIComponent(order.no) + "/dispatch", {
          method: "POST",
          body: { carrier: values.carrier, tracking: values.tracking }
        });
        state.selectedShipment = result.shipmentNo;
        return order.no + " dispatched with " + values.carrier + ". Tracking: " + result.tracking + ".";
      }, "Shipment created");
      return;
    }

    if (type === "tracking-event") {
      const shipment = findShipment(values.shipment);
      if (!shipment) return;
      runForm(form, async function () {
        await apiRequest("/shipments/" + encodeURIComponent(shipment.no) + "/events", {
          method: "POST",
          body: { status: values.status, location: values.location, description: values.description }
        });
        return shipment.no + " now shows " + values.status.replace(/_/g, " ").toLowerCase() + ".";
      }, "Tracking updated");
      return;
    }

    if (type === "pod") {
      const shipment = findShipment(values.shipment);
      if (!shipment) return;
      const input = form.querySelector('input[type="file"]');
      const file = input && input.files && input.files[0];
      if (!file) {
        toast("Choose a file", "Select a delivery photo to upload.", "danger");
        return;
      }
      if (["image/png", "image/jpeg", "image/webp"].indexOf(file.type) === -1) {
        toast("Unsupported file", "Upload a PNG, JPG or WebP image.", "danger");
        return;
      }
      if (file.size > 3 * 1024 * 1024) {
        toast("File too large", "The proof image must be smaller than 3 MB.", "danger");
        return;
      }
      runForm(form, async function () {
        const dataUrl = await readFileDataUrl(file);
        await apiRequest("/shipments/" + encodeURIComponent(shipment.no) + "/pod", { method: "POST", body: { dataUrl: dataUrl } });
        return "Proof of delivery stored for " + shipment.no + ".";
      }, "POD uploaded");
      return;
    }

    if (type === "manage-user") {
      const user = state.data.users.find(function (item) { return item.id === Number(values.id); });
      if (!user) return;
      const password = values.password || "";
      const confirm = values.confirmPassword || "";
      if (password && password.length < 8) {
        toast("Password too short", "Use at least 8 characters.", "danger");
        return;
      }
      if (password !== confirm) {
        toast("Passwords do not match", "Confirm the temporary password again.", "danger");
        return;
      }
      runForm(form, async function () {
        const self = state.user && state.user.id === user.id;
        const result = await apiRequest("/users/" + user.id, {
          method: "PATCH",
          body: {
            role: self ? undefined : values.role,
            active: self ? undefined : values.active === "true",
            password: password || undefined
          }
        });
        return result.name + " is now " + result.role + " (" + (result.active ? "active" : "disabled") + ").";
      }, "User updated");
      return;
    }

    if (type === "change-password") {
      const newPassword = values.newPassword || "";
      if (newPassword.length < 8) {
        toast("Password too short", "Use at least 8 characters.", "danger");
        return;
      }
      if (newPassword !== values.confirmPassword) {
        toast("Passwords do not match", "Confirm the new password again.", "danger");
        return;
      }
      setFormBusy(form, true);
      apiRequest("/auth/change-password", {
        method: "POST",
        body: { currentPassword: values.currentPassword, newPassword: newPassword }
      }).then(function () {
        closeModal();
        window.TF_API.clearSession();
        window.location.href = "login.html?password=changed";
      }).catch(function (error) {
        setFormBusy(form, false);
        toastError(error);
      });
      return;
    }

    if (type === "add-user") {
      const email = String(values.email || "").trim().toLowerCase();
      if (state.data.users.some(function (user) { return user.email.toLowerCase() === email; })) {
        toast("Duplicate email", "A user with that email already exists.", "danger");
        return;
      }
      runForm(form, async function () {
        const result = await apiRequest("/users", {
          method: "POST",
          body: {
            name: values.name,
            email: email,
            role: values.role,
            title: values.title,
            password: values.password
          }
        });
        return values.name + " was added as " + values.role + " (" + result.code + ").";
      }, "User created");
    }
  }

  /* ------------------------------------------------------------------------
     Events / init
     ------------------------------------------------------------------------ */
  function closeSidebar() {
    document.body.classList.remove("sidebar-open");
  }

  function openSidebar() {
    document.body.classList.add("sidebar-open");
  }

  function attachEvents() {
    document.addEventListener("click", function (event) {
      const floorCodeLink = event.target.closest("[data-floor-code]");
      if (floorCodeLink) {
        event.preventDefault();
        processFloorCode(floorCodeLink.getAttribute("data-floor-code"));
        return;
      }
      const viewLink = event.target.closest("[data-view]");
      if (viewLink) {
        event.preventDefault();
        showView(viewLink.getAttribute("data-view"));
        closeSidebar();
        return;
      }
      const actionEl = event.target.closest("[data-action]");
      if (actionEl) {
        event.preventDefault();
        handleAction(actionEl.getAttribute("data-action"), actionEl);
        return;
      }
      const receiptFilter = event.target.closest("[data-receipt-filter]");
      if (receiptFilter) {
        state.filters.receipt = receiptFilter.getAttribute("data-receipt-filter");
        renderView();
        return;
      }
      const inventoryFilter = event.target.closest("[data-inventory-filter]");
      if (inventoryFilter) {
        state.filters.inventory = inventoryFilter.getAttribute("data-inventory-filter");
        renderView();
        return;
      }
      const orderFilter = event.target.closest("[data-order-filter]");
      if (orderFilter) {
        state.filters.order = orderFilter.getAttribute("data-order-filter");
        renderView();
        return;
      }
      const shipmentLink = event.target.closest("[data-select-shipment]");
      if (shipmentLink) {
        state.selectedShipment = shipmentLink.getAttribute("data-select-shipment");
        renderView();
        return;
      }
      const mapShipmentLink = event.target.closest("[data-select-shipment-map]");
      if (mapShipmentLink) {
        state.selectedShipment = mapShipmentLink.getAttribute("data-select-shipment-map");
        renderView();
        return;
      }
      const reportButton = event.target.closest("[data-run-report]");
      if (reportButton) {
        runReport(reportButton.getAttribute("data-run-report"));
        return;
      }
      const downloadButton = event.target.closest("[data-download-report]");
      if (downloadButton) {
        downloadReport(Number(downloadButton.getAttribute("data-download-report")));
        return;
      }
    });

    document.addEventListener("submit", handleSubmit);

    document.addEventListener("input", function (event) {
      if (event.target.id === "globalSearch" || event.target.matches("[data-table-search]")) {
        state.query = event.target.value;
        const globalSearch = document.getElementById("globalSearch");
        if (globalSearch && event.target.id !== "globalSearch") globalSearch.value = state.query;
        $$("[data-table-search]").forEach(function (input) {
          if (input !== event.target) input.value = state.query;
        });
        filterRows(state.query);
      }
      if (event.target.matches("[data-count-line]")) updateStocktakeSummary();
    });

    document.addEventListener("change", function (event) {
      if (event.target.matches("[data-filter-category]")) {
        state.filters.category = event.target.value;
        renderView();
      }
      if (event.target.matches("[data-label-type]")) {
        toggleLabelFields();
        renderLabelPreview();
      }
      if (event.target.matches("[data-label-product]") || event.target.matches("[data-label-location]")) {
        renderLabelPreview();
      }
      if (event.target.matches("[data-filter-goods-status]")) {
        state.filters.goodsStatus = event.target.value;
        renderView();
      }
      if (event.target.matches("[data-setting]")) {
        const key = event.target.getAttribute("data-setting");
        const value = event.target.checked;
        apiRequest("/settings/" + encodeURIComponent(key), { method: "PATCH", body: { value: value } })
          .then(function () {
            const setting = state.data.settings.find(function (item) { return item.key === key; });
            if (setting) setting.value = value;
            toast("Setting saved", key.replace(/_/g, " ") + " is now " + (value ? "on" : "off") + ".");
          })
          .catch(function (error) {
            event.target.checked = !value;
            toastError(error);
          });
      }
      if (event.target.matches("[data-role='transfer-product']")) updateTransferHint();
      if (event.target.matches("[data-stocktake-scope]")) toggleStocktakeScope();
      if (event.target.matches("[data-label-lot]")) renderLabelPreview();
      if (event.target.matches("[data-role='receipt-product']")) {
        const product = findProduct(event.target.value);
        const lot = document.querySelector("[data-role='receipt-lot']");
        const location = document.querySelector("[data-role='receipt-location']");
        if (product && lot) lot.value = product.lot;
        if (product && location) location.value = product.location;
      }
    });

    const sidebarToggle = document.getElementById("sidebarToggle");
    if (sidebarToggle) sidebarToggle.addEventListener("click", openSidebar);
    const sidebarOverlay = document.getElementById("sidebarOverlay");
    if (sidebarOverlay) sidebarOverlay.addEventListener("click", closeSidebar);

    const markAll = document.getElementById("markAllRead");
    if (markAll) markAll.addEventListener("click", function (event) {
      event.stopPropagation();
      markAllRead();
    });

    const helpBtn = document.getElementById("helpBtn");
    if (helpBtn) helpBtn.addEventListener("click", openHelpModal);

    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) logoutBtn.addEventListener("click", async function () {
      await window.TF_API.logout();
      disconnectTrackingStream();
      disconnectEventStream();
      if (state.pollTimer) window.clearInterval(state.pollTimer);
      window.location.href = "login.html";
    });

    window.addEventListener("online", function () {
      if (!state.trackingStream || state.trackingStream.readyState === 2) connectTrackingStream();
      if (!state.eventStream || state.eventStream.readyState === 2) connectEventStream();
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) return;
      if (!state.eventStream || state.eventStream.readyState === 2) connectEventStream();
    });

    window.addEventListener("hashchange", function () {
      const view = (window.location.hash || "#dashboard").replace("#", "");
      if (view !== state.view) showView(view);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeSidebar();
      const tag = (event.target.tagName || "").toLowerCase();
      if (event.key === "/" && ["input", "textarea", "select"].indexOf(tag) === -1) {
        event.preventDefault();
        const search = document.getElementById("globalSearch");
        if (search) search.focus();
      }
    });
  }

  async function init() {
    const root = document.getElementById("viewRoot");
    if (root) root.innerHTML = spinnerView();
    renderSidebar();
    attachEvents();

    try {
      await loadData();
    } catch (error) {
      if (error.status === 401) {
        window.TF_API.clearSession();
        window.location.replace("login.html");
        return;
      }
      if (root) {
        root.innerHTML = '<div class="app-view"><div class="panel"><div class="empty-state py-5">' +
          '<i class="fa-solid fa-plug-circle-xmark"></i><h5>Cannot load the warehouse</h5>' +
          '<p class="mb-3">' + esc(error.message || "The Waypoint server did not respond.") + "</p>" +
          '<button class="btn btn-tf btn-sm" onclick="location.reload()">Try again</button></div></div></div>';
      }
      return;
    }

    applyUser();
    renderSidebar();
    renderNotifications();
    const initial = (window.location.hash || "#dashboard").replace("#", "") || "dashboard";
    showView(initial);
    connectTrackingStream();
    connectEventStream();
    startFallbackPolling();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
