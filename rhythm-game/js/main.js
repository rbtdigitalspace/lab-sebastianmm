import { BubbleSystem } from './bubbles.js';
import { AudioAnalyzer } from './audioAnalyzer.js';
import { RhythmGame } from './game.js';

document.addEventListener('DOMContentLoaded', () => {
  const bubbles = new BubbleSystem('bubbles-canvas');

  let audioCtx = null;
  let decodedBuffer = null;
  let sensitivity = 2;

  const screens = {
    start: document.getElementById('start-screen'),
    settings: document.getElementById('settings-modal'),
    game: document.getElementById('game-screen'),
    results: document.getElementById('results-screen')
  };

  const showScreen = (name) => {
    Object.values(screens).forEach(s => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
    bubbles.setActive(name === 'start' || name === 'settings');
  };

  const game = new RhythmGame('game-canvas', (results) => {
    document.getElementById('res-score').textContent = results.score.toLocaleString();
    document.getElementById('res-max-combo').textContent = `${results.maxCombo}x`;
    document.getElementById('res-acc').textContent = `${results.accuracy}%`;
    document.getElementById('res-breakdown').textContent =
      `Perfect: ${results.stats.perfect} | Great: ${results.stats.great} | Good: ${results.stats.good} | Miss: ${results.stats.miss}`;
    showScreen('results');
  });

  // 1. Carga y decodificación de audio del usuario
  const audioInput = document.getElementById('audio-upload');
  const btnStart = document.getElementById('btn-start');
  const statusText = document.getElementById('loading-status');

  audioInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    document.getElementById('file-name').textContent = file.name;
    btnStart.disabled = true;
    decodedBuffer = null;
    statusText.textContent = 'Decodificando audio...';

    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const arrayBuffer = await file.arrayBuffer();
      decodedBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      statusText.textContent = `¡Listo! Duración: ${Math.round(decodedBuffer.duration)}s`;
      btnStart.disabled = false;
    } catch (err) {
      statusText.textContent = `No se pudo leer este audio (${err.name || 'formato no soportado'}). Prueba con otro MP3 o WAV.`;
      console.error('Error decodificando audio:', err);
    }
  });

  // 2. Iniciar Partida
  btnStart.addEventListener('click', async () => {
    if (!decodedBuffer) return;

    try {
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      statusText.textContent = 'Generando notas...';
      const beatmap = AudioAnalyzer.generateBeatmap(decodedBuffer, sensitivity);

      if (!beatmap || beatmap.length === 0) {
        statusText.textContent = 'No se detectaron golpes rítmicos. Sube la densidad en Personalizar.';
        return;
      }

      statusText.textContent = '';
      showScreen('game');
      game.start(audioCtx, decodedBuffer, beatmap);
    } catch (err) {
      statusText.textContent = 'Error al iniciar la partida. Revisa la consola (F12).';
      console.error('Error iniciando partida:', err);
    }
  });

  // Navegación
  document.getElementById('btn-open-settings').addEventListener('click', () => showScreen('settings'));
  document.getElementById('btn-close-settings').addEventListener('click', () => showScreen('start'));
  document.getElementById('btn-exit-game').addEventListener('click', () => {
    game.stop(false);
    showScreen('start');
  });
  document.getElementById('btn-back-menu').addEventListener('click', () => showScreen('start'));

  // 3. Reasignación interactiva de teclas
  const arrowsLabel = ['←', '↓', '↑', '→'];
  const keybindButtons = document.querySelectorAll('.keybind-btn');
  let listeningLane = null;

  const formatKeyCode = (code) =>
    code.replace(/^Key/, '').replace(/^Digit/, '');

  const refreshKeybindLabels = () => {
    keybindButtons.forEach((btn) => {
      const lane = Number(btn.dataset.lane);
      const code = game.laneKeys[lane];
      btn.textContent = `${arrowsLabel[lane]} : ${formatKeyCode(code)}`;
    });
  };

  refreshKeybindLabels();

  keybindButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      keybindButtons.forEach(b => b.classList.remove('listening'));
      listeningLane = Number(btn.dataset.lane);
      btn.classList.add('listening');
      btn.textContent = `${arrowsLabel[listeningLane]} : Pulsa tecla...`;
    });
  });

  window.addEventListener('keydown', (e) => {
    if (listeningLane === null) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.code !== 'Escape') {
      game.setLaneKey(listeningLane, e.code);
    }

    listeningLane = null;
    keybindButtons.forEach(b => b.classList.remove('listening'));
    refreshKeybindLabels();
  }, true);

  // 4. Controles de Personalización
  const customBg = document.getElementById('custom-bg');
  const gameDimmer = document.getElementById('game-dimmer');

  document.getElementById('scroll-speed').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('val-speed').textContent = val;
    game.updateSettings({ scrollSpeed: val });
  });

  document.getElementById('beat-sensitivity').addEventListener('input', (e) => {
    sensitivity = Number(e.target.value);
    const labels = { 1: 'Baja', 2: 'Media', 3: 'Alta' };
    document.getElementById('val-sens').textContent = labels[sensitivity];
  });

  document.getElementById('arrow-shape').addEventListener('change', (e) => {
    game.updateSettings({ arrowShape: e.target.value });
  });

  const colorInputs = ['color-left', 'color-down', 'color-up', 'color-right'];
  colorInputs.forEach((id, index) => {
    document.getElementById(id).addEventListener('input', (e) => {
      const updatedColors = [...game.settings.laneColors];
      updatedColors[index] = e.target.value;
      game.updateSettings({ laneColors: updatedColors });
    });
  });

  document.getElementById('bg-color').addEventListener('input', (e) => {
    customBg.style.backgroundColor = e.target.value;
  });

  document.getElementById('bg-image-upload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const imageUrl = URL.createObjectURL(file);
    customBg.style.backgroundImage = `url(${imageUrl})`;
  });

  document.getElementById('btn-clear-bg').addEventListener('click', () => {
    customBg.style.backgroundImage = 'none';
  });

  document.getElementById('bg-dim').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('val-dim').textContent = val;
    gameDimmer.style.background = `rgba(0, 0, 0, ${val / 100})`;
  });

  document.getElementById('bubble-color').addEventListener('input', (e) => {
    bubbles.setColor(e.target.value);
  });
});
