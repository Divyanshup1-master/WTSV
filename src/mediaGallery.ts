import type { LightboxItem } from './components/MediaLightbox';
import { getCachedThumb, loadMediaShard, resolveDirectMediaUrl, type DataSource } from './db';
import type { ChatSummary, MediaIndexItem } from './types';

interface CachedGallery {
  sig: string;
  items: LightboxItem[];
}

const visualGalleryCache = new Map<number, CachedGallery>();

function sanitizeFilename(raw: string): string {
  const cleaned = raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return cleaned || 'whatsapp_media';
}

function guessFilename(url: string, filename?: string | null): string {
  if (filename && filename.trim()) return sanitizeFilename(filename);
  try {
    const u = new URL(url, window.location.href);
    const tail = decodeURIComponent(u.pathname.split('/').pop() || '');
    if (tail) return sanitizeFilename(tail);
  } catch {
    // ignore URL parse failure
  }
  return 'whatsapp_media';
}

function isSameOriginUrl(url: string): boolean {
  if (url.startsWith('./') || url.startsWith('../') || url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:')) {
    return true;
  }
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

export async function triggerFileDownload(url: string, filename?: string | null): Promise<void> {
  if (!url) return;
  const safeName = guessFilename(url, filename);

  if (isSameOriginUrl(url)) {
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  } catch {
    openFileInNewTab(url);
  }
}

export function openFileInNewTab(url: string): void {
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}

function mapIndexItemToLightbox(
  it: MediaIndexItem,
  chatName: string,
  source: DataSource | null,
): LightboxItem {
  const isGif = it.t === 13;
  const isVideo = it.t === 3 || it.t === 13 || Boolean(it.m?.mime?.startsWith('video/'));
  return {
    id: it.id,
    ts: it.ts,
    sender: it.s || chatName,
    fromMe: it.f,
    media: it.m,
    caption: it.cap || it.txt,
    isGif,
    isVideo,
    thumbUri: getCachedThumb(it.m?.path),
    directUrl: resolveDirectMediaUrl(source, it.m),
  };
}

/**
 * Loads ALL visual media (photos, videos, GIFs — excluding stickers) across every
 * media shard of a chat, sorted chronologically ascending (older left, newer right),
 * matching official WhatsApp Desktop's filmstrip gallery. Cached per chatId + shard signature.
 */
export async function loadChatVisualGallery(
  chat: ChatSummary,
  source: DataSource | null,
): Promise<LightboxItem[]> {
  const shards = chat.mediaShards ?? [];
  if (shards.length === 0) return [];

  const sig = `${source?.kind ?? 'none'}|${shards.map((s) => s.sha256).join('|')}`;
  const cached = visualGalleryCache.get(chat.chatId);
  if (cached && cached.sig === sig) {
    // Refresh cached thumb URIs / direct URLs cheaply if needed
    return cached.items.map((it) => ({
      ...it,
      thumbUri: getCachedThumb(it.media?.path) || it.thumbUri,
      directUrl: resolveDirectMediaUrl(source, it.media) || it.directUrl,
    }));
  }

  const byId = new Map<number, MediaIndexItem>();
  const BATCH_SIZE = 6;

  for (let i = 0; i < shards.length; i += BATCH_SIZE) {
    const batch = shards.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map((ref) => loadMediaShard(chat.chatId, ref, source).catch(() => [] as MediaIndexItem[])),
    );
    for (const items of results) {
      for (const it of items) {
        if (it.t === 20) continue;
        if (!it.cats.includes('media') && !it.cats.includes('gifs')) continue;
        if (!byId.has(it.id)) byId.set(it.id, it);
      }
    }
  }

  const sorted = Array.from(byId.values()).sort((a, b) => a.ts - b.ts || a.id - b.id);
  const mapped = sorted.map((it) => mapIndexItemToLightbox(it, chat.name, source));
  visualGalleryCache.set(chat.chatId, { sig, items: mapped });
  return mapped;
}
