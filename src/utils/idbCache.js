// KH EXAM V6.0.7 — Titanium IndexedDB Cache (Zero 5MB localStorage Quota Errors Forever)
// Uses native Structured Clone in IndexedDB (hundreds of MB capacity on Android/iOS/Desktop)
// with graceful timeout & private-mode fallback.

const IDB_NAME = 'kh_exam_cache_v607';
const IDB_STORE = 'kv';
const IDB_TIMEOUT_MS = 4000;

let _dbPromise = null;

function openCacheDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        if (!val) _dbPromise = null;
        resolve(val);
      }
    };
    const timer = setTimeout(() => done(null), IDB_TIMEOUT_MS);
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        } catch {}
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch {}
          _dbPromise = null;
        };
        done(db);
      };
      req.onerror = () => { clearTimeout(timer); done(null); };
      req.onblocked = () => { clearTimeout(timer); done(null); };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
  return _dbPromise;
}

export async function idbGet(key) {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    const timer = setTimeout(() => done(null), IDB_TIMEOUT_MS);
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => { clearTimeout(timer); done(req.result ?? null); };
      req.onerror = () => { clearTimeout(timer); done(null); };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
}

export async function idbSet(key, value) {
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
    const timer = setTimeout(() => done(false), IDB_TIMEOUT_MS);
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => { clearTimeout(timer); done(true); };
      tx.onerror = () => { clearTimeout(timer); done(false); };
      tx.onabort = () => { clearTimeout(timer); done(false); };
    } catch {
      clearTimeout(timer);
      done(false);
    }
  });
}

export async function idbDel(key) {
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
    const timer = setTimeout(() => done(false), IDB_TIMEOUT_MS);
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => { clearTimeout(timer); done(true); };
      tx.onerror = () => { clearTimeout(timer); done(false); };
      tx.onabort = () => { clearTimeout(timer); done(false); };
    } catch {
      clearTimeout(timer);
      done(false);
    }
  });
}
