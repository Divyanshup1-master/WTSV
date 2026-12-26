/**
 * Stage 3 Google Drive Index Bootstrapper & Service Worker Token Sync.
 *
 * Uses a 4-call bootstrap flow:
 *   1. Iterative parent-scoped `files.list` for path segments (e.g. root -> Archives -> whatsapp_archive -> index),
 *      caching the resolved indexFolderId in IndexedDB `meta`.
 *   2. 1 `files.list` inside cached indexFolderId to locate `index_files_map.json` + `manifest.json`.
 *   3. Downloads `index_files_map.json` so every shard/bundle/thumb fetches directly via `files/{id}?alt=media`.
 */

import { db } from './db';

export interface DriveFileRef {
  id: string;
  size?: number;
}

export async function pushDriveTokenToServiceWorker(
  token: string,
  expiresAt: number,
): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const payload = { type: 'SET_DRIVE_TOKEN', token, expiresAt };
  navigator.serviceWorker.controller?.postMessage(payload);
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage(payload);
  } catch {
    // Non-fatal in dev contexts without SW
  }
}

export async function clearDriveTokenInServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const payload = { type: 'CLEAR_DRIVE_TOKEN' };
  navigator.serviceWorker.controller?.postMessage(payload);
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage(payload);
  } catch {
    // Ignore
  }
}

async function driveJsonFetch<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    mode: 'cors',
    credentials: 'omit',
  });
  if (!res.ok) {
    throw new Error(`Drive API error ${res.status} on ${url}`);
  }
  return (await res.json()) as T;
}

export async function resolveDriveFolderByPath(
  token: string,
  folderPath: string,
): Promise<string> {
  const segments = folderPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  let parentId = 'root';
  for (const name of segments) {
    const safe = name.replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `'${parentId}' in parents and name = '${safe}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    );
    const data = await driveJsonFetch<{ files?: { id: string; name: string }[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10`,
      token,
    );
    const hit = data.files?.[0];
    if (!hit?.id) {
      throw new Error(`Drive folder segment not found: '${name}' inside '${folderPath}'`);
    }
    parentId = hit.id;
  }
  return parentId;
}

export async function bootstrapDriveIndexSource(
  token: string,
  folderPathOrId: string,
): Promise<{
  kind: 'drive';
  token: string;
  indexFolderId: string;
  fileMap: Record<string, DriveFileRef>;
}> {
  const cleanTarget = folderPathOrId.trim().replace(/^\/+|\/+$/g, '');
  const looksLikeDriveId = !cleanTarget.includes('/') && /^[a-zA-Z0-9_-]{18,}$/.test(cleanTarget);

  const cachedPath = (await db.meta.get('driveIndexPath'))?.value as string | undefined;
  let indexFolderId = (await db.meta.get('driveIndexFolderId'))?.value as string | undefined;

  if (looksLikeDriveId) {
    indexFolderId = cleanTarget;
  } else if (!indexFolderId || cachedPath !== cleanTarget) {
    indexFolderId = await resolveDriveFolderByPath(token, cleanTarget);
    await db.meta.put({ key: 'driveIndexPath', value: cleanTarget });
    await db.meta.put({ key: 'driveIndexFolderId', value: indexFolderId });
  }

  // Single files.list inside indexFolderId for bootstrap files
  const q = encodeURIComponent(
    `'${indexFolderId}' in parents and (name = 'manifest.json' or name = 'index_files_map.json') and trashed = false`,
  );
  const rootFiles = await driveJsonFetch<{ files?: { id: string; name: string }[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10`,
    token,
  );

  const rootByName: Record<string, DriveFileRef> = {};
  for (const f of rootFiles.files || []) {
    rootByName[f.name] = { id: f.id };
  }
  if (!rootByName['manifest.json']) {
    throw new Error(`manifest.json not found in Drive index folder (${indexFolderId}).`);
  }

  let fileMap: Record<string, DriveFileRef> = { ...rootByName };
  if (rootByName['index_files_map.json']) {
    const remoteMap = await driveJsonFetch<Record<string, DriveFileRef>>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rootByName['index_files_map.json'].id)}?alt=media`,
      token,
    );
    fileMap = { ...remoteMap, ...rootByName };
  }

  return { kind: 'drive', token, indexFolderId, fileMap };
}
