/**
 * modulo-teclas.js
 * Módulo independiente para configuración de teclas, combinaciones, validación y persistencia.
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "hub_modulo_teclas_v2";
  const MODIFIER_CODES = new Set([
    "ShiftLeft", "ShiftRight",
    "ControlLeft", "ControlRight",
    "AltLeft", "AltRight",
    "MetaLeft", "MetaRight"
  ]);

  const RESERVED_CODES = new Set([
    "F5", "F11", "F12"
  ]);

  function normalizeBinding(binding) {
    return {
      code: String(binding.code),
      ctrl: Boolean(binding.ctrl),
      shift: Boolean(binding.shift),
      alt: Boolean(binding.alt)
    };
  }

  function bindingSignature(binding) {
    const b = normalizeBinding(binding);
    return `${b.ctrl ? "CTRL+" : ""}${b.shift ? "SHIFT+" : ""}${b.alt ? "ALT+" : ""}${b.code}`;
  }

  function formatBinding(binding) {
    if (!binding || !binding.code) return "Sin asignar";
    const b = normalizeBinding(binding);
    const parts = [];
    if (b.ctrl) parts.push("Ctrl");
    if (b.shift) parts.push("Shift");
    if (b.alt) parts.push("Alt");

    const cleanCode = b.code
      .replace(/^Key/, "")
      .replace(/^Digit/, "")
      .replace(/^Arrow/, "Flecha ");

    parts.push(cleanCode);
    return parts.join(" + ");
  }

  function isReservedShortcut(event, binding) {
    const b = normalizeBinding(binding);
    if (RESERVED_CODES.has(b.code)) return true;
    if (b.ctrl && ["KeyW", "KeyT", "KeyN", "KeyR"].includes(b.code)) return true;
    if (event.metaKey && ["KeyW", "KeyT", "KeyR"].includes(b.code)) return true;
    return false;
  }

  function matchesEvent(binding, event) {
    if (!binding || !binding.code || !event) return false;
    const b = normalizeBinding(binding);
    return (
      event.code === b.code &&
      Boolean(event.ctrlKey) === b.ctrl &&
      Boolean(event.shiftKey) === b.shift &&
      Boolean(event.altKey) === b.alt
    );
  }

  function createKeyManager(actions, defaults = {}, options = {}) {
    const actionList = Array.isArray(actions) && actions.length > 0 ? actions.slice() : ["detener"];
    const storageKey = options.storageKey || STORAGE_KEY;

    const defaultBindings = {};
    actionList.forEach((act, idx) => {
      if (defaults[act]) {
        defaultBindings[act] = normalizeBinding(defaults[act]);
      } else {
        defaultBindings[act] = normalizeBinding({
          code: idx === 0 ? "Tab" : "Space",
          ctrl: false,
          shift: false,
          alt: false
        });
      }
    });

    let currentBindings = loadFromStorage();

    function loadFromStorage() {
      const merged = {};
      actionList.forEach((act) => {
        merged[act] = Object.assign({}, defaultBindings[act]);
      });

      try {
        const raw = global.localStorage.getItem(storageKey);
        if (!raw) return merged;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return merged;

        actionList.forEach((act) => {
          if (parsed[act] && typeof parsed[act].code === "string") {
            merged[act] = normalizeBinding(parsed[act]);
          }
        });
      } catch (err) {
        console.warn("No se pudo leer configuración de teclas desde localStorage:", err);
      }
      return merged;
    }

    function saveToStorage() {
      try {
        global.localStorage.setItem(storageKey, JSON.stringify(currentBindings));
        return true;
      } catch (err) {
        console.warn("No se pudo guardar configuración de teclas en localStorage:", err);
        return false;
      }
    }

    function getBindings() {
      const copy = {};
      actionList.forEach((act) => {
        copy[act] = Object.assign({}, currentBindings[act]);
      });
      return copy;
    }

    function getBinding(action) {
      return currentBindings[action] ? Object.assign({}, currentBindings[action]) : null;
    }

    function setBinding(action, eventOrBinding, { preventDefault = true } = {}) {
      if (!actionList.includes(action)) {
        return { ok: false, error: "Acción desconocida." };
      }

      const isEvent = Boolean(eventOrBinding && typeof eventOrBinding.code === "string" && "ctrlKey" in eventOrBinding);
      const candidate = isEvent
        ? normalizeBinding({
            code: eventOrBinding.code,
            ctrl: eventOrBinding.ctrlKey,
            shift: eventOrBinding.shiftKey,
            alt: eventOrBinding.altKey
          })
        : normalizeBinding(eventOrBinding || {});

      if (!candidate.code || MODIFIER_CODES.has(candidate.code)) {
        return { ok: false, error: "Elige una tecla principal además de Ctrl, Shift o Alt." };
      }

      if (isEvent && isReservedShortcut(eventOrBinding, candidate)) {
        if (preventDefault && eventOrBinding.preventDefault) {
          eventOrBinding.preventDefault();
        }
        return { ok: false, error: "Esa tecla o combinación está reservada por el navegador." };
      }

      const targetSig = bindingSignature(candidate);
      for (const otherAction of actionList) {
        if (otherAction !== action) {
          const otherSig = bindingSignature(currentBindings[otherAction]);
          if (otherSig === targetSig) {
            return {
              ok: false,
              error: `Esa combinación ya está asignada a "${otherAction}".`
            };
          }
        }
      }

      currentBindings[action] = candidate;
      saveToStorage();
      return { ok: true, binding: Object.assign({}, candidate) };
    }

    function resetBindings() {
      currentBindings = {};
      actionList.forEach((act) => {
        currentBindings[act] = Object.assign({}, defaultBindings[act]);
      });
      saveToStorage();
      return getBindings();
    }

    function getActionForEvent(event, { preventDefaultForMatched = true } = {}) {
      for (const act of actionList) {
        if (matchesEvent(currentBindings[act], event)) {
          if (preventDefaultForMatched && typeof event.preventDefault === "function") {
            event.preventDefault();
          }
          return act;
        }
      }
      return null;
    }

    function startCapture(action, onFinish) {
      const handler = (event) => {
        if (MODIFIER_CODES.has(event.code)) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        global.removeEventListener("keydown", handler, true);

        const result = setBinding(action, event, { preventDefault: true });
        if (typeof onFinish === "function") {
          onFinish(result);
        }
      };

      global.addEventListener("keydown", handler, true);

      return () => {
        global.removeEventListener("keydown", handler, true);
      };
    }

    function captureSequence(length, onComplete, onStep) {
      const targetLen = Math.max(2, Math.min(6, Number(length) || 2));
      const collected = [];

      const handler = (event) => {
        if (MODIFIER_CODES.has(event.code)) return;
        event.preventDefault();
        event.stopPropagation();

        if (RESERVED_CODES.has(event.code) || (event.ctrlKey && ["KeyW", "KeyT", "KeyR"].includes(event.code))) {
          global.removeEventListener("keydown", handler, true);
          if (typeof onComplete === "function") {
            onComplete({ ok: false, error: "Tecla reservada del navegador en la secuencia." });
          }
          return;
        }

        collected.push(event.code);
        if (typeof onStep === "function") {
          onStep(collected.slice());
        }

        if (collected.length >= targetLen) {
          global.removeEventListener("keydown", handler, true);
          if (typeof onComplete === "function") {
            onComplete({ ok: true, sequence: collected.slice() });
          }
        }
      };

      global.addEventListener("keydown", handler, true);
      return () => global.removeEventListener("keydown", handler, true);
    }

    return {
      getBindings,
      getBinding,
      setBinding,
      resetBindings,
      getActionForEvent,
      formatBinding,
      startCapture,
      captureSequence
    };
  }

  global.ModuloTeclas = {
    createKeyManager,
    formatBinding
  };
})(window);