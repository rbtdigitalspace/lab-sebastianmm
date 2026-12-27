import { BubbleSystem } from './bubbles.js';
import { AudioAnalyzer } from './audioAnalyzer.js';
import { RhythmGame } from './game.js';
import { parseOskFile } from './oskSkin.js';
import {
  saveLocalSong,
  getLocalSongs,
  deleteLocalSong,
  saveScoreEntry,
  getScores,
  saveMascotDataUrl,
  getMascotDataUrl,
  clearMascotDataUrl,
  saveSettings,
  getSettings,
  getSkinData,
  clearSkinData
} from './libraryStorage.js';

// Sube tus canciones modelo a assets/songs/ y regístralas aquí
const DEFAULT_SONGS = [
  { id: 'def_remember_u', title: 'I Remember U', url: 'assets/songs/remember-u.mp3' },
  { id: 'def_on_and_on', title: 'On&On', url: 'assets/songs/on-and-on.mp3' }
];

const DEFAULT_MASCOT_URL = 'assets/mascot/mascot.gif';
const TITLE_NEON_PINK = '#ff66c4';

document.addEventListener('DOMContentLoaded', async () => {
  const bubbles = new BubbleSystem('bubbles-canvas', TITLE_NEON_PINK);

  let audioCtx = null;
  let difficulty = 'normal';
  let activeSong = null;
  let decodedBuffer = null;
  let localSongs = [];

  const screens = {
    start: document.getElementById('start-screen'),
    songs: document.getElementById('songs-modal'),
    scores: document.getElementById('scores-modal'),
    settings: document.getElementById('settings-modal'),
    game: document.getElementById('game-screen'),
    results: document.getElementById('results-screen')
  };

  const showScreen = (name) => {
    Object.values(screens).forEach((el) => el.classList.add('hidden'));
    screens[name].classList.remove('hidden');
    bubbles.setActive(name !== 'game');
    if (name === 'songs') renderSongsList();
    if (name === 'scores') renderScoresList();
  };

  const startStatus = document.getElementById('start-status');
  const songsStatus = document.getElementById('songs-status');
  const skinStatus = document.getElementById('skin-status');
  const btnPlayMain = document.getElementById('btn-play-main');
  const songBanner = document.querySelector('#selected-song-banner strong');

  const ensureAudioCtx = async () => {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    return audioCtx;
  };

  const game = new RhythmGame('game-canvas', (results) => {
    saveScoreEntry({
      songId: activeSong?.id || 'unknown',
      songTitle: activeSong?.title || 'Sin título',
      difficulty,
      score: results.score,
      maxCombo: results.maxCombo,
      accuracy: results.accuracy
    });

    document.getElementById('res-score').textContent = results.score.toLocaleString();
    document.getElementById('res-max-combo').textContent = `${results.maxCombo}x`;
    document.getElementById('res-acc').textContent = `${results.accuracy}%`;
    document.getElementById('res-breakdown').textContent =
      `Perfect: ${results.stats.perfect} | Great: ${results.stats.genial} | Good: ${results.stats.good} | Bad: ${results.stats.bad} | Miss: ${results.stats.miss}`;
    showScreen('results');
  });

  async function selectAndDecodeSong(song, { quietIfMissing = false } = {}) {
    activeSong = song;
    decodedBuffer = null;
    btnPlayMain.disabled = true;
    songBanner.textContent = song.title;
    startStatus.textContent = 'Cargando audio...';

    try {
      const ctx = await ensureAudioCtx();
      let arrayBuffer;

      if (song.sourceType === 'local') {
        arrayBuffer = song.buffer.slice(0);
      } else {
        const res = await fetch(song.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        arrayBuffer = await res.arrayBuffer();
      }

      decodedBuffer = await ctx.decodeAudioData(arrayBuffer);
      btnPlayMain.disabled = false;
      startStatus.textContent = `Lista (${Math.round(decodedBuffer.duration)}s)`;
      return true;
    } catch (err) {
      console.error(err);
      if (!quietIfMissing) {
        startStatus.textContent = 'No se pudo decodificar esa canción.';
      } else {
        startStatus.textContent = 'Sube una canción o agrega tus MP3 en assets/songs/.';
      }
      return false;
    }
  }

  function renderSongsList() {
    const listEl = document.getElementById('songs-list');
    const combined = [
      ...DEFAULT_SONGS.map((s) => ({ ...s, sourceType: 'default' })),
      ...localSongs.map((s) => ({ ...s, sourceType: 'local' }))
    ];

    if (!combined.length) {
      listEl.innerHTML = `<div class="song-row"><div class="song-meta"><span class="song-title">Aún no hay canciones</span><span class="song-badge">Sube un .mp3/.wav/.ogg desde tu ordenador o agrega defaults en assets/songs/.</span></div></div>`;
      return;
    }

    listEl.innerHTML = '';
    for (const song of combined) {
      const row = document.createElement('div');
      row.className = `song-row ${activeSong?.id === song.id ? 'active' : ''}`;

      const badge = song.sourceType === 'default' ? 'Modelo' : 'Guardada en tu PC';
      row.innerHTML = `
        <div class="song-meta">
          <span class="song-title">${song.title}</span>
          <span class="song-badge">${badge}</span>
        </div>
        <div class="song-actions">
          <button class="btn primary-btn small-btn btn-pick">Elegir</button>
          ${song.sourceType === 'local' ? '<button class="btn secondary-btn small-btn btn-del">Borrar</button>' : ''}
        </div>
      `;

      row.querySelector('.btn-pick').addEventListener('click', async () => {
        const ok = await selectAndDecodeSong(song);
        if (ok) showScreen('start');
      });

      const delBtn = row.querySelector('.btn-del');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          await deleteLocalSong(song.id);
          localSongs = await getLocalSongs();
          if (activeSong?.id === song.id) {
            activeSong = null;
            decodedBuffer = null;
            btnPlayMain.disabled = true;
            songBanner.textContent = 'Ninguna';
          }
          renderSongsList();
        });
      }

      listEl.appendChild(row);
    }
  }

  function renderScoresList() {
    const listEl = document.getElementById('scores-list');
    const scores = getScores();

    if (!scores.length) {
      listEl.innerHTML = '<div class="score-row"><span class="song-badge">Aún no hay partidas registradas.</span></div>';
      return;
    }

    listEl.innerHTML = scores
      .slice(0, 15)
      .map((s, idx) => `
        <div class="score-row">
          <div class="song-meta">
            <span class="song-title">#${idx + 1} · ${s.songTitle}</span>
            <span class="song-badge">${s.difficulty.toUpperCase()} · ${s.accuracy}% · Max ${s.maxCombo}x · ${s.date}</span>
          </div>
          <strong>${Number(s.score).toLocaleString()}</strong>
        </div>
      `)
      .join('');
  }

  // Mascota
  const mascotImg = document.getElementById('mascot-media');
  const mascotFallback = document.getElementById('mascot-fallback');

  function applyMascot(src) {
    if (!src) return;
    mascotImg.src = src;
    mascotImg.style.display = 'block';
    mascotFallback.style.display = 'none';
  }

  function loadDefaultMascot() {
    const probe = new Image();
    probe.onload = () => applyMascot(DEFAULT_MASCOT_URL);
    probe.src = DEFAULT_MASCOT_URL;
  }

  const savedMascot = getMascotDataUrl();
  if (savedMascot) {
    applyMascot(savedMascot);
  } else {
    loadDefaultMascot();
  }

  document.getElementById('btn-reset-mascot').addEventListener('click', () => {
    clearMascotDataUrl();
    loadDefaultMascot();
  });

  document.getElementById('mascot-upload').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      applyMascot(dataUrl);
      saveMascotDataUrl(dataUrl);
    };
    reader.readAsDataURL(file);
  });

  // Subir canciones a IndexedDB
  document.getElementById('audio-upload').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    songsStatus.textContent = 'Guardando en tu ordenador...';

    let lastSaved = null;
    for (const file of files) {
      lastSaved = await saveLocalSong(file);
    }

    localSongs = await getLocalSongs();
    songsStatus.textContent = `Guardadas ${files.length} canción(es).`;
    renderSongsList();

    if (lastSaved) {
      await selectAndDecodeSong({ ...lastSaved, sourceType: 'local' });
    }
  });

  // Skins .osk y 4 imágenes por carril
  document.getElementById('osk-upload').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    skinStatus.textContent = 'Leyendo skin .osk...';
    try {
      const parsed = await parseOskFile(file);
      await game.setCustomSkin(parsed);
      document.getElementById('arrow-shape').value = 'custom';
      game.updateSettings({ arrowShape: 'custom' });
      persistCurrentSettings();
      skinStatus.textContent = `Skin cargada: ${parsed.name} (${parsed.summary})`;
    } catch (err) {
      skinStatus.textContent = err.message || 'No se pudo leer el .osk';
    }
  });

  document.getElementById('lane-skins-upload').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    if (!files.length) return;
    const dataUrls = await Promise.all(
      files.map(
        (file) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(file);
          })
      )
    );
    const skinObj = { name: 'Imágenes por carril', notes: dataUrls, receptors: dataUrls };
    await game.setCustomSkin(skinObj);
    document.getElementById('arrow-shape').value = 'custom';
    game.updateSettings({ arrowShape: 'custom' });
    persistCurrentSettings();
    skinStatus.textContent = `Cargadas ${files.length} imagen(es) de carril`;
  });

  document.getElementById('btn-clear-skin').addEventListener('click', async () => {
    clearSkinData();
    await game.setCustomSkin(null);
    document.getElementById('arrow-shape').value = 'arrow';
    game.updateSettings({ arrowShape: 'arrow' });
    persistCurrentSettings();
    skinStatus.textContent = 'Skin por defecto activa';
  });

  // Navegación
  document.getElementById('btn-open-songs').addEventListener('click', () => showScreen('songs'));
  document.getElementById('btn-open-scores').addEventListener('click', () => showScreen('scores'));
  document.getElementById('btn-open-scores-results').addEventListener('click', () => showScreen('scores'));
  document.getElementById('btn-open-settings').addEventListener('click', () => showScreen('settings'));
  document.getElementById('btn-back-menu').addEventListener('click', () => showScreen('start'));

  document.querySelectorAll('.btn-close-modal').forEach((btn) => {
    btn.addEventListener('click', () => showScreen('start'));
  });

  document.getElementById('btn-exit-game').addEventListener('click', () => {
    game.stop(false);
    showScreen('start');
  });

  // Jugar
  btnPlayMain.addEventListener('click', async () => {
    if (!decodedBuffer) return;
    const ctx = await ensureAudioCtx();
    const beatmap = AudioAnalyzer.generateBeatmap(decodedBuffer, difficulty);
    if (!beatmap.length) {
      startStatus.textContent = 'No se detectaron golpes. Cambia la dificultad.';
      return;
    }
    showScreen('game');
    game.start(ctx, decodedBuffer, beatmap);
  });

  // Remapeo + persistencia
  const customBg = document.getElementById('custom-bg');
  const gameDimmer = document.getElementById('game-dimmer');

  const persistCurrentSettings = () => {
    saveSettings({
      laneKeys: [...game.laneKeys],
      scrollSpeed: game.settings.scrollSpeed,
      scrollDirection: game.settings.scrollDirection,
      difficulty,
      arrowShape: game.settings.arrowShape,
      laneColors: [...game.settings.laneColors],
      bgColor: customBg.style.backgroundColor || '#0b0914',
      bgDim: Number(document.getElementById('bg-dim').value),
      bubbleColor: bubbles.color
    });
  };

  const arrowsLabel = ['←', '↓', '↑', '→'];
  const keybindButtons = document.querySelectorAll('.keybind-btn');
  let listeningLane = null;
  const formatKeyCode = (code) => code.replace(/^Key/, '').replace(/^Digit/, '');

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
      keybindButtons.forEach((b) => b.classList.remove('listening'));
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
      persistCurrentSettings();
    }
    listeningLane = null;
    keybindButtons.forEach((b) => b.classList.remove('listening'));
    refreshKeybindLabels();
  }, true);

  // Personalización
  document.getElementById('scroll-direction').addEventListener('change', (e) => {
    game.updateSettings({ scrollDirection: e.target.value });
    persistCurrentSettings();
  });

  document.getElementById('scroll-speed').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('val-speed').textContent = val;
    game.updateSettings({ scrollSpeed: val });
    persistCurrentSettings();
  });

  document.getElementById('difficulty-select').addEventListener('change', (e) => {
    difficulty = e.target.value;
    persistCurrentSettings();
  });

  document.getElementById('arrow-shape').addEventListener('change', (e) => {
    game.updateSettings({ arrowShape: e.target.value });
    persistCurrentSettings();
  });

  ['color-left', 'color-down', 'color-up', 'color-right'].forEach((id, index) => {
    document.getElementById(id).addEventListener('input', (e) => {
      const next = [...game.settings.laneColors];
      next[index] = e.target.value;
      game.updateSettings({ laneColors: next });
      persistCurrentSettings();
    });
  });

  document.getElementById('bg-color').addEventListener('input', (e) => {
    customBg.style.backgroundColor = e.target.value;
    persistCurrentSettings();
  });

  document.getElementById('bg-image-upload').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    customBg.style.backgroundImage = `url(${URL.createObjectURL(file)})`;
  });

  document.getElementById('btn-clear-bg').addEventListener('click', () => {
    customBg.style.backgroundImage = 'none';
  });

  document.getElementById('bg-dim').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('val-dim').textContent = val;
    gameDimmer.style.background = `rgba(0, 0, 0, ${val / 100})`;
    persistCurrentSettings();
  });

  document.getElementById('bubble-color').addEventListener('input', (e) => {
    bubbles.setColor(e.target.value);
    persistCurrentSettings();
  });

  // Restaurar skin y ajustes guardados
  const savedSkin = getSkinData();
  if (savedSkin) {
    await game.setCustomSkin(savedSkin);
    skinStatus.textContent = `Skin cargada: ${savedSkin.name || 'Personalizada'}`;
  }

  const savedSettings = getSettings();
  if (savedSettings) {
    if (Array.isArray(savedSettings.laneKeys) && savedSettings.laneKeys.length === 4) {
      game.setLaneKeys(savedSettings.laneKeys);
      refreshKeybindLabels();
    }
    if (savedSettings.scrollDirection) {
      game.updateSettings({ scrollDirection: savedSettings.scrollDirection });
      document.getElementById('scroll-direction').value = savedSettings.scrollDirection;
    }
    if (typeof savedSettings.scrollSpeed === 'number') {
      document.getElementById('scroll-speed').value = savedSettings.scrollSpeed;
      document.getElementById('val-speed').textContent = savedSettings.scrollSpeed;
      game.updateSettings({ scrollSpeed: savedSettings.scrollSpeed });
    }
    if (savedSettings.difficulty) {
      difficulty = savedSettings.difficulty;
      document.getElementById('difficulty-select').value = difficulty;
    }
    if (savedSettings.arrowShape) {
      game.updateSettings({ arrowShape: savedSettings.arrowShape });
      document.getElementById('arrow-shape').value = savedSettings.arrowShape;
    }
    if (Array.isArray(savedSettings.laneColors) && savedSettings.laneColors.length === 4) {
      game.updateSettings({ laneColors: savedSettings.laneColors });
      ['color-left', 'color-down', 'color-up', 'color-right'].forEach((id, i) => {
        if (savedSettings.laneColors[i]) document.getElementById(id).value = savedSettings.laneColors[i];
      });
    }
    if (savedSettings.bgColor) {
      customBg.style.backgroundColor = savedSettings.bgColor;
      document.getElementById('bg-color').value = savedSettings.bgColor;
    }
    if (typeof savedSettings.bgDim === 'number') {
      document.getElementById('bg-dim').value = savedSettings.bgDim;
      document.getElementById('val-dim').textContent = savedSettings.bgDim;
      gameDimmer.style.background = `rgba(0, 0, 0, ${savedSettings.bgDim / 100})`;
    }
    const bubbleCol =
      !savedSettings.bubbleColor || savedSettings.bubbleColor.toLowerCase() === '#ff4fd8'
        ? TITLE_NEON_PINK
        : savedSettings.bubbleColor;
    bubbles.setColor(bubbleCol);
    document.getElementById('bubble-color').value = bubbleCol;
  } else {
    bubbles.setColor(TITLE_NEON_PINK);
    document.getElementById('bubble-color').value = TITLE_NEON_PINK;
  }

  // Carga inicial
  localSongs = await getLocalSongs();
  let loadedDefault = false;
  for (const song of DEFAULT_SONGS) {
    loadedDefault = await selectAndDecodeSong({ ...song, sourceType: 'default' }, { quietIfMissing: true });
    if (loadedDefault) break;
  }
  if (!loadedDefault && localSongs.length > 0) {
    await selectAndDecodeSong({ ...localSongs[0], sourceType: 'local' }, { quietIfMissing: true });
  }
});
