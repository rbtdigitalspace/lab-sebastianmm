const DB_NAME = 'pulseflow_library_v1';
const STORE_SONGS = 'songs';
const SCORES_KEY = 'pulseflow_scores_v1';
const MASCOT_KEY = 'pulseflow_mascot_dataurl';
const SETTINGS_KEY = 'pulseflow_settings_v1';
const SKIN_KEY = 'pulseflow_skin_v1';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SONGS)) {
        db.createObjectStore(STORE_SONGS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalSong(file) {
  const db = await openDB();
  const buffer = await file.arrayBuffer();
  const song = {
    id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: file.name.replace(/\.[^/.]+$/, ''),
    mimeType: file.type || 'audio/mpeg',
    buffer,
    createdAt: Date.now()
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SONGS, 'readwrite');
    tx.objectStore(STORE_SONGS).put(song);
    tx.oncomplete = () => resolve(song);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalSongs() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SONGS, 'readonly');
    const req = tx.objectStore(STORE_SONGS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteLocalSong(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SONGS, 'readwrite');
    tx.objectStore(STORE_SONGS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function saveScoreEntry(entry) {
  const all = getScores();
  all.push({ ...entry, date: new Date().toLocaleDateString('es-PE') });
  all.sort((a, b) => b.score - a.score);
  localStorage.setItem(SCORES_KEY, JSON.stringify(all.slice(0, 60)));
}

export function getScores() {
  try {
    return JSON.parse(localStorage.getItem(SCORES_KEY) || '[]');
  } catch {
    return [];
  }
}

export function saveMascotDataUrl(dataUrl) {
  try {
    localStorage.setItem(MASCOT_KEY, dataUrl);
  } catch {}
}

export function getMascotDataUrl() {
  return localStorage.getItem(MASCOT_KEY);
}

export function clearMascotDataUrl() {
  localStorage.removeItem(MASCOT_KEY);
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

export function getSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
  } catch {
    return null;
  }
}

export function saveSkinData(skin) {
  try {
    localStorage.setItem(SKIN_KEY, JSON.stringify(skin));
  } catch {}
}

export function getSkinData() {
  try {
    return JSON.parse(localStorage.getItem(SKIN_KEY) || 'null');
  } catch {
    return null;
  }
}

export function clearSkinData() {
  localStorage.removeItem(SKIN_KEY);
}
