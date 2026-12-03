/**
 * juego.js
 * Lógica del Skill Check v2 conectada a ModuloDispositivo, ModuloTeclas y ModuloPersonalizacion,
 * con pausa/reanudación directa, toque libre en pantalla y efectos de sonido por Web Audio API.
 */
(function () {
  "use strict";

  const SEQ_STORAGE_KEY = "skill_check_v2_sequence";

  const els = {
    deviceBanner: document.getElementById("device-banner"),
    btnOpenConfig: document.getElementById("btn-open-config"),
    btnCloseConfig: document.getElementById("btn-close-config"),
    btnSaveClose: document.getElementById("btn-save-close"),
    configPanel: document.getElementById("config-panel"),
    btnChangeKey: document.getElementById("btn-change-key"),
    currentBindingLabel: document.getElementById("current-binding-label"),
    btnResetKeys: document.getElementById("btn-reset-keys"),
    configMessage: document.getElementById("config-message"),

    sequenceLengthSelect: document.getElementById("sequence-length"),
    btnRecordSequence: document.getElementById("btn-record-sequence"),
    sequencePreview: document.getElementById("sequence-preview"),
    sequenceDisplay: document.getElementById("sequence-display"),

    statStreak: document.getElementById("stat-streak"),
    statPerfect: document.getElementById("stat-perfect"),
    statGood: document.getElementById("stat-good"),
    statFail: document.getElementById("stat-fail"),

    canvas: document.getElementById("skill-canvas"),
    actionHint: document.getElementById("action-hint"),
    btnTouchStop: document.getElementById("btn-touch-stop"),
    feedbackBox: document.getElementById("feedback-box"),
    difficultySelect: document.getElementById("difficulty-select"),
    btnPause: document.getElementById("btn-pause"),
    btnStart: document.getElementById("btn-start")
  };

  const ctx = els.canvas.getContext("2d");

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;

  function playSound(type) {
    if (!AudioContextClass) return;
    try {
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      const now = audioCtx.currentTime;

      if (type === "alert") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.12);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (type === "perfect") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1174.66, now + 0.08);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.28);
      } else if (type === "good") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (type === "fail") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(170, now);
        osc.frequency.linearRampToValueAtTime(85, now + 0.28);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.32);
        osc.start(now);
        osc.stop(now + 0.32);
      }
    } catch (_) {}
  }

  const keyManager = window.ModuloTeclas.createKeyManager(
    ["detener"],
    { detener: { code: "Tab", ctrl: false, shift: false, alt: false } }
  );

  let customSequence = loadSequence();
  let cancelKeyCapture = null;

  const stats = {
    streak: 0,
    perfect: 0,
    good: 0,
    fail: 0
  };

  let gameActive = false;
  let paused = false;
  let subPhase = "idle"; // "waiting" | "running" | "cooldown" | "idle"
  let remainingDelay = 0;
  let delayStart = 0;

  let animId = null;
  let timerId = null;

  let needleAngle = -Math.PI / 2;
  let speed = 0.045;
  let perfectStart = 0;
  let perfectSize = 0.16;
  let goodStart = 0;
  let goodSize = 0.56;

  let activeSequence = [];
  let sequenceIndex = 0;

  function loadSequence() {
    try {
      const raw = localStorage.getItem(SEQ_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return parsed;
        }
      }
    } catch (_) {}
    return ["KeyA", "KeyS"];
  }

  function saveSequence(seq) {
    customSequence = seq.slice();
    try {
      localStorage.setItem(SEQ_STORAGE_KEY, JSON.stringify(customSequence));
    } catch (_) {}
    renderSequenceUI();
  }

  function shortKeyName(code) {
    return String(code)
      .replace(/^Key/, "")
      .replace(/^Digit/, "")
      .replace(/^Arrow/, "Flecha ");
  }

  function renderSequenceUI() {
    els.sequenceLengthSelect.value = String(Math.min(4, Math.max(2, customSequence.length)));
    els.sequencePreview.textContent = customSequence.map(shortKeyName).join(" → ");
  }

  function renderBindingUI() {
    const binding = keyManager.getBinding("detener");
    const formatted = keyManager.formatBinding(binding);
    els.currentBindingLabel.textContent = formatted;
    els.actionHint.textContent = formatted;
  }

  function renderStats() {
    els.statStreak.textContent = stats.streak;
    els.statPerfect.textContent = stats.perfect;
    els.statGood.textContent = stats.good;
    els.statFail.textContent = stats.fail;
  }

  function updatePauseUI() {
    els.btnPause.disabled = !gameActive;
    els.btnPause.textContent = paused ? "Reanudar" : "Pausar";
  }

  function setFeedback(type, text) {
    els.feedbackBox.className = "feedback-box";
    if (type === "perfect") els.feedbackBox.classList.add("is-perfect");
    else if (type === "good") els.feedbackBox.classList.add("is-good");
    else if (type === "fail") els.feedbackBox.classList.add("is-fail");
    els.feedbackBox.textContent = text;
  }

  function configureRound() {
    const mode = els.difficultySelect.value;
    if (mode === "fast") {
      speed = 0.072;
      perfectSize = 0.13;
      goodSize = 0.48;
    } else if (mode === "sequence") {
      speed = 0.036;
      perfectSize = 0.20;
      goodSize = 0.72;
    } else {
      speed = 0.045;
      perfectSize = 0.16;
      goodSize = 0.56;
    }

    const offset = Math.PI * (0.55 + Math.random() * 1.05);
    perfectStart = -Math.PI / 2 + offset;
    goodStart = perfectStart + perfectSize;

    if (mode === "sequence") {
      activeSequence = customSequence.slice();
      sequenceIndex = 0;
      els.sequenceDisplay.classList.remove("hidden");
      updateSequenceIndicator();
    } else {
      activeSequence = [];
      sequenceIndex = 0;
      els.sequenceDisplay.classList.add("hidden");
      els.sequenceDisplay.textContent = "";
    }
  }

  function updateSequenceIndicator() {
    if (!activeSequence.length) return;
    const parts = activeSequence.map((code, idx) => {
      const label = shortKeyName(code);
      if (idx < sequenceIndex) return `[✓ ${label}]`;
      if (idx === sequenceIndex) return `(${label})`;
      return label;
    });
    els.sequenceDisplay.textContent = parts.join(" ");
  }

  function drawCircle() {
    const size = els.canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.38;
    const lw = 18;

    ctx.clearRect(0, 0, size, size);

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "#2b3245";
    ctx.lineWidth = lw;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, goodStart, goodStart + goodSize);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = lw;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, perfectStart, perfectStart + perfectSize);
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = lw + 3;
    ctx.stroke();

    const inner = radius - lw / 2 - 8;
    const outer = radius + lw / 2 + 8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(needleAngle) * inner, cy + Math.sin(needleAngle) * inner);
    ctx.lineTo(cx + Math.cos(needleAngle) * outer, cy + Math.sin(needleAngle) * outer);
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  function stopLoopAndTimers() {
    clearTimeout(timerId);
    cancelAnimationFrame(animId);
    timerId = null;
    animId = null;
  }

  function startWait(ms) {
    subPhase = "waiting";
    remainingDelay = ms;
    delayStart = performance.now();
    clearTimeout(timerId);

    timerId = setTimeout(() => {
      timerId = null;
      if (!gameActive || paused) return;
      subPhase = "running";
      playSound("alert");
      setFeedback("", els.difficultySelect.value === "sequence"
        ? "¡Completa la secuencia en la zona!"
        : "¡Detén la aguja en la zona!");
      runNeedle();
    }, ms);
  }

  function startCooldown(ms) {
    subPhase = "cooldown";
    remainingDelay = ms;
    delayStart = performance.now();
    clearTimeout(timerId);

    timerId = setTimeout(() => {
      timerId = null;
      if (!gameActive || paused) return;
      beginRound();
    }, ms);
  }

  function beginRound() {
    stopLoopAndTimers();
    configureRound();
    needleAngle = -Math.PI / 2;
    gameActive = true;
    paused = false;
    updatePauseUI();
    setFeedback("", "Prepárate...");
    startWait(550 + Math.random() * 1000);
  }

  function pauseGame() {
    if (!gameActive || paused) return;
    paused = true;

    if (subPhase === "waiting" || subPhase === "cooldown") {
      remainingDelay = Math.max(150, remainingDelay - (performance.now() - delayStart));
    }

    stopLoopAndTimers();
    updatePauseUI();
    setFeedback("", "Juego en pausa. Pulsa 'Reanudar' para continuar.");
  }

  function resumeGame() {
    if (!gameActive || !paused) return;
    paused = false;
    updatePauseUI();

    if (subPhase === "waiting") {
      setFeedback("", "Prepárate...");
      startWait(remainingDelay);
    } else if (subPhase === "cooldown") {
      startCooldown(remainingDelay);
    } else {
      subPhase = "running";
      setFeedback("", els.difficultySelect.value === "sequence"
        ? "¡Completa la secuencia en la zona!"
        : "¡Detén la aguja en la zona!");
      runNeedle();
    }
  }

  function togglePause() {
    if (!gameActive) return;
    if (paused) resumeGame();
    else pauseGame();
  }

  function runNeedle() {
    if (!gameActive || paused || subPhase !== "running") return;
    needleAngle += speed;
    drawCircle();

    const fullLap = -Math.PI / 2 + Math.PI * 2;
    if (needleAngle >= fullLap) {
      finishAttempt("fail", "¡Se acabó el tiempo! No detuviste a tiempo.");
      return;
    }

    animId = requestAnimationFrame(runNeedle);
  }

  function evaluateAngle() {
    if (needleAngle >= perfectStart && needleAngle <= perfectStart + perfectSize) {
      finishAttempt("perfect", "¡Felicitaciones! Skill Check CORRECTO.");
    } else if (needleAngle > perfectStart + perfectSize && needleAngle <= goodStart + goodSize) {
      finishAttempt("good", "¡Bien hecho! Acierto REGULAR.");
    } else {
      finishAttempt("fail", "¡Fallaste! Fuera de la zona de acierto.");
    }
  }

  function handleStopInput(eventCode = null) {
    if (!gameActive || paused || subPhase !== "running") return;

    if (els.difficultySelect.value === "sequence") {
      const expectedCode = activeSequence[sequenceIndex];
      if (!eventCode || eventCode !== expectedCode) {
        finishAttempt("fail", `¡Fallaste la secuencia! Se esperaba ${shortKeyName(expectedCode)}.`);
        return;
      }

      sequenceIndex += 1;
      updateSequenceIndicator();

      if (sequenceIndex < activeSequence.length) {
        playSound("good");
        setFeedback("", `Bien (${sequenceIndex}/${activeSequence.length}), sigue con ${shortKeyName(activeSequence[sequenceIndex])}.`);
        return;
      }
      evaluateAngle();
      return;
    }

    evaluateAngle();
  }

  function finishAttempt(outcome, message) {
    stopLoopAndTimers();
    playSound(outcome);

    if (outcome === "perfect") {
      stats.streak += 1;
      stats.perfect += 1;
    } else if (outcome === "good") {
      stats.streak += 1;
      stats.good += 1;
    } else {
      stats.streak = 0;
      stats.fail += 1;
    }

    renderStats();
    setFeedback(outcome, message);
    startCooldown(1150);
  }

  function syncDevice(info) {
    els.deviceBanner.textContent = info.label;
    drawCircle();
  }

  window.ModuloDispositivo.onChange(syncDevice);
  syncDevice(window.ModuloDispositivo.getDeviceInfo());

  // Interacción táctil / pointer: funciona en el botón táctil y en cualquier parte libre de la pantalla
  window.ModuloDispositivo.onPointerPress(els.btnTouchStop, (e) => {
    e.preventDefault();
    if (paused) return;
    if (gameActive && subPhase === "running") {
      handleStopInput(null);
    } else if (!gameActive) {
      beginRound();
    }
  });

  window.ModuloDispositivo.onPointerPress(document, (event) => {
    if (paused) return;
    if (!els.configPanel.classList.contains("hidden")) return;
    if (themeEls && themeEls.themePanel && !themeEls.themePanel.classList.contains("hidden")) return;

    const target = event.target;
    if (target && target.closest("button, select, input, label, .config-card")) {
      return;
    }

    const info = window.ModuloDispositivo.getDeviceInfo();
    if (!info.isTouch) return;

    if (gameActive && subPhase === "running") {
      handleStopInput(null);
    } else if (!gameActive) {
      beginRound();
    }
  });

  window.addEventListener("keydown", (event) => {
    if (!els.configPanel.classList.contains("hidden")) return;
    if (paused) return;

    if (gameActive && subPhase === "running" && els.difficultySelect.value === "sequence") {
      if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
        event.preventDefault();
      }
      handleStopInput(event.code);
      return;
    }

    const matchedAction = keyManager.getActionForEvent(event, { preventDefaultForMatched: true });
    if (matchedAction === "detener") {
      if (gameActive && subPhase === "running") {
        handleStopInput(event.code);
      } else if (!gameActive) {
        beginRound();
      }
    }
  });

  function openConfig() {
    pauseGame();
    els.configMessage.textContent = "";
    renderBindingUI();
    renderSequenceUI();
    els.configPanel.classList.remove("hidden");
  }

  function closeConfig() {
    if (cancelKeyCapture) {
      cancelKeyCapture();
      cancelKeyCapture = null;
    }
    els.configPanel.classList.add("hidden");
  }

  els.btnOpenConfig.addEventListener("click", openConfig);
  els.btnCloseConfig.addEventListener("click", closeConfig);
  els.btnSaveClose.addEventListener("click", closeConfig);

  els.btnChangeKey.addEventListener("click", () => {
    if (cancelKeyCapture) cancelKeyCapture();
    els.configMessage.textContent = "";
    els.currentBindingLabel.textContent = "Presiona la tecla...";

    cancelKeyCapture = keyManager.startCapture("detener", (res) => {
      cancelKeyCapture = null;
      renderBindingUI();
      if (!res.ok) {
        els.configMessage.textContent = res.error;
      } else {
        els.configMessage.textContent = "Tecla guardada correctamente.";
      }
    });
  });

  els.btnRecordSequence.addEventListener("click", () => {
    if (cancelKeyCapture) cancelKeyCapture();
    const len = Number(els.sequenceLengthSelect.value) || 2;
    els.configMessage.textContent = `Presiona ${len} teclas en orden...`;

    cancelKeyCapture = keyManager.captureSequence(
      len,
      (res) => {
        cancelKeyCapture = null;
        if (!res.ok) {
          els.configMessage.textContent = res.error;
          return;
        }
        saveSequence(res.sequence);
        els.configMessage.textContent = "Secuencia guardada.";
      },
      (partial) => {
        els.configMessage.textContent = `Grabadas ${partial.length}/${len}: ${partial.map(shortKeyName).join(" → ")}`;
      }
    );
  });

  els.btnResetKeys.addEventListener("click", () => {
    if (cancelKeyCapture) {
      cancelKeyCapture();
      cancelKeyCapture = null;
    }
    keyManager.resetBindings();
    saveSequence(["KeyA", "KeyS"]);
    renderBindingUI();
    els.configMessage.textContent = "Configuración restablecida por defecto.";
  });

  els.btnPause.addEventListener("click", () => {
    els.btnPause.blur();
    togglePause();
  });

  els.btnStart.addEventListener("click", () => {
    els.btnStart.blur();
    beginRound();
  });

  els.difficultySelect.addEventListener("change", () => {
    stopLoopAndTimers();
    gameActive = false;
    paused = false;
    subPhase = "idle";
    needleAngle = -Math.PI / 2;
    updatePauseUI();
    configureRound();
    drawCircle();
  });

  // Conexión con modulo-personalizacion.js (Imagen de fondo y Música local)
  const themeManager = window.ModuloPersonalizacion.createThemeManager({
    prefix: "skill_check_v2"
  });

  const themeEls = {
    btnOpenTheme: document.getElementById("btn-open-theme"),
    btnCloseTheme: document.getElementById("btn-close-theme"),
    btnDoneTheme: document.getElementById("btn-done-theme"),
    themePanel: document.getElementById("theme-panel"),
    inputBgFile: document.getElementById("input-bg-file"),
    btnClearBg: document.getElementById("btn-clear-bg"),
    bgFileStatus: document.getElementById("bg-file-status"),
    inputAudioFile: document.getElementById("input-audio-file"),
    btnClearAudio: document.getElementById("btn-clear-audio"),
    audioFileStatus: document.getElementById("audio-file-status"),
    btnMusicToggle: document.getElementById("btn-music-toggle"),
    btnModalMusicPlay: document.getElementById("btn-modal-music-play"),
    inputMusicVolume: document.getElementById("input-music-volume"),
    themeMessage: document.getElementById("theme-message")
  };

  function syncMusicButtons(playing) {
    const hasAudio = themeManager.hasAudio();
    themeEls.btnMusicToggle.classList.toggle("hidden", !hasAudio);
    themeEls.btnModalMusicPlay.disabled = !hasAudio;
    themeEls.btnMusicToggle.textContent = playing ? "⏸ Música" : "▶ Música";
    themeEls.btnModalMusicPlay.textContent = playing ? "Pausar música" : "Reproducir música";
  }

  themeManager.onChange((state) => {
    if (state.type === "bg") {
      themeEls.bgFileStatus.textContent = state.hasBg
        ? `Activa: ${state.name}`
        : "Ninguna imagen seleccionada.";
    } else if (state.type === "audio") {
      themeEls.audioFileStatus.textContent = state.hasAudio
        ? `Cargada: ${state.name}`
        : "Ninguna canción seleccionada.";
      syncMusicButtons(state.playing);
    } else if (state.type === "audio-state") {
      syncMusicButtons(state.playing);
    }
  });

  themeEls.btnOpenTheme.addEventListener("click", () => {
    pauseGame();
    themeEls.themeMessage.textContent = "";
    themeEls.themePanel.classList.remove("hidden");
  });

  function closeThemePanel() {
    themeEls.themePanel.classList.add("hidden");
  }

  themeEls.btnCloseTheme.addEventListener("click", closeThemePanel);
  themeEls.btnDoneTheme.addEventListener("click", closeThemePanel);

  themeEls.inputBgFile.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const res = await themeManager.setBackgroundFile(file);
    themeEls.themeMessage.textContent = res.ok
      ? "Imagen de fondo aplicada y guardada."
      : res.error;
    e.target.value = "";
  });

  themeEls.btnClearBg.addEventListener("click", async () => {
    await themeManager.clearBackground();
    themeEls.themeMessage.textContent = "Fondo restablecido.";
  });

  themeEls.inputAudioFile.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const res = await themeManager.setAudioFile(file, true);
    themeEls.themeMessage.textContent = res.ok
      ? "Música cargada y reproduciendo."
      : res.error;
    e.target.value = "";
  });

  themeEls.btnClearAudio.addEventListener("click", async () => {
    await themeManager.clearAudio();
    themeEls.themeMessage.textContent = "Música eliminada.";
  });

  themeEls.btnMusicToggle.addEventListener("click", () => {
    themeEls.btnMusicToggle.blur();
    themeManager.toggleAudio();
  });

  themeEls.btnModalMusicPlay.addEventListener("click", () => {
    themeManager.toggleAudio();
  });

  themeEls.inputMusicVolume.addEventListener("input", (e) => {
    themeManager.setVolume(e.target.value);
  });

  themeManager.restoreSaved().then(() => {
    themeEls.inputMusicVolume.value = String(themeManager.getVolume());
  });

  // Render inicial
  renderBindingUI();
  renderSequenceUI();
  configureRound();
  updatePauseUI();
  drawCircle();
})();