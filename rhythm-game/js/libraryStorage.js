const SKIN_KEY = 'pulseflow_skin_v1';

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
