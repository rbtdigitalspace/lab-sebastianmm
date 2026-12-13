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

  // 3. Re
