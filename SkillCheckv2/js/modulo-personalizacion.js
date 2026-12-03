/**
 * modulo-personalizacion.js
 * Módulo independiente para personalizar imagen de fondo y música de ambiente
 * desde archivos locales del dispositivo, con persistencia en IndexedDB.
 */
(function (global) {
  "use strict";

  const DB_NAME = "hub_personalizacion_db";
  const STORE_NAME = "media_assets";
  const DB_VERSION = 1;

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error("IndexedDB no disponible en este navegador."));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveAsset(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadAsset(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteAsset(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  function createThemeManager(options = {}) {
    const storagePrefix = options.prefix || "default";
    const bgKey = `${storagePrefix}_bg_image`;
    const audioKey = `${storagePrefix}_bg_audio`;
    const volKey = `${storagePrefix}_bg_volume`;

    let bgObjectUrl = null;
    let audioObjectUrl = null;
    const audioEl = new Audio();
    audioEl.loop = true;
    audioEl.volume = 0.4;

    const listeners = new Set();

    function notify(state) {
      listeners.forEach((cb) => {
        try {
          cb(state);
        } catch (err) {
          console.error("Error en listener de ModuloPersonalizacion:", err);
        }
      });
    }

    function applyBackgroundBlob(blob, fileName = "") {
      if (bgObjectUrl) {
        URL.revokeObjectURL(bgObjectUrl);
        bgObjectUrl = null;
      }

      if (!blob) {
        document.body.classList.remove("has-custom-bg");
        document.body.style.removeProperty("--custom-bg-image");
        notify({ type: "bg", hasBg: false, name: "" });
        return;
      }

      bgObjectUrl = URL.createObjectURL(blob);
      document.body.style.setProperty("--custom-bg-image", `url("${bgObjectUrl}")`);
      document.body.classList.add("has-custom-bg");
      notify({ type: "bg", hasBg: true, name: fileName || "Imagen personalizada" });
    }

    function applyAudioBlob(blob, fileName = "", autoPlay = false) {
      audioEl.pause();
      if (audioObjectUrl) {
        URL.revokeObjectURL(audioObjectUrl);
        audioObjectUrl = null;
      }

      if (!blob) {
        audioEl.removeAttribute("src");
        notify({ type: "audio", hasAudio: false, playing: false, name: "" });
        return;
      }

      audioObjectUrl = URL.createObjectURL(blob);
      audioEl.src = audioObjectUrl;

      if (autoPlay) {
        audioEl.play().then(() => {
          notify({ type: "audio", hasAudio: true, playing: true, name: fileName });
        }).catch(() => {
          notify({ type: "audio", hasAudio: true, playing: false, name: fileName });
        });
      } else {
        notify({ type: "audio", hasAudio: true, playing: false, name: fileName });
      }
    }

    async function setBackgroundFile(file) {
      if (!file) return { ok: false, error: "No se seleccionó ninguna imagen." };
      if (!file.type.startsWith("image/")) {
        return { ok: false, error: "El archivo debe ser una imagen (JPG, PNG, WebP, GIF)." };
      }

      try {
        await saveAsset(bgKey, { blob: file, name: file.name });
      } catch (err) {
        console.warn("No se pudo persistir la imagen en IndexedDB:", err);
      }

      applyBackgroundBlob(file, file.name);
      return { ok: true, name: file.name };
    }

    async function setAudioFile(file, autoPlay = true) {
      if (!file) return { ok: false, error: "No se seleccionó ningún audio." };
      if (!file.type.startsWith("audio/")) {
        return { ok: false, error: "El archivo debe ser de audio (MP3, WAV, OGG, M4A)." };
      }

      try {
        await saveAsset(audioKey, { blob: file, name: file.name });
      } catch (err) {
        console.warn("No se pudo persistir el audio en IndexedDB:", err);
      }

      applyAudioBlob(file, file.name, autoPlay);
      return { ok: true, name: file.name };
    }

    async function clearBackground() {
      try {
        await deleteAsset(bgKey);
      } catch (_) {}
      applyBackgroundBlob(null);
    }

    async function clearAudio() {
      try {
        await deleteAsset(audioKey);
      } catch (_) {}
      applyAudioBlob(null);
    }

    function setVolume(value) {
      const v = Math.max(0, Math.min(1, Number(value)));
      if (!Number.isNaN(v)) {
        audioEl.volume = v;
        try {
          global.localStorage.setItem(volKey, String(v));
        } catch (_) {}
      }
      return audioEl.volume;
    }

    function getVolume() {
      return audioEl.volume;
    }

    async function toggleAudio() {
      if (!audioEl.src) return false;
      if (audioEl.paused) {
        try {
          await audioEl.play();
          notify({ type: "audio-state", playing: true });
          return true;
        } catch (_) {
          return false;
        }
      } else {
        audioEl.pause();
        notify({ type: "audio-state", playing: false });
        return false;
      }
    }

    function isAudioPlaying() {
      return Boolean(audioEl.src && !audioEl.paused);
    }

    function hasAudio() {
      return Boolean(audioEl.src);
    }

    function onChange(cb) {
      if (typeof cb !== "function") return () => {};
      listeners.add(cb);
      return () => listeners.delete(cb);
    }

    async function restoreSaved() {
      try {
        const savedVol = global.localStorage.getItem(volKey);
        if (savedVol !== null) {
          setVolume(Number(savedVol));
        }
      } catch (_) {}

      try {
        const bgData = await loadAsset(bgKey);
        if (bgData && bgData.blob) {
          applyBackgroundBlob(bgData.blob, bgData.name);
        }
      } catch (_) {}

      try {
        const audioData = await loadAsset(audioKey);
        if (audioData && audioData.blob) {
          applyAudioBlob(audioData.blob, audioData.name, false);
        }
      } catch (_) {}
    }

    return {
      setBackgroundFile,
      setAudioFile,
      clearBackground,
      clearAudio,
      setVolume,
      getVolume,
      toggleAudio,
      isAudioPlaying,
      hasAudio,
      onChange,
      restoreSaved
    };
  }

  global.ModuloPersonalizacion = {
    createThemeManager
  };
})(window);