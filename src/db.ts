import Dexie, { type Table } from 'dexie';
import type {
  CallLogItem,
  ChatMessage,
  ChatSummary,
  Manifest,
  MediaIndexItem,
  MediaMeta,
  MediaShardRef,
  SearchEntry,
  VaultStatsSummary,
} from './types';
import type { DriveFileRef } from './drive';

export interface StoredShard {
  id: string;
  chatId: number;
  sha256: string;
  messages: ChatMessage[];
}

export interface StoredMediaShard {
  id: string;
  chatId: number;
  sha256: string;
  items: MediaIndexItem[];
}

export interface StoredThumb {
  path: string;
  data: string;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

class WhatsAppVaultDB extends Dexie {
  chats!: Table<ChatSummary, number>;
  shards!: Table<StoredShard, string>;
  mediaShards!: Table<StoredMediaShard, string>;
  searchItems!: Table<SearchEntry, number>;
  thumbs!: Table<StoredThumb, string>;
  meta!: Table<MetaRecord, string>;

  constructor() {
    super('wa_archive_vault_v1');
    this.version(1).stores({
      chats: 'chatId, sortTs, isHidden, isArchived, isGroup, name',
      shards: 'id, chatId',
      searchItems: 'id, c, t',
      meta: 'key',
    });
    this.version(2).stores({
      chats: 'chatId, sortTs, isHidden, isArchived, isGroup, name',
      shards: 'id, chatId',
      searchItems: 'id, c, t',
      thumbs: 'path',
      meta: 'key',
    });
    this.version(3).stores({
      chats: 'chatId, sortTs, isHidden, isArchived, isGroup, name',
      shards: 'id, chatId',
      mediaShards: 'id, chatId',
      searchItems: 'id, c, t',
      thumbs: 'path',
      meta: 'key',
    });
  }
}

export const db = new WhatsAppVaultDB();

export type DataSource =
  | { kind: 'local-http'; baseUrl: string }
  | { kind: 'directory'; files: Map<string, File>; indexPrefix?: string }
  | { kind: 'drive'; token: string; indexFolderId: string; fileMap: Record<string, DriveFileRef> };

export type WallpaperTheme = 'pattern' | 'midnight' | 'amoled';

export interface PinnedMsgRef {
  id: number;
  ts: number;
  preview: string;
  f?: boolean; // true = sent by you (align RIGHT), false = received (align LEFT)
  s?: string; // sender display name (for groups / received)
  t?: number; // WhatsApp message type (1=photo, 2=voice, 3=video, 9=doc, 13=gif, etc.)
  m?: MediaMeta; // optional media metadata so pinned photos/videos render thumbnails
}

export async function readSourceJson<T>(source: DataSource, relPath: string): Promise<T> {
  const clean = relPath.replace(/^\/+/, '');
  if (source.kind === 'local-http') {
    const res = await fetch(`${source.baseUrl}/${clean}`);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${clean} (${res.status})`);
    }
    return (await res.json()) as T;
  }
  if (source.kind === 'drive') {
    const ref = source.fileMap[clean];
    if (!ref?.id) {
      throw new Error(`Drive file missing from index_files_map.json: ${clean}`);
    }
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ref.id)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${source.token}` },
        mode: 'cors',
        credentials: 'omit',
      },
    );
    if (!res.ok) {
      throw new Error(`Drive API error ${res.status} fetching ${clean}`);
    }
    return (await res.json()) as T;
  }
  const pref = source.indexPrefix || '';
  const file = source.files.get(`${pref}${clean}`) || source.files.get(clean);
  if (!file) {
    throw new Error(`File missing from selected folder: ${clean}`);
  }
  return JSON.parse(await file.text()) as T;
}

export async function detectLocalDevSource(): Promise<DataSource | null> {
  try {
    const res = await fetch('./local-index/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        return { kind: 'local-http', baseUrl: './local-index' };
      }
    }
  } catch {
    // Not running against local-index middleware (e.g. GitHub Pages)
  }
  return null;
}

export async function syncCatalogToIndexedDB(
  source: DataSource,
  onProgress?: (msg: string) => void,
): Promise<{ manifest: Manifest; chats: ChatSummary[] }> {
  onProgress?.('Reading manifest.json...');
  const manifest = await readSourceJson<Manifest>(source, 'manifest.json');
  const prevSha = (await db.meta.get('chatsSha256'))?.value as string | undefined;

  if (prevSha === manifest.chatsSha256 && (await db.chats.count()) === manifest.totalChats) {
    onProgress?.('Loaded cached catalog from IndexedDB');
    const cached = await db.chats.orderBy('sortTs').reverse().toArray();
    await db.meta.put({ key: 'manifest', value: manifest });
    return { manifest, chats: cached };
  }

  onProgress?.(`Loading ${manifest.totalChats.toLocaleString()} chats...`);
  const chats = await readSourceJson<ChatSummary[]>(source, manifest.chatsFile);

  onProgress?.('Saving chat catalog to IndexedDB...');
  await db.transaction('rw', db.chats, db.meta, async () => {
    await db.chats.clear();
    for (let i = 0; i < chats.length; i += 1000) {
      await db.chats.bulkPut(chats.slice(i, i + 1000));
    }
    await db.meta.put({ key: 'manifest', value: manifest });
    await db.meta.put({ key: 'chatsSha256', value: manifest.chatsSha256 });
  });

  return { manifest, chats };
}

export async function loadCallsList(
  manifest: Manifest,
  source: DataSource | null,
): Promise<CallLogItem[]> {
  if (!manifest.callsFile) return [];
  const cached = (await db.meta.get('callsCache'))?.value as
    | { sha: string; items: CallLogItem[] }
    | undefined;
  if (cached && cached.sha === manifest.callsSha256) {
    return cached.items;
  }
  if (!source) return cached?.items ?? [];
  const items = await readSourceJson<CallLogItem[]>(source, manifest.callsFile);
  await db.meta.put({
    key: 'callsCache',
    value: { sha: manifest.callsSha256 || '', items },
  });
  return items;
}

export async function loadStatsSummary(
  manifest: Manifest,
  source: DataSource | null,
): Promise<VaultStatsSummary | null> {
  const file = manifest.statsFile || 'stats_summary.json';
  const cached = (await db.meta.get('statsCache'))?.value as
    | { sha: string; summary: VaultStatsSummary }
    | undefined;
  if (cached && (!manifest.statsSha256 || cached.sha === manifest.statsSha256)) {
    return cached.summary;
  }
  if (!source) return cached?.summary ?? null;
  try {
    const summary = await readSourceJson<VaultStatsSummary>(source, file);
    await db.meta.put({
      key: 'statsCache',
      value: { sha: manifest.statsSha256 || '', summary },
    });
    return summary;
  } catch {
    return cached?.summary ?? null;
  }
}

export async function searchOnThisDay(
  month0To11: number,
  day1To31: number,
  limitPerYear = 8,
): Promise<{ year: number; items: SearchEntry[] }[]> {
  const byYear = new Map<number, SearchEntry[]>();
  await db.searchItems.orderBy('t').reverse().each((item) => {
    const d = new Date(item.t);
    if (d.getMonth() === month0To11 && d.getDate() === day1To31) {
      const y = d.getFullYear();
      const bucket = byYear.get(y);
      if (!bucket) {
        byYear.set(y, [item]);
      } else if (bucket.length < limitPerYear) {
        bucket.push(item);
      }
    }
  });
  return Array.from(byYear.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({ year, items }));
}

const bundleInFlight = new Map<string, Promise<Record<string, ChatMessage[]>>>();
const mediaBundleInFlight = new Map<string, Promise<Record<string, MediaIndexItem[]>>>();
const thumbMemCache = new Map<string, string>();
let thumbIndexMap: Record<string, number> | null = null;
const thumbPackInFlight = new Map<string, Promise<void>>();
const loadedThumbPacksSet = new Set<string>();
let thumbVersion = 0;
const thumbListeners = new Set<() => void>();
const directoryBlobUrlCache = new Map<string, string>();
let driveMediaStreamingEnabled = false;

function notifyThumbListeners(): void {
  thumbVersion += 1;
  for (const cb of thumbListeners) {
    cb();
  }
}

export function subscribeThumbCache(listener: () => void): () => void {
  thumbListeners.add(listener);
  return () => {
    thumbListeners.delete(listener);
  };
}

export function getThumbCacheVersion(): number {
  return thumbVersion;
}

export function setDriveMediaStreamingEnabled(enabled: boolean): void {
  driveMediaStreamingEnabled = enabled;
}

export function getCachedThumb(mediaPath?: string | null): string | undefined {
  if (!mediaPath) return undefined;
  return (
    thumbMemCache.get(mediaPath) ??
    thumbMemCache.get(mediaPath.startsWith('Media/') ? mediaPath.slice(6) : `Media/${mediaPath}`)
  );
}

export async function loadThumbIndex(
  manifest: Manifest,
  source: DataSource | null,
): Promise<void> {
  const file = manifest.thumbIndexFile;
  if (!file) return;
  const cached = (await db.meta.get('thumbIndexCache'))?.value as
    | { sha: string; map: Record<string, number> }
    | undefined;
  if (cached && (!manifest.thumbIndexSha256 || cached.sha === manifest.thumbIndexSha256)) {
    thumbIndexMap = cached.map;
    notifyThumbListeners();
    return;
  }
  if (!source) {
    if (cached?.map) {
      thumbIndexMap = cached.map;
      notifyThumbListeners();
    }
    return;
  }
  try {
    const map = await readSourceJson<Record<string, number>>(source, file);
    if (cached?.map && manifest.thumbPacks?.length) {
      const changedPacks = new Set<string>();
      for (const [mpath, idx] of Object.entries(map)) {
        if (cached.map[mpath] !== idx) {
          const pRel = manifest.thumbPacks[idx];
          if (pRel) changedPacks.add(pRel);
        }
      }
      if (changedPacks.size > 0) {
        const synced = new Set<string>(
          ((await db.meta.get('syncedThumbPacks'))?.value as string[] | undefined) ?? [],
        );
        for (const pRel of changedPacks) {
          loadedThumbPacksSet.delete(pRel);
          synced.delete(pRel);
        }
        await db.meta.put({ key: 'syncedThumbPacks', value: Array.from(synced) });
      }
    }
    thumbIndexMap = map;
    await db.meta.put({
      key: 'thumbIndexCache',
      value: { sha: manifest.thumbIndexSha256 || '', map },
    });
    notifyThumbListeners();
  } catch {
    if (cached?.map) thumbIndexMap = cached.map;
  }
}

export function requestThumbForPath(
  mediaPath: string | null | undefined,
  manifest: Manifest | null,
  source: DataSource | null,
): void {
  if (!mediaPath || !manifest?.thumbPacks?.length || !source) return;
  if (getCachedThumb(mediaPath)) return;
  if (!thumbIndexMap) return;

  const altPath = mediaPath.startsWith('Media/') ? mediaPath.slice(6) : `Media/${mediaPath}`;
  const packIdx = thumbIndexMap[mediaPath] ?? thumbIndexMap[altPath];
  if (packIdx === undefined || packIdx < 0 || packIdx >= manifest.thumbPacks.length) return;

  const packRel = manifest.thumbPacks[packIdx];
  if (!packRel || loadedThumbPacksSet.has(packRel) || thumbPackInFlight.has(packRel)) return;

  const p = loadThumbPackByIndex(source, packRel)
    .then(async () => {
      loadedThumbPacksSet.add(packRel);
      const synced = new Set<string>(
        ((await db.meta.get('syncedThumbPacks'))?.value as string[] | undefined) ?? [],
      );
      if (!synced.has(packRel)) {
        synced.add(packRel);
        await db.meta.put({ key: 'syncedThumbPacks', value: Array.from(synced) });
      }
    })
    .finally(() => {
      thumbPackInFlight.delete(packRel);
    });
  thumbPackInFlight.set(packRel, p);
}

export async function loadThumbPackByIndex(source: DataSource | null, packRelPath: string): Promise<void> {
  if (!source) return;
  try {
    const map = await readSourceJson<Record<string, string>>(source, packRelPath);
    const rows: StoredThumb[] = [];
    for (const [p, data] of Object.entries(map)) {
      thumbMemCache.set(p, data);
      rows.push({ path: p, data });
    }
    if (rows.length > 0) {
      await db.thumbs.bulkPut(rows);
      notifyThumbListeners();
    }
  } catch {
    // Ignore optional missing thumb pack
  }
}

export async function hydrateThumbsFromIndexedDB(): Promise<number> {
  const all = await db.thumbs.toArray();
  for (const r of all) {
    thumbMemCache.set(r.path, r.data);
  }
  const idxRec = (await db.meta.get('thumbIndexCache'))?.value as
    | { sha: string; map: Record<string, number> }
    | undefined;
  if (idxRec?.map) {
    thumbIndexMap = idxRec.map;
  }
  const synced = (await db.meta.get('syncedThumbPacks'))?.value as string[] | undefined;
  if (Array.isArray(synced)) {
    for (const p of synced) loadedThumbPacksSet.add(p);
  }
  if (all.length > 0) notifyThumbListeners();
  return thumbMemCache.size;
}

export async function getStorageQuotaInfo(): Promise<{ usedMb: number; quotaMb: number } | null> {
  if (!navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    return {
      usedMb: Math.round((est.usage || 0) / (1024 * 1024)),
      quotaMb: Math.round((est.quota || 0) / (1024 * 1024)),
    };
  } catch {
    return null;
  }
}

export async function getSyncedThumbPackCount(): Promise<number> {
  const synced = (await db.meta.get('syncedThumbPacks'))?.value as string[] | undefined;
  return synced?.length ?? 0;
}

export async function syncAllThumbPacks(
  manifest: Manifest,
  source: DataSource,
  options?: {
    maxPacks?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<number> {
  const packs = manifest.thumbPacks || [];
  const maxPacks = options?.maxPacks ?? 8;
  const targetPacks = Number.isFinite(maxPacks) ? packs.slice(0, maxPacks) : packs;
  const synced = new Set<string>(
    ((await db.meta.get('syncedThumbPacks'))?.value as string[] | undefined) ?? [],
  );
  await hydrateThumbsFromIndexedDB();

  for (let i = 0; i < targetPacks.length; i++) {
    const p = targetPacks[i];
    if (!synced.has(p)) {
      await loadThumbPackByIndex(source, p);
      synced.add(p);
      await db.meta.put({ key: 'syncedThumbPacks', value: Array.from(synced) });
    }
    options?.onProgress?.(i + 1, targetPacks.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return thumbMemCache.size;
}

export function resolveDirectMediaUrl(
  source: DataSource | null,
  media: MediaMeta | undefined,
): string | null {
  if (!media) return null;
  if (source?.kind === 'local-http' && media.path) {
    const norm = media.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (norm.startsWith('_extras/')) {
      const encoded = norm
        .slice('_extras/'.length)
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      return `./local-extras/${encoded}`;
    }
    const encoded = norm
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return `./local-media/${encoded}`;
  }
  if (source?.kind === 'directory' && media.path) {
    const norm = media.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const hit = directoryBlobUrlCache.get(norm);
    if (hit) return hit;
    const file =
      source.files.get(norm) ||
      source.files.get(norm.replace(/^Media\//, '')) ||
      source.files.get(`pwa_index/${norm}`);
    if (file) {
      const url = URL.createObjectURL(file);
      directoryBlobUrlCache.set(norm, url);
      return url;
    }
  }
  if (driveMediaStreamingEnabled && media.driveId) {
    const ext = media.path?.split('.').pop()?.toLowerCase() || '';
    const base = import.meta.env.BASE_URL || './';
    return `${base}drive-media/${encodeURIComponent(media.driveId)}?ext=${encodeURIComponent(ext)}`;
  }
  return null;
}

export async function loadShard(
  chatId: number,
  shardId: string,
  shardFile: string,
  sha256: string,
  source: DataSource | null,
  bundleKey?: string,
): Promise<ChatMessage[]> {
  const cached = await db.shards.get(shardId);
  if (cached && (!sha256 || cached.sha256 === sha256)) {
    return cached.messages;
  }
  if (!source) {
    throw new Error('Shard not cached locally yet. Reconnect your index folder or server.');
  }

  if (bundleKey) {
    let inflight = bundleInFlight.get(shardFile);
    if (!inflight) {
      inflight = readSourceJson<Record<string, ChatMessage[]>>(source, shardFile);
      bundleInFlight.set(shardFile, inflight);
    }
    try {
      const bundle = await inflight;
      const toStore: StoredShard[] = Object.entries(bundle).map(([cidStr, msgs]) => ({
        id: `chat_${cidStr}_0000`,
        chatId: Number(cidStr),
        sha256,
        messages: msgs,
      }));
      if (toStore.length > 0) {
        await db.shards.bulkPut(toStore);
      }
      return bundle[bundleKey] ?? [];
    } finally {
      bundleInFlight.delete(shardFile);
    }
  }

  const messages = await readSourceJson<ChatMessage[]>(source, shardFile);
  await db.shards.put({ id: shardId, chatId, sha256, messages });
  return messages;
}

export async function loadMediaShard(
  chatId: number,
  ref: MediaShardRef,
  source: DataSource | null,
): Promise<MediaIndexItem[]> {
  const cached = await db.mediaShards.get(ref.id);
  if (cached && (!ref.sha256 || cached.sha256 === ref.sha256)) {
    return cached.items;
  }
  if (!source) {
    throw new Error('Media shard not cached locally yet.');
  }

  if (ref.bundleKey) {
    let inflight = mediaBundleInFlight.get(ref.file);
    if (!inflight) {
      inflight = readSourceJson<Record<string, MediaIndexItem[]>>(source, ref.file);
      mediaBundleInFlight.set(ref.file, inflight);
    }
    try {
      const bundle = await inflight;
      const toStore: StoredMediaShard[] = Object.entries(bundle).map(([cidStr, items]) => ({
        id: `m_${cidStr}_0000`,
        chatId: Number(cidStr),
        sha256: ref.sha256,
        items,
      }));
      if (toStore.length > 0) {
        await db.mediaShards.bulkPut(toStore);
      }
      return bundle[ref.bundleKey] ?? [];
    } finally {
      mediaBundleInFlight.delete(ref.file);
    }
  }

  const items = await readSourceJson<MediaIndexItem[]>(source, ref.file);
  await db.mediaShards.put({ id: ref.id, chatId, sha256: ref.sha256, items });
  return items;
}

export async function syncSearchIndexToIndexedDB(
  manifest: Manifest,
  source: DataSource,
  onProgress: (doneShards: number, totalShards: number, totalIndexed: number) => void,
  signal?: AbortSignal,
): Promise<number> {
  const total = manifest.searchShards.length;
  const searchSig = manifest.searchShards.map((s) => `${s.id}:${s.sha256}`).join('|');
  const prevSig = (await db.meta.get('searchShardsSig'))?.value as string | undefined;
  let syncedSet = new Set<string>(
    ((await db.meta.get('syncedSearchShards'))?.value as string[] | undefined) ?? [],
  );
  if (prevSig && prevSig !== searchSig && syncedSet.size > 0) {
    const oldTokens = new Set(prevSig.split('|'));
    const curTokens = new Set(searchSig.split('|'));
    const hasRemovedShard = Array.from(oldTokens).some((t) => !curTokens.has(t));
    if (hasRemovedShard) {
      await db.searchItems.clear();
      syncedSet = new Set<string>();
      await db.meta.put({ key: 'syncedSearchShards', value: [] });
    }
  }
  await db.meta.put({ key: 'searchShardsSig', value: searchSig });
  let indexedCount = await db.searchItems.count();

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) break;
    const sh = manifest.searchShards[i];
    const token = `${sh.id}:${sh.sha256}`;
    if (syncedSet.has(token)) {
      onProgress(i + 1, total, indexedCount);
      continue;
    }

    const items = await readSourceJson<SearchEntry[]>(source, sh.file);
    for (let j = 0; j < items.length; j += 2500) {
      if (signal?.aborted) break;
      await db.searchItems.bulkPut(items.slice(j, j + 2500));
      indexedCount += Math.min(2500, items.length - j);
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!signal?.aborted) {
      syncedSet.add(token);
      await db.meta.put({ key: 'syncedSearchShards', value: Array.from(syncedSet) });
      onProgress(i + 1, total, indexedCount);
    }
  }
  return await db.searchItems.count();
}

export async function searchMessagesInIndexedDB(
  query: string,
  options: { chatId?: number; onlyDeleted?: boolean; onlyStarred?: boolean; limit?: number } = {},
): Promise<SearchEntry[]> {
  const q = query.trim().toLowerCase();
  if (!q && !options.onlyDeleted && !options.onlyStarred) return [];
  const limit = options.limit ?? 150;
  const results: SearchEntry[] = [];

  const collection =
    options.chatId !== undefined
      ? db.searchItems.where('c').equals(options.chatId)
      : db.searchItems.orderBy('t').reverse();

  await collection.until(() => results.length >= limit).each((item) => {
    if (options.onlyDeleted && !item.d) return;
    if (options.onlyStarred && !item.st) return;
    if (q && !item.b.toLowerCase().includes(q) && !item.s.toLowerCase().includes(q)) return;
    results.push(item);
  });

  results.sort((a, b) => b.t - a.t);
  return results.slice(0, limit);
}

export async function getPinnedChatIds(): Promise<number[]> {
  const rec = await db.meta.get('pinnedChatIds');
  return Array.isArray(rec?.value) ? (rec.value as number[]) : [];
}

export async function setPinnedChatIds(ids: number[]): Promise<void> {
  await db.meta.put({ key: 'pinnedChatIds', value: ids });
}

export async function getPinnedMessages(chatId: number): Promise<PinnedMsgRef[]> {
  const rec = await db.meta.get(`pinnedMsgs:${chatId}`);
  return Array.isArray(rec?.value) ? (rec.value as PinnedMsgRef[]) : [];
}

export async function setPinnedMessages(chatId: number, items: PinnedMsgRef[]): Promise<void> {
  await db.meta.put({ key: `pinnedMsgs:${chatId}`, value: items });
}

export async function getWallpaperTheme(): Promise<WallpaperTheme> {
  const rec = await db.meta.get('wallpaperTheme');
  const val = rec?.value;
  if (val === 'midnight' || val === 'amoled' || val === 'pattern') return val;
  return 'pattern';
}

export async function setWallpaperTheme(theme: WallpaperTheme): Promise<void> {
  await db.meta.put({ key: 'wallpaperTheme', value: theme });
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (navigator.storage?.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}
