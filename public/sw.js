/*
 * WhatsApp Vault Viewer Service Worker (Stage 3 Drive Streaming + Idle-Safe Auth)
 * Strictly scoped to self.registration.scope (import.meta.env.BASE_URL), so it works
 * identically on localhost:4174 AND https://<user>.github.io/<repo>/ subpaths.
 *
 * Critical reliability design:
 *  - Persists { token, expiresAt } into IndexedDB (`wa_sw_auth_v1`), NOT just top-level JS vars,
 *    so Chromium's ~30s idle Service Worker termination never wipes the Drive token mid-reading.
 *  - Forwards `event.request.signal` so rapid <video> timeline scrubbing aborts old Range streams.
 *  - Returns upstream Drive `Response` untouched for videos (`206 Partial Content` passthrough),
 *    cloning headers ONLY for `.opus` voice notes to fix Drive's `application/octet-stream` MIME.
 */

const AUTH_DB_NAME = 'wa_sw_auth_v1';
const AUTH_STORE = 'tokens';
const AUTH_KEY = 'drive';

let driveToken = null;
let tokenExpiresAt = 0;

function openAuthDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUTH_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUTH_STORE)) {
        db.createObjectStore(AUTH_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveTokenToIdb(token, expiresAt) {
  const db = await openAuthDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUTH_STORE, 'readwrite');
    const store = tx.objectStore(AUTH_STORE);
    if (!token) {
      store.delete(AUTH_KEY);
    } else {
      store.put({ token, expiresAt: Number(expiresAt || 0) }, AUTH_KEY);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function readTokenFromIdb() {
  try {
    const db = await openAuthDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(AUTH_STORE, 'readonly');
      const req = tx.objectStore(AUTH_STORE).get(AUTH_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(req.result || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

async function getValidDriveAuth() {
  if (!driveToken) {
    const saved = await readTokenFromIdb();
    if (saved && saved.token) {
      driveToken = saved.token;
      tokenExpiresAt = Number(saved.expiresAt || 0);
    }
  }
  if (!driveToken || (tokenExpiresAt && Date.now() >= tokenExpiresAt)) {
    return null;
  }
  return driveToken;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SET_DRIVE_TOKEN') {
    driveToken = data.token || null;
    tokenExpiresAt = Number(data.expiresAt || 0);
    event.waitUntil(saveTokenToIdb(driveToken, tokenExpiresAt));
  } else if (data.type === 'CLEAR_DRIVE_TOKEN') {
    driveToken = null;
    tokenExpiresAt = 0;
    event.waitUntil(saveTokenToIdb(null, 0));
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const scopeUrl = new URL(self.registration.scope);
  const drivePrefix = `${scopeUrl.pathname.replace(/\/$/, '')}/drive-media/`;

  if (!url.pathname.startsWith(drivePrefix)) {
    return;
  }

  const fileId = decodeURIComponent(url.pathname.slice(drivePrefix.length).split('?')[0]);
  if (!fileId) return;

  event.respondWith(handleDriveStream(event.request, fileId, url.searchParams));
});

async function handleDriveStream(request, fileId, searchParams) {
  const token = await getValidDriveAuth();
  if (!token) {
    return new Response(JSON.stringify({ error: 'DRIVE_TOKEN_EXPIRED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const headers = new Headers();
  headers.set('Authorization', `Bearer ${token}`);
  const range = request.headers.get('Range');
  if (range) {
    headers.set('Range', range);
  }

  const driveRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      method: 'GET',
      headers,
      mode: 'cors',
      credentials: 'omit',
      signal: request.signal,
    },
  );

  if (driveRes.status === 401) {
    driveToken = null;
    tokenExpiresAt = 0;
    await saveTokenToIdb(null, 0).catch(() => {});
  }

  const ext = (searchParams.get('ext') || '').toLowerCase();
  if (ext === 'opus' || ext === '.opus') {
    const outHeaders = new Headers(driveRes.headers);
    outHeaders.set('Content-Type', 'audio/ogg; codecs=opus');
    return new Response(driveRes.body, {
      status: driveRes.status,
      statusText: driveRes.statusText,
      headers: outHeaders,
    });
  }

  // Return upstream Drive Response directly (preserves 206 Partial Content, Content-Range, Content-Length untouched; never stored in CacheStorage)
  return driveRes;
}
