/**
 * modulo-dispositivo.js
 * Módulo independiente para detección de dispositivo y reacción a cambios de viewport/orientación.
 */
(function (global) {
  "use strict";

  const listeners = new Set();
  let currentInfo = null;

  function detectDevice() {
    const width = global.innerWidth || document.documentElement.clientWidth || 0;
    const height = global.innerHeight || document.documentElement.clientHeight || 0;
    const coarsePointer = global.matchMedia ? global.matchMedia("(pointer: coarse)").matches : false;
    const maxTouch = Number(navigator.maxTouchPoints || 0);
    const isTouch = coarsePointer || maxTouch > 0;
    const isLandscape = width > height;

    let type = "desktop";
    let label = "Estás en computadora";

    if (isTouch && (width <= 768 || (isLandscape && Math.min(width, height) <= 560))) {
      type = "mobile";
      label = "Estás en celular";
    } else if (isTouch && width > 768 && width <= 1180) {
      type = "tablet";
      label = "Estás en tablet";
    } else if (!isTouch && width <= 768) {
      type = "desktop";
      label = "Estás en computadora (ventana estrecha)";
    }

    return {
      type,
      label,
      isTouch,
      isLandscape,
      width,
      height
    };
  }

  function applyBodyClass(type) {
    const body = document.body;
    if (!body) return;
    body.classList.remove("is-desktop", "is-tablet", "is-mobile");
    body.classList.add("is-" + type);
  }

  function evaluateAndNotify() {
    const next = detectDevice();
    const changed =
      !currentInfo ||
      currentInfo.type !== next.type ||
      currentInfo.isTouch !== next.isTouch ||
      currentInfo.isLandscape !== next.isLandscape ||
      Math.abs(currentInfo.width - next.width) >= 1;

    currentInfo = next;
    applyBodyClass(next.type);

    if (changed) {
      listeners.forEach((cb) => {
        try {
          cb(getDeviceInfo());
        } catch (err) {
          console.error("Error en listener de ModuloDispositivo:", err);
        }
      });
    }
  }

  function getDeviceInfo() {
    if (!currentInfo) {
      currentInfo = detectDevice();
      applyBodyClass(currentInfo.type);
    }
    return Object.assign({}, currentInfo);
  }

  function onChange(callback) {
    if (typeof callback !== "function") return () => {};
    listeners.add(callback);
    return () => listeners.delete(callback);
  }

  function onPointerPress(element, handler) {
    if (!element || typeof handler !== "function") return () => {};
    const wrapped = (event) => {
      handler(event);
    };
    element.addEventListener("pointerdown", wrapped);
    return () => element.removeEventListener("pointerdown", wrapped);
  }

  global.addEventListener("resize", evaluateAndNotify, { passive: true });
  global.addEventListener("orientationchange", () => {
    setTimeout(evaluateAndNotify, 120);
  }, { passive: true });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", evaluateAndNotify, { once: true });
  } else {
    evaluateAndNotify();
  }

  global.ModuloDispositivo = {
    getDeviceInfo,
    onChange,
    onPointerPress
  };
})(window);