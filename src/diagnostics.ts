/**
 * Client-side diagnostics & debug report generator for WhatsApp Vault Viewer.
 * Captures global runtime errors, failed fetches, IndexedDB table counts, storage quota,
 * and Service Worker state so any future bug can be exported as 1 JSON file for instant fixing.
 */

import { db, getStorageQuotaInfo, getSyncedThumbPackCount } from './db';
import type { Manifest } from './types';

export interface ViewerErrorEvent {
  ts: string;
  kind: 'error' | 'unhandledrejection' | 'fetch';
  message: string;
  detail?: string;
}

const MAX_EVENTS = 100;
const recentEvents: ViewerErrorEvent[] = [];

export function recordViewerError(
  kind: ViewerErrorEvent['kind'],
  message: string,
  detail?: string,
): void {
  const entry: ViewerErrorEvent = {
    ts: new Date().toISOString(),
    kind,
    message: message.slice(0, 500),
    detail: detail?.slice(0, 800),
  };
  recentEvents.unshift(entry);
  if (recentEvents.length > MAX_EVENTS) {
    recentEvents.length = MAX_EVENTS;
  }
  db.meta.put({ key: 'viewerDiagnosticsLog', value: recentEvents.slice() }).catch(() => {});
}

export function installGlobalErrorCapture(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (ev) => {
    recordViewerError(
      'error',
      ev.message || 'Uncaught window error',
      `${ev.filename || ''}:${ev.lineno || 0}:${ev.colno || 0}`,
    );
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const msg = ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
    const stack = ev.reason instanceof Error ? ev.reason.stack : undefined;
    recordViewerError('unhandledrejection', msg, stack);
  });
}

export async function buildViewerDebugReport(manifest: Manifest | null): Promise<string> {
  const [chatsCount, shardsCount, searchCount, thumbsCount, syncedPacks, quota, savedLogs] =
    await Promise.all([
      db.chats.count(),
      db.shards.count(),
      db.searchItems.count(),
      db.thumbs.count(),
      getSyncedThumbPackCount(),
      getStorageQuotaInfo(),
      db.meta.get('viewerDiagnosticsLog').then((r) => (Array.isArray(r?.value) ? r.value : [])),
    ]);

  let swState = 'unsupported';
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
      swState = reg
        ? `registered (active=${Boolean(reg.active)}, scope=${reg.scope})`
        : 'not_registered';
    } catch (err) {
      swState = `error: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    appMode: 'OFFLINE_ACTIVE (Cloud buttons paused/dummy until Stage 3)',
    locationHref: window.location.href,
    userAgent: navigator.userAgent,
    serviceWorker: swState,
    storageQuota: quota,
    indexedDbCounts: {
      chats: chatsCount,
      cachedShards: shardsCount,
      searchItems: searchCount,
      thumbs: thumbsCount,
      syncedThumbPacks: syncedPacks,
    },
    manifestSummary: manifest
      ? {
          version: manifest.version,
          generatedAt: manifest.generatedAt,
          totalChats: manifest.totalChats,
          totalMessages: manifest.totalMessages,
          totalDeleted: manifest.totalDeleted,
          thumbPacks: manifest.thumbPacks?.length ?? 0,
          smallChatBundles: manifest.smallChatBundles?.length ?? 0,
        }
      : null,
    recentCapturedEvents: savedLogs,
  };

  return JSON.stringify(report, null, 2);
}
