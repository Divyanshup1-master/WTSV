import { useEffect, useState } from 'react';
import {
  getPinnedChatIds,
  getWallpaperTheme,
  setPinnedChatIds,
  setPinnedMessages,
  setWallpaperTheme,
  type DataSource,
  type PinnedMsgRef,
  type WallpaperTheme,
} from './db';
import {
  readImportBadgeMode,
  readMarkOverrides,
  writeImportBadgeMode,
} from './importPrefs';
import type { ChatMessage, ImportBadgeMode, Manifest, MediaMeta } from './types';
import {
  readAlbumGrouping,
  readEmojiAnimLevel,
  readEmojiPack,
  readLightboxFadeSec,
  readUiSkin,
  readVideoLoop,
  writeAlbumGrouping,
  writeEmojiAnimLevel,
  writeEmojiPack,
  writeLightboxFadeSec,
  writeUiSkin,
  writeVideoLoop,
  type EmojiAnimLevel,
  type EmojiPack,
  type UiSkin,
} from './uiTheme';

export interface ManualStarItem {
  id: number;
  ts: number;
  f: boolean;
  t: number;
  s?: string;
  txt?: string;
  cap?: string;
  tr?: string;
  m?: MediaMeta;
  addedAt: number;
}

export interface ManualUiPrefs {
  skin?: UiSkin;
  emojiPack?: EmojiPack;
  albumGrouping?: boolean;
  emojiAnimLevel?: EmojiAnimLevel;
  lightboxFadeSec?: number;
  videoLoop?: boolean;
  wallpaper?: WallpaperTheme;
}

export interface ManualOverridesState {
  version: 1;
  updatedAt: string;
  pinnedChats: number[];
  pinnedMessages: Record<string, PinnedMsgRef[]>;
  starredAdded: Record<string, ManualStarItem[]>;
  starredRemoved: Record<string, number[]>;
  importMarks: Record<string, string>;
  importBadgeMode?: ImportBadgeMode;
  uiPrefs?: ManualUiPrefs;
}

export interface DefaultSnapshot {
  version: 1;
  capturedAt: string;
  note: string;
  vaultGeneratedAt: string;
  totalChats: number;
  totalMessages: number;
  totalDeleted: number;
  defaultUiPrefs: {
    skin: UiSkin;
    emojiPack: EmojiPack;
    albumGrouping: boolean;
    emojiAnimLevel: EmojiAnimLevel;
    lightboxFadeSec: number;
    videoLoop: boolean;
    wallpaper: WallpaperTheme;
  };
}

export interface ViewerDiskStatus {
  available: boolean;
  dir: string;
  lastSavedAt: string;
  error?: string;
}

const LOCAL_KEY_BASE = 'wa_vault_manual_overrides_v1';
const MARKS_LOCAL_KEY = 'wa_vault_import_mark_overrides_v1';
const STATE_EVENT = 'wa-viewer-state-changed';

let activeLocalKey = LOCAL_KEY_BASE;

function makeVaultLocalKey(vaultHint: string): string {
  const clean = vaultHint.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48);
  return clean ? `${LOCAL_KEY_BASE}:${clean}` : LOCAL_KEY_BASE;
}

function createEmptyManualState(): ManualOverridesState {
  return {
    version: 1,
    updatedAt: '',
    pinnedChats: [],
    pinnedMessages: {},
    starredAdded: {},
    starredRemoved: {},
    importMarks: {},
  };
}

function readLocalManualState(key = activeLocalKey): ManualOverridesState {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return createEmptyManualState();
    const parsed = JSON.parse(raw) as Partial<ManualOverridesState>;
    return {
      version: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      pinnedChats: Array.isArray(parsed.pinnedChats) ? parsed.pinnedChats : [],
      pinnedMessages:
        parsed.pinnedMessages && typeof parsed.pinnedMessages === 'object'
          ? parsed.pinnedMessages
          : {},
      starredAdded:
        parsed.starredAdded && typeof parsed.starredAdded === 'object'
          ? parsed.starredAdded
          : {},
      starredRemoved:
        parsed.starredRemoved && typeof parsed.starredRemoved === 'object'
          ? parsed.starredRemoved
          : {},
      importMarks:
        parsed.importMarks && typeof parsed.importMarks === 'object'
          ? parsed.importMarks
          : {},
      importBadgeMode: parsed.importBadgeMode === 'named' ? 'named' : parsed.importBadgeMode === 'simple' ? 'simple' : undefined,
      uiPrefs: parsed.uiPrefs && typeof parsed.uiPrefs === 'object' ? parsed.uiPrefs : undefined,
    };
  } catch {
    return createEmptyManualState();
  }
}

let currentState: ManualOverridesState = readLocalManualState();
let diskStatus: ViewerDiskStatus = { available: false, dir: '', lastSavedAt: '' };
let saveTimer: number | null = null;
let listenersAttached = false;
let applyingFromDisk = false;

function persistLocalOnly(next: ManualOverridesState): void {
  try {
    localStorage.setItem(activeLocalKey, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function emitStateChanged(): void {
  window.dispatchEvent(new CustomEvent(STATE_EVENT));
}

function scheduleDiskSave(defaults?: DefaultSnapshot): void {
  if (!diskStatus.available && !defaults) return;
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    try {
      const res = await fetch('./local-viewer-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          manual: currentState,
          ...(defaults ? { defaults } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; savedAt?: string; dir?: string };
        diskStatus = {
          available: true,
          dir: data.dir || diskStatus.dir,
          lastSavedAt: data.savedAt || new Date().toISOString(),
        };
        if (data.savedAt) {
          currentState = { ...currentState, updatedAt: data.savedAt };
          persistLocalOnly(currentState);
        }
        emitStateChanged();
      }
    } catch {
      // Offline / static host fallback (stays safely in localStorage)
    }
  }, 250);
}

function commitState(next: ManualOverridesState, pushDisk = true): void {
  currentState = next;
  persistLocalOnly(next);
  emitStateChanged();
  if (pushDisk && !applyingFromDisk) {
    scheduleDiskSave();
  }
}

function captureCurrentUiPrefs(): ManualUiPrefs {
  return {
    skin: readUiSkin(),
    emojiPack: readEmojiPack(),
    albumGrouping: readAlbumGrouping(),
    emojiAnimLevel: readEmojiAnimLevel(),
    lightboxFadeSec: readLightboxFadeSec(),
    videoLoop: readVideoLoop(),
  };
}

function applyManualPrefsToBrowser(manual: ManualOverridesState): Promise<void[]> {
  applyingFromDisk = true;
  const tasks: Promise<void>[] = [];
  try {
    tasks.push(setPinnedChatIds(manual.pinnedChats || []));
    for (const [cid, items] of Object.entries(manual.pinnedMessages || {})) {
      const n = Number(cid);
      if (Number.isFinite(n) && Array.isArray(items)) {
        tasks.push(setPinnedMessages(n, items));
      }
    }
    try {
      localStorage.setItem(MARKS_LOCAL_KEY, JSON.stringify(manual.importMarks || {}));
    } catch {
      // ignore
    }
    if (manual.importBadgeMode) {
      writeImportBadgeMode(manual.importBadgeMode);
    } else {
      window.dispatchEvent(new CustomEvent('wa-import-prefs-changed'));
    }
    if (manual.uiPrefs) {
      if (manual.uiPrefs.skin) writeUiSkin(manual.uiPrefs.skin);
      if (manual.uiPrefs.emojiPack) writeEmojiPack(manual.uiPrefs.emojiPack);
      if (typeof manual.uiPrefs.albumGrouping === 'boolean') {
        writeAlbumGrouping(manual.uiPrefs.albumGrouping);
      }
      if (
        manual.uiPrefs.emojiAnimLevel === 0 ||
        manual.uiPrefs.emojiAnimLevel === 1 ||
        manual.uiPrefs.emojiAnimLevel === 2
      ) {
        writeEmojiAnimLevel(manual.uiPrefs.emojiAnimLevel);
      }
      if (typeof manual.uiPrefs.lightboxFadeSec === 'number') {
        writeLightboxFadeSec(manual.uiPrefs.lightboxFadeSec);
      }
      if (typeof manual.uiPrefs.videoLoop === 'boolean') {
        writeVideoLoop(manual.uiPrefs.videoLoop);
      }
      if (manual.uiPrefs.wallpaper) {
        tasks.push(setWallpaperTheme(manual.uiPrefs.wallpaper));
      }
    }
  } finally {
    window.setTimeout(() => {
      applyingFromDisk = false;
    }, 60);
  }
  return Promise.all(tasks);
}

function attachPreferenceBridgeListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('wa-ui-theme-changed', () => {
    if (applyingFromDisk) return;
    const prefs = captureCurrentUiPrefs();
    commitState({
      ...currentState,
      uiPrefs: { ...(currentState.uiPrefs || {}), ...prefs },
    });
  });

  window.addEventListener('wa-import-prefs-changed', () => {
    if (applyingFromDisk) return;
    commitState({
      ...currentState,
      importMarks: readMarkOverrides(),
      importBadgeMode: readImportBadgeMode(),
    });
  });
}

export async function initViewerState(
  manifest?: Manifest | null,
  source?: DataSource | null,
): Promise<ManualOverridesState> {
  attachPreferenceBridgeListeners();

  // Scope browser fallback cache per vault so switching vault folders never mixes pins/stars
  if (manifest?.generatedAt) {
    activeLocalKey = makeVaultLocalKey(manifest.generatedAt);
  }

  // If user picked a whole vault folder via browser picker, read its own _extras/viewer_state/manual_overrides.json
  if (source?.kind === 'directory') {
    diskStatus = { available: false, dir: '', lastSavedAt: '' };
    const pickedManual = source.files.get('_extras/viewer_state/manual_overrides.json');
    if (pickedManual) {
      try {
        const parsed = JSON.parse(await pickedManual.text()) as Partial<ManualOverridesState>;
        const normalized: ManualOverridesState = {
          ...createEmptyManualState(),
          ...parsed,
          version: 1,
          pinnedChats: Array.isArray(parsed.pinnedChats) ? parsed.pinnedChats : [],
          pinnedMessages: parsed.pinnedMessages || {},
          starredAdded: parsed.starredAdded || {},
          starredRemoved: parsed.starredRemoved || {},
          importMarks: parsed.importMarks || {},
        };
        currentState = normalized;
        persistLocalOnly(normalized);
        await applyManualPrefsToBrowser(normalized);
        diskStatus = {
          available: false,
          dir: '_extras/viewer_state (read from picked folder)',
          lastSavedAt: normalized.updatedAt || '',
        };
        emitStateChanged();
        return normalized;
      } catch {
        // fallback to scoped localStorage
      }
    }
    const scoped = readLocalManualState(activeLocalKey);
    currentState = scoped;
    emitStateChanged();
    return scoped;
  }

  const defaultsPayload: DefaultSnapshot | undefined = manifest
    ? {
        version: 1,
        capturedAt: new Date().toISOString(),
        note: 'Baseline read-only vault metadata. Manual user edits live separately in manual_overrides.json.',
        vaultGeneratedAt: manifest.generatedAt,
        totalChats: manifest.totalChats,
        totalMessages: manifest.totalMessages,
        totalDeleted: manifest.totalDeleted,
        defaultUiPrefs: {
          skin: 'whatsapp',
          emojiPack: 'noto',
          albumGrouping: true,
          emojiAnimLevel: 2,
          lightboxFadeSec: 3,
          videoLoop: false,
          wallpaper: 'pattern',
        },
      }
    : undefined;

  try {
    const res = await fetch('./local-viewer-state', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      diskStatus = { available: false, dir: '', lastSavedAt: '' };
      emitStateChanged();
      return currentState;
    }

    const data = (await res.json()) as {
      ok?: boolean;
      available?: boolean;
      dir?: string;
      manual?: ManualOverridesState | null;
      defaults?: DefaultSnapshot | null;
    };

    if (!data.available) {
      diskStatus = { available: false, dir: '', lastSavedAt: '' };
      emitStateChanged();
      return currentState;
    }

    diskStatus = {
      available: true,
      dir: data.dir || '',
      lastSavedAt: data.manual?.updatedAt || '',
    };

    if (data.manual && typeof data.manual === 'object') {
      const normalized: ManualOverridesState = {
        ...createEmptyManualState(),
        ...data.manual,
        version: 1,
        pinnedChats: Array.isArray(data.manual.pinnedChats) ? data.manual.pinnedChats : [],
        pinnedMessages: data.manual.pinnedMessages || {},
        starredAdded: data.manual.starredAdded || {},
        starredRemoved: data.manual.starredRemoved || {},
        importMarks: data.manual.importMarks || {},
      };
      currentState = normalized;
      persistLocalOnly(normalized);
      await applyManualPrefsToBrowser(normalized);
      emitStateChanged();
      if (defaultsPayload && (!data.defaults || data.defaults.vaultGeneratedAt !== defaultsPayload.vaultGeneratedAt)) {
        scheduleDiskSave(defaultsPayload);
      }
      return normalized;
    }

    // First-time PC migration: seed manual_overrides.json with existing browser pins/marks/prefs
    const [existingPins, existingWall] = await Promise.all([
      getPinnedChatIds(),
      getWallpaperTheme(),
    ]);
    const seeded: ManualOverridesState = {
      ...currentState,
      pinnedChats: existingPins.length > 0 ? existingPins : currentState.pinnedChats,
      importMarks: readMarkOverrides(),
      importBadgeMode: readImportBadgeMode(),
      uiPrefs: {
        ...captureCurrentUiPrefs(),
        wallpaper: existingWall,
      },
    };
    currentState = seeded;
    persistLocalOnly(seeded);
    emitStateChanged();
    scheduleDiskSave(defaultsPayload);
    return seeded;
  } catch {
    diskStatus = { available: false, dir: '', lastSavedAt: '' };
    emitStateChanged();
    return currentState;
  }
}

export function getViewerState(): ManualOverridesState {
  return currentState;
}

export function getViewerDiskStatus(): ViewerDiskStatus {
  return diskStatus;
}

export function savePinnedChatsPermanent(ids: number[]): void {
  commitState({ ...currentState, pinnedChats: ids });
}

export function savePinnedMessagesPermanent(chatId: number, items: PinnedMsgRef[]): void {
  const nextPinned = { ...currentState.pinnedMessages };
  if (items.length > 0) nextPinned[String(chatId)] = items;
  else delete nextPinned[String(chatId)];
  commitState({ ...currentState, pinnedMessages: nextPinned });
}

export function saveWallpaperPermanent(wallpaper: WallpaperTheme): void {
  commitState({
    ...currentState,
    uiPrefs: { ...(currentState.uiPrefs || {}), wallpaper },
  });
}

export function isEffectivelyStarred(
  chatId: number,
  msgId: number,
  defaultStarred?: boolean,
): boolean {
  const key = String(chatId);
  const removed = currentState.starredRemoved[key] || [];
  if (removed.includes(msgId)) return false;
  const added = currentState.starredAdded[key] || [];
  if (added.some((it) => it.id === msgId)) return true;
  return Boolean(defaultStarred);
}

export function isManuallyStarred(chatId: number, msgId: number): boolean {
  const added = currentState.starredAdded[String(chatId)] || [];
  return added.some((it) => it.id === msgId);
}

export function getChatStarredDelta(chatId: number): {
  added: ManualStarItem[];
  removedSet: Set<number>;
} {
  const key = String(chatId);
  return {
    added: currentState.starredAdded[key] || [],
    removedSet: new Set(currentState.starredRemoved[key] || []),
  };
}

export function toggleManualStar(
  chatId: number,
  msg: Pick<ChatMessage, 'id' | 'ts' | 'f' | 't' | 's' | 'txt' | 'cap' | 'tr' | 'm'>,
  defaultStarred: boolean,
): boolean {
  const key = String(chatId);
  const curAdded = [...(currentState.starredAdded[key] || [])];
  const curRemoved = [...(currentState.starredRemoved[key] || [])];
  const currentlyStarred = isEffectivelyStarred(chatId, msg.id, defaultStarred);
  const willStar = !currentlyStarred;

  const nextAddedMap = { ...currentState.starredAdded };
  const nextRemovedMap = { ...currentState.starredRemoved };

  if (willStar) {
    // Re-starring a default-starred message simply removes it from starredRemoved
    const remFiltered = curRemoved.filter((id) => id !== msg.id);
    if (remFiltered.length > 0) nextRemovedMap[key] = remFiltered;
    else delete nextRemovedMap[key];

    if (!defaultStarred && !curAdded.some((x) => x.id === msg.id)) {
      curAdded.push({
        id: msg.id,
        ts: msg.ts,
        f: msg.f,
        t: msg.t,
        s: msg.s,
        txt: msg.txt,
        cap: msg.cap,
        tr: msg.tr,
        m: msg.m,
        addedAt: Date.now(),
      });
      nextAddedMap[key] = curAdded;
    }
  } else {
    const addFiltered = curAdded.filter((x) => x.id !== msg.id);
    if (addFiltered.length > 0) nextAddedMap[key] = addFiltered;
    else delete nextAddedMap[key];

    if (defaultStarred && !curRemoved.includes(msg.id)) {
      curRemoved.push(msg.id);
      nextRemovedMap[key] = curRemoved;
    }
  }

  commitState({
    ...currentState,
    starredAdded: nextAddedMap,
    starredRemoved: nextRemovedMap,
  });
  return willStar;
}

export function getManualOverrideStats(state: ManualOverridesState = currentState) {
  const pinnedMsgsCount = Object.values(state.pinnedMessages).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0,
  );
  const starredAddedCount = Object.values(state.starredAdded).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0,
  );
  const starredRemovedCount = Object.values(state.starredRemoved).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0,
  );
  return {
    pinnedChats: state.pinnedChats.length,
    pinnedMsgs: pinnedMsgsCount,
    starredChanges: starredAddedCount + starredRemovedCount,
    importMarks: Object.keys(state.importMarks).length,
  };
}

export function exportManualOverridesJson(): string {
  return JSON.stringify(currentState, null, 2);
}

export async function importManualOverridesJson(raw: string): Promise<void> {
  const parsed = JSON.parse(raw) as Partial<ManualOverridesState>;
  const normalized: ManualOverridesState = {
    ...createEmptyManualState(),
    ...parsed,
    version: 1,
    pinnedChats: Array.isArray(parsed.pinnedChats) ? parsed.pinnedChats : [],
    pinnedMessages: parsed.pinnedMessages || {},
    starredAdded: parsed.starredAdded || {},
    starredRemoved: parsed.starredRemoved || {},
    importMarks: parsed.importMarks || {},
  };
  await applyManualPrefsToBrowser(normalized);
  commitState(normalized, true);
}

export async function resetManualOverrides(): Promise<void> {
  const empty = createEmptyManualState();
  await applyManualPrefsToBrowser(empty);
  commitState(empty, true);
}

export function useViewerState() {
  const [state, setState] = useState<ManualOverridesState>(() => currentState);
  const [status, setStatus] = useState<ViewerDiskStatus>(() => diskStatus);

  useEffect(() => {
    const sync = () => {
      setState(currentState);
      setStatus(diskStatus);
    };
    window.addEventListener(STATE_EVENT, sync);
    return () => window.removeEventListener(STATE_EVENT, sync);
  }, []);

  return { state, diskStatus: status };
}
