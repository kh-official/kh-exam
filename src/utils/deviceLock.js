/**
 * KH EXAM V6.0.3 — Ultra-Eco Persistent Device Identity & Anti-Duplicate Helper
 * Stores a stable random deviceId across localStorage + Cookie + IndexedDB (0 KB Egress).
 */
const DEV_KEY = 'kh_exam_device_id_v1';
const IDB_NAME = 'kh_exam_meta_db';
const IDB_STORE = 'kv';

function genDeviceId() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `khdev_${hex}`;
  }
  return `khdev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function readCookie(name) {
  try {
    if (typeof document === 'undefined') return '';
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : '';
  } catch {
    return '';
  }
}

function writeCookie(name, val) {
  try {
    if (typeof document === 'undefined') return;
    document.cookie = `${name}=${encodeURIComponent(val)}; max-age=63072000; path=/; SameSite=Lax`;
  } catch {}
}

function readIdb(key) {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve('');
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onerror = () => resolve('');
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(key);
          getReq.onsuccess = () => resolve(String(getReq.result || ''));
          getReq.onerror = () => resolve('');
        } catch {
          resolve('');
        }
      };
    } catch {
      resolve('');
    }
  });
}

function writeIdb(key, val) {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
      } catch {}
    };
  } catch {}
}

export async function getOrCreateDeviceId() {
  let id = '';
  try { id = localStorage.getItem(DEV_KEY) || ''; } catch {}
  if (!id) id = readCookie(DEV_KEY);
  if (!id) id = await readIdb(DEV_KEY);
  if (!id || !id.startsWith('khdev_')) id = genDeviceId();

  // Mirror across all 3 stores so clearing localStorage alone cannot bypass device lock
  try { localStorage.setItem(DEV_KEY, id); } catch {}
  writeCookie(DEV_KEY, id);
  writeIdb(DEV_KEY, id);
  return id;
}

export function maskUsernameHint(username) {
  const s = String(username || '').trim();
  if (!s) return '•••';
  if (s.length <= 3) return `${s[0]}••`;
  return `${s.slice(0, 3)}•••${s.length >= 6 ? s.slice(-1) : ''}`;
}

export function findExistingDeviceAccount(usersMap = {}, deviceId = '') {
  const cleanId = String(deviceId || '').trim();
  if (!cleanId || !usersMap || typeof usersMap !== 'object') return null;
  const list = Object.values(usersMap);
  return list.find((u) => u && u.role === 'student' && u.deviceId && u.deviceId === cleanId) || null;
}
