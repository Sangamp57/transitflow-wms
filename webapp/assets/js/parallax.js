/* Waypoint - parallax, reveal and counter animations.
   Layers use the CSS `translate` property so they compose with existing
   transforms (perspective grids, rotations) instead of replacing them. */
(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let layers = [];
  let pointerX = 0;
  let pointerY = 0;
  let ticking = false;
  let revealObserver = null;
  let counterObserver = null;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function scanLayers() {
    layers = Array.from(document.querySelectorAll("[data-depth]"));
    layers.forEach(function (layer) {
      layer.style.translate = "0px 0px";
      layer.dataset.depthValue = layer.dataset.depth || "10";
    });
  }

  function sceneFor(layer) {
    return layer.closest(".hero, .login-scene, [data-parallax-scene]") || layer.parentElement;
  }

  function render() {
    ticking = false;
    if (reduceMotion) return;

    const vh = window.innerHeight || 1;
    const vw = window.innerWidth || 1;

    layers.forEach(function (layer) {
      const depth = parseFloat(layer.dataset.depthValue || "10");
      const speed = parseFloat(layer.dataset.speed || "0.08");
      const scene = sceneFor(layer);
      if (!scene) return;
      const rect = scene.getBoundingClientRect();
      if (rect.bottom < -260 || rect.top > vh + 260) return;

      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const mx = clamp((pointerX - centerX) / Math.max(vw, 1), -1, 1);
      const my = clamp((pointerY - centerY) / Math.max(vh, 1), -1, 1);
      const scroll = (window.scrollY - (rect.top + window.scrollY) + vh * 0.5 - rect.height * 0.5) * speed;
      const x = mx * depth;
      const y = my * depth + clamp(scroll, -90, 90);
      layer.style.translate = x.toFixed(2) + "px " + y.toFixed(2) + "px";
    });
  }

  function requestRender() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(render);
  }

  function onPointerMove(event) {
    pointerX = event.clientX;
    pointerY = event.clientY;
    requestRender();
  }

  function onScroll() {
    if (document.body.classList.contains("landing-body")) {
      const nav = document.getElementById("siteNav");
      if (nav) nav.classList.toggle("scrolled", window.scrollY > 30);
    }
    requestRender();
  }

  /* Reveal on scroll */
  function observeReveals() {
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll(".reveal").forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }
    if (revealObserver) revealObserver.disconnect();
    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".reveal").forEach(function (el) { revealObserver.observe(el); });
  }

  /* Animated counters */
  function animateCounter(el) {
    if (el.dataset.counted === "true") return;
    el.dataset.counted = "true";
    const target = parseFloat(el.dataset.count || "0");
    const decimals = parseInt(el.dataset.decimals || "0", 10);
    const duration = 1300;
    const start = performance.now();
    const formatter = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    function frame(now) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = formatter.format(target * eased);
      if (progress < 1) window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  function observeCounters() {
    const counters = document.querySelectorAll("[data-count]");
    if (!counters.length) return;
    if (reduceMotion || !("IntersectionObserver" in window)) {
      counters.forEach(function (el) {
        const target = parseFloat(el.dataset.count || "0");
        const decimals = parseInt(el.dataset.decimals || "0", 10);
        el.textContent = target.toFixed(decimals);
        el.dataset.counted = "true";
      });
      return;
    }
    if (counterObserver) counterObserver.disconnect();
    counterObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animateCounter(entry.target);
          counterObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });
    counters.forEach(function (el) { counterObserver.observe(el); });
  }

  /* Highlight workflow steps on scroll and on pointer hover */
  function initWorkflowSteps() {
    const steps = document.querySelectorAll(".workflow-step");
    if (!steps.length || !("IntersectionObserver" in window)) return;

    function activate(step) {
      steps.forEach(function (item) { item.classList.toggle("is-active", item === step); });
    }

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) activate(entry.target);
      });
    }, { rootMargin: "-38% 0px -38% 0px", threshold: 0 });
    steps.forEach(function (step) {
      observer.observe(step);
      step.addEventListener("pointerenter", function () { activate(step); });
      step.addEventListener("focusin", function () { activate(step); });
    });
  }

  function refresh() {
    scanLayers();
    observeReveals();
    observeCounters();
    requestRender();
  }

  function initNavCollapse() {
    const nav = document.getElementById("landingNav");
    if (!nav || !window.bootstrap || !window.bootstrap.Collapse) return;
    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        if (nav.classList.contains("show")) {
          window.bootstrap.Collapse.getOrCreateInstance(nav).hide();
        }
      });
    });
  }

  function init() {
    scanLayers();
    observeReveals();
    observeCounters();
    initWorkflowSteps();
    initNavCollapse();
    onScroll();
    requestRender();

    if (!reduceMotion) {
      document.addEventListener("mousemove", onPointerMove, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", requestRender);
      window.addEventListener("orientationchange", requestRender);
    }
  }

  window.TF_PARALLAX = { init: init, refresh: refresh };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
