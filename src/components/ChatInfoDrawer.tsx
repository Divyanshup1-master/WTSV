import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowLeft,
  Calendar,
  Check,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mic,
  Pin,
  Play,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getCachedThumb, loadMediaShard, resolveDirectMediaUrl, type DataSource } from '../db';
import { useThumbUrl } from '../hooks/useThumbUrl';
import {
  formatPhoneJid,
  getChatImportKind,
  readImportBadgeMode,
  readMarkOverrides,
  resolveBatchMark,
  writeImportBadgeMode,
  writeMarkOverride,
} from '../importPrefs';
import { loadChatVisualGallery, openFileInNewTab, triggerFileDownload } from '../mediaGallery';
import { pauseAllMedia } from '../mediaPlayback';
import type { ChatMessage, ChatSummary, ImportBadgeMode, Manifest, MediaCategory, MediaIndexItem } from '../types';
import { useUiTheme } from '../uiTheme';
import {
  getChatStarredDelta,
  isManuallyStarred,
  toggleManualStar,
  useViewerState,
} from '../viewerState';
import { MediaLightbox, type LightboxItem } from './MediaLightbox';

export type DrawerFilter =
  | 'photos'
  | 'videos'
  | 'gifs'
  | 'files'
  | 'links'
  | 'voice'
  | 'starred'
  | 'deleted'
  | 'imports';

interface Props {
  open: boolean;
  initialTab?: MediaCategory;
  onClose: () => void;
  chat: ChatSummary;
  manifest: Manifest | null;
  source: DataSource | null;
  loadedMessages: ChatMessage[];
  isPinned: boolean;
  onTogglePin: () => void;
  onJumpFirst: () => void;
  onFilterDeleted: () => void;
  onSearchChat: () => void;
  onJumpToMsg: (msgId: number, ts: number) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(secs: number): string {
  if (!secs) return '0:00';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function isVideoItem(item: MediaIndexItem): boolean {
  if (item.t === 13) return false; // GIFs stay in their own category
  return item.t === 3 || Boolean(item.m?.mime?.startsWith('video/'));
}

function isGifItem(item: MediaIndexItem): boolean {
  return item.t === 13 || item.cats.includes('gifs');
}

function isPhotoItem(item: MediaIndexItem): boolean {
  return item.cats.includes('media') && !isVideoItem(item) && !isGifItem(item);
}

function itemMatchesFilter(item: MediaIndexItem, f: DrawerFilter): boolean {
  if (f === 'photos') return isPhotoItem(item);
  if (f === 'videos') return item.cats.includes('media') && isVideoItem(item);
  if (f === 'gifs') return isGifItem(item);
  if (f === 'imports') return Boolean(item.imp);
  return item.cats.includes(f);
}

function initialFiltersFromTab(tab?: MediaCategory): DrawerFilter[] {
  if (!tab || tab === 'media') return ['photos', 'videos'];
  return [tab];
}

function fallbackItemsFromWindow(loadedMessages: ChatMessage[]): MediaIndexItem[] {
  const items: MediaIndexItem[] = [];
  for (let i = loadedMessages.length - 1; i >= 0; i--) {
    const m = loadedMessages[i];
    const cats: MediaCategory[] = [];
    if (m.m) {
      const mime = m.m.mime || '';
      if (m.t === 13) cats.push('gifs');
      else if (m.t === 2 || mime.startsWith('audio/')) cats.push('voice');
      else if (m.t === 9 || (!mime.startsWith('image/') && !mime.startsWith('video/') && m.t !== 20))
        cats.push('files');
      else if (m.t !== 20) cats.push('media');
    }
    const body = (m.txt || m.cap || '').trim();
    const matched = body ? body.match(/https?:\/\/[^\s]+/gi) : null;
    if (matched && matched.length > 0) cats.push('links');
    if (m.del) cats.push('deleted');
    if (m.star) cats.push('starred');
    if (cats.length === 0) continue;
    items.push({
      id: m.id,
      ts: m.ts,
      t: m.t,
      f: m.f,
      cats,
      s: m.s,
      m: m.m,
      urls: matched?.slice(0, 5),
      vo: m.vo,
      star: m.star,
      imp: m.imp,
      del: m.del,
      delBy: m.delBy,
      delAt: m.delAt,
      tr: m.tr,
      cap: m.cap,
      txt: m.txt,
    });
  }
  return items;
}

function MediaGridTile({
  item,
  manifest,
  source,
  onClick,
}: {
  item: MediaIndexItem;
  manifest: Manifest | null;
  source: DataSource | null;
  onClick: (resolvedThumb: string | undefined, directUrl: string | null) => void;
}) {
  const m = item.m;
  const thumbUri = useThumbUrl(m?.path, manifest, source);
  const [imgFailed, setImgFailed] = useState(false);
  const directUrl = resolveDirectMediaUrl(source, m);
  const isVid = item.t === 3 || item.t === 13 || Boolean(m?.mime?.startsWith('video/'));
  const isGif = item.t === 13;
  const isLocalSource = source?.kind === 'local-http' || source?.kind === 'directory';
  const showPhotoImg = !isVid && Boolean(thumbUri || (directUrl && !imgFailed));
  const photoSrc = thumbUri || directUrl || '';

  return (
    <button
      type="button"
      onClick={() => onClick(thumbUri, directUrl)}
      className="group relative aspect-square w-full overflow-hidden rounded-lg border border-white/10 bg-[var(--surface-1)] text-left hover:border-[var(--accent)]/80 transition-colors"
    >
      {isVid ? (
        thumbUri && !imgFailed ? (
          <img
            src={thumbUri}
            alt={m?.name || 'Video'}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
          />
        ) : isLocalSource && directUrl ? (
          <video
            src={`${directUrl}#t=0.4`}
            preload="metadata"
            muted
            playsInline
            className="pointer-events-none h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--surface-2)] p-2 text-center">
            {item.vo ? (
              <EyeOff className="h-5 w-5 text-amber-300" />
            ) : (
              <Film className="h-5 w-5 text-[var(--accent-fg)]" />
            )}
            <span className="mt-1 line-clamp-1 text-[9.5px] font-medium text-[var(--text-main)]">
              {item.vo ? 'View Once' : m?.name || 'Not on disk'}
            </span>
            {m?.size ? (
              <span className="text-[9px] text-[var(--text-muted)]">{formatBytes(m.size)}</span>
            ) : null}
          </div>
        )
      ) : showPhotoImg ? (
        <img
          src={photoSrc}
          alt={m?.name || 'Photo'}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--surface-2)] p-2 text-center">
          {item.vo ? (
            <EyeOff className="h-5 w-5 text-amber-300" />
          ) : (
            <ImageIcon className="h-5 w-5 text-sky-400" />
          )}
          <span className="mt-1 line-clamp-1 text-[9.5px] font-medium text-[var(--text-main)]">
            {item.vo ? 'View Once' : m?.name || 'Not on disk'}
          </span>
          {m?.size ? (
            <span className="text-[9px] text-[var(--text-muted)]">{formatBytes(m.size)}</span>
          ) : null}
        </div>
      )}

      {isVid && (
        <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
          <Play className="h-2.5 w-2.5 fill-current" />
          <span>{isGif ? 'GIF' : m?.dur ? formatDuration(m.dur) : 'Video'}</span>
        </div>
      )}
      {item.vo && (
        <div className="absolute top-1.5 left-1.5 rounded-full bg-amber-500/90 px-1.5 py-0.5 text-[9px] font-bold text-black">
          1x
        </div>
      )}
      {item.imp && !item.vo && (
        <div className="absolute top-1.5 left-1.5 rounded-full bg-indigo-500/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
          ZIP
        </div>
      )}
      {item.del && (
        <div className="absolute top-1.5 right-1.5 rounded-full bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
          DEL
        </div>
      )}
    </button>
  );
}

function StarredMessageCard({
  item,
  chatId,
  chatName,
  manifest,
  source,
  isManual,
  onJump,
  onOpenMedia,
}: {
  item: MediaIndexItem;
  chatId: number;
  chatName: string;
  manifest: Manifest | null;
  source: DataSource | null;
  isManual: boolean;
  onJump: () => void;
  onOpenMedia: () => void;
}) {
  const thumbUri = useThumbUrl(item.m?.path, manifest, source);
  const directUrl = resolveDirectMediaUrl(source, item.m);
  const isVid = item.t === 3 || item.t === 13 || Boolean(item.m?.mime?.startsWith('video/'));
  const isVisual = isPhotoItem(item) || isVideoItem(item) || isGifItem(item);
  const isVoice = item.cats.includes('voice');
  const isDoc = item.cats.includes('files');
  const previewSrc = thumbUri || (!isVid ? directUrl : null);
  const bodyText = item.txt || item.cap || item.tr || '';
  const dateObj = new Date(item.ts);
  const dateStr = `${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
  const timeStr = dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const isMe = Boolean(item.f);
  const headerLabel = isMe ? `You ▸ ${chatName}` : `${item.s || chatName} ▸ You`;

  return (
    <div
      data-starred-align={isMe ? 'right' : 'left'}
      className={`group/star flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas-bg)]/60 p-2.5 ${
        isMe ? 'items-end' : 'items-start'
      }`}
    >
      {/* Top sender & jump date row (aligned to bubble side) */}
      <div
        className={`mb-1.5 flex w-full items-center justify-between gap-2 text-[10.5px] ${
          isMe ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div
          className={`flex min-w-0 items-center gap-1.5 ${
            isMe ? 'flex-row-reverse' : 'flex-row'
          }`}
        >
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[9px] font-bold text-[var(--accent-fg)]">
            {(isMe ? 'Y' : item.s || chatName).slice(0, 1).toUpperCase()}
          </div>
          <span className="truncate font-semibold text-[var(--text-main)]">{headerLabel}</span>
          {isManual && (
            <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-px text-[8.5px] font-bold text-amber-300">
              Manual
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onJump}
          className="shrink-0 text-[var(--text-muted)] hover:text-[var(--accent-fg)]"
        >
          {dateStr} ›
        </button>
      </div>

      {/* Actual colored message bubble (Sent = RIGHT, Received = LEFT) */}
      <div
        className={`relative w-fit max-w-[90%] rounded-[10px] p-2 text-xs shadow-sm ${
          isMe ? 'rounded-tr-xs bg-[var(--msg-out)]' : 'rounded-tl-xs bg-[var(--msg-in)]'
        }`}
      >
        {isVisual && (
          <button
            type="button"
            onClick={onOpenMedia}
            className="relative mb-1.5 block w-full overflow-hidden rounded-lg bg-black/40 text-left"
          >
            {previewSrc ? (
              <img
                src={previewSrc}
                alt={item.m?.name || 'Media'}
                loading="lazy"
                className="max-h-48 w-full object-cover"
              />
            ) : (
              <div className="flex h-24 w-full items-center justify-center gap-1.5 text-[11px] text-white/75">
                {isVid ? <Film className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                <span className="truncate max-w-[200px]">{item.m?.name || 'Media preview'}</span>
              </div>
            )}
            {isVid && (
              <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                <Play className="h-2.5 w-2.5 fill-current" />
                <span>{item.t === 13 ? 'GIF' : item.m?.dur ? formatDuration(item.m.dur) : 'Video'}</span>
              </div>
            )}
          </button>
        )}

        {isVoice && (
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] text-white/90">
            <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Voice note ({formatDuration(item.m?.dur || 0)})</span>
          </div>
        )}

        {isDoc && (
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] text-white/90">
            <FileText className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">{item.m?.name || 'Document'}</span>
            {item.m?.size ? <span className="shrink-0 opacity-70">· {formatBytes(item.m.size)}</span> : null}
          </div>
        )}

        {bodyText && (
          <button
            type="button"
            onClick={onJump}
            className="block w-full whitespace-pre-wrap break-words text-left text-[12.5px] leading-relaxed text-[#f5f5f5] hover:opacity-95"
          >
            {bodyText}
          </button>
        )}

        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-[var(--msg-meta)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleManualStar(chatId, item, Boolean(item.star && !isManual));
            }}
            title="Remove star (saved permanently)"
            className="rounded px-1.5 py-0.5 text-[9.5px] font-medium text-amber-200/90 opacity-75 hover:bg-black/30 hover:opacity-100"
          >
            Unstar
          </button>
          <span className="inline-flex items-center gap-1">
            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
            <span>{timeStr}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function ChatInfoDrawer({
  open,
  initialTab,
  onClose,
  chat,
  manifest,
  source,
  loadedMessages,
  isPinned,
  onTogglePin,
  onJumpFirst,
  onFilterDeleted,
  onSearchChat,
  onJumpToMsg,
}: Props) {
  const { skin } = useUiTheme();
  useViewerState();
  const isWa = skin === 'whatsapp';
  const [starredQuery, setStarredQuery] = useState('');
  const [selectedFilters, setSelectedFilters] = useState<DrawerFilter[]>(() =>
    initialFiltersFromTab(initialTab),
  );
  const [multiMode, setMultiMode] = useState(false);
  const currentLightboxIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (open && initialTab) {
      setSelectedFilters(initialFiltersFromTab(initialTab));
      setMultiMode(false);
    }
  }, [open, initialTab]);

  const [loadedShardsCount, setLoadedShardsCount] = useState(0);
  const [shardItems, setShardItems] = useState<MediaIndexItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [lightboxItems, setLightboxItems] = useState<LightboxItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [lightboxLoading, setLightboxLoading] = useState(false);
  const lightboxSeqRef = useRef(0);
  const [badgeMode, setBadgeMode] = useState<ImportBadgeMode>(() => readImportBadgeMode());
  const [markOverrides, setMarkOverrides] = useState<Record<string, string>>(() => readMarkOverrides());
  const [markDrafts, setMarkDrafts] = useState<Record<number, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncPrefs = () => {
      setBadgeMode(readImportBadgeMode());
      setMarkOverrides(readMarkOverrides());
    };
    window.addEventListener('wa-import-prefs-changed', syncPrefs);
    return () => window.removeEventListener('wa-import-prefs-changed', syncPrefs);
  }, []);

  const mediaShards = useMemo(() => chat.mediaShards ?? [], [chat.mediaShards]);
  const hasCompleteIndex = mediaShards.length > 0;

  useEffect(() => {
    setShardItems([]);
    setLoadedShardsCount(0);
    setLightboxIndex(-1);
    if (!open || mediaShards.length === 0) return;

    let cancelled = false;
    setLoadingMore(true);
    loadMediaShard(chat.chatId, mediaShards[0], source)
      .then((first) => {
        if (cancelled) return;
        setShardItems(first);
        setLoadedShardsCount(1);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMore(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, chat.chatId, mediaShards, source]);

  const loadNextShard = useCallback(async () => {
    if (loadingMore || loadedShardsCount >= mediaShards.length) return;
    setLoadingMore(true);
    try {
      const nextRef = mediaShards[loadedShardsCount];
      const next = await loadMediaShard(chat.chatId, nextRef, source);
      setShardItems((prev) => [...prev, ...next]);
      setLoadedShardsCount((n) => n + 1);
    } catch {
      // ignore
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, loadedShardsCount, mediaShards, chat.chatId, source]);

  const loadAllRemainingShards = useCallback(async () => {
    if (loadingMore || loadedShardsCount >= mediaShards.length) return;
    setLoadingMore(true);
    try {
      let acc: MediaIndexItem[] = [];
      let cur = loadedShardsCount;
      while (cur < mediaShards.length) {
        const next = await loadMediaShard(chat.chatId, mediaShards[cur], source);
        acc = acc.concat(next);
        cur += 1;
      }
      setShardItems((prev) => [...prev, ...acc]);
      setLoadedShardsCount(cur);
    } catch {
      // ignore
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, loadedShardsCount, mediaShards, chat.chatId, source]);

  const starredDelta = getChatStarredDelta(chat.chatId);

  const allItems = useMemo(() => {
    const base = hasCompleteIndex ? shardItems : fallbackItemsFromWindow(loadedMessages);
    const byId = new Set(base.map((it) => it.id));
    const adjusted = base.map((it) => {
      if (starredDelta.removedSet.has(it.id)) {
        return { ...it, star: false, cats: it.cats.filter((c) => c !== 'starred') };
      }
      if (starredDelta.added.some((a) => a.id === it.id) && !it.cats.includes('starred')) {
        return { ...it, star: true, cats: [...it.cats, 'starred' as MediaCategory] };
      }
      return it;
    });
    const extraAdded: MediaIndexItem[] = starredDelta.added
      .filter((a) => !byId.has(a.id))
      .map((a) => ({
        id: a.id,
        ts: a.ts,
        t: a.t,
        f: a.f,
        cats: ['starred' as MediaCategory],
        s: a.s,
        m: a.m,
        tr: a.tr,
        cap: a.cap,
        txt: a.txt,
        star: true,
      }));
    if (extraAdded.length === 0) return adjusted;
    return [...extraAdded, ...adjusted].sort((a, b) => b.ts - a.ts || b.id - a.id);
  }, [hasCompleteIndex, shardItems, loadedMessages, starredDelta.added, starredDelta.removedSet]);

  const showingImportsView =
    selectedFilters.length === 1 && selectedFilters[0] === 'imports';
  const isStarredFilterActive =
    selectedFilters.length === 1 && selectedFilters[0] === 'starred';

  const activeItems = useMemo(() => {
    const base = allItems.filter((item) => selectedFilters.some((f) => itemMatchesFilter(item, f)));
    const q = starredQuery.trim().toLowerCase();
    if (!q || !selectedFilters.includes('starred')) return base;
    return base.filter((it) => {
      const hay = `${it.txt || ''} ${it.cap || ''} ${it.tr || ''} ${it.s || ''} ${it.m?.name || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allItems, selectedFilters, starredQuery]);

  // Use crisp 3-column thumbnail grid whenever ALL selected filters are visual media!
  const isGridMode =
    selectedFilters.length > 0 &&
    selectedFilters.every((f) => f === 'photos' || f === 'videos' || f === 'gifs');

  const loadedBreakdown = useMemo(() => {
    let photos = 0;
    let videos = 0;
    for (const it of allItems) {
      if (isPhotoItem(it)) photos++;
      else if (it.cats.includes('media') && isVideoItem(it)) videos++;
    }
    return { photos, videos };
  }, [allItems]);

  // Auto-pull additional shards when viewing filtered/sparse selections until enough matches appear
  useEffect(() => {
    if (!open || !hasCompleteIndex || loadingMore || showingImportsView) return;
    const minNeeded = isGridMode ? 12 : 40;
    let targetTotal = 0;
    for (const f of selectedFilters) {
      if (f === 'photos' || f === 'videos') {
        targetTotal += chat.mediaCounts?.media ?? Infinity;
      } else if (f === 'imports') {
        targetTotal += chat.importedCount ?? Infinity;
      } else {
        targetTotal += chat.mediaCounts?.[f] ?? Infinity;
      }
    }
    if (
      activeItems.length < minNeeded &&
      activeItems.length < targetTotal &&
      loadedShardsCount > 0 &&
      loadedShardsCount < mediaShards.length
    ) {
      loadNextShard();
    }
  }, [
    open,
    hasCompleteIndex,
    loadingMore,
    activeItems.length,
    loadedShardsCount,
    mediaShards.length,
    selectedFilters,
    showingImportsView,
    isGridMode,
    chat.mediaCounts,
    chat.importedCount,
    loadNextShard,
  ]);

  const rowCount = isGridMode ? Math.ceil(activeItems.length / 3) : activeItems.length;

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (isGridMode ? 124 : isStarredFilterActive ? 148 : 74),
    overscan: 8,
  });

  const filterKey = selectedFilters.join(',');
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [filterKey, chat.chatId]);

  useEffect(() => {
    currentLightboxIdRef.current =
      lightboxIndex >= 0 && lightboxItems[lightboxIndex]
        ? lightboxItems[lightboxIndex].id
        : null;
  }, [lightboxItems, lightboxIndex]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !hasCompleteIndex || loadingMore || loadedShardsCount >= mediaShards.length) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 1200) {
      loadNextShard();
    }
  }, [hasCompleteIndex, loadingMore, loadedShardsCount, mediaShards.length, loadNextShard]);

  const openGalleryLightbox = useCallback(
    (clickedItem: MediaIndexItem) => {
      pauseAllMedia();
      const seq = ++lightboxSeqRef.current;
      currentLightboxIdRef.current = clickedItem.id;
      const visualItems = activeItems
        .filter((it) => isPhotoItem(it) || isVideoItem(it) || isGifItem(it))
        .sort((a, b) => a.ts - b.ts || a.id - b.id);
      const clickedIdx = Math.max(0, visualItems.findIndex((it) => it.id === clickedItem.id));
      const mapped: LightboxItem[] = visualItems.map((it) => {
        const isVid = it.t === 3 || it.t === 13 || Boolean(it.m?.mime?.startsWith('video/'));
        return {
          id: it.id,
          ts: it.ts,
          sender: it.s || chat.name,
          fromMe: it.f,
          media: it.m,
          caption: it.cap || it.txt,
          isGif: it.t === 13,
          isVideo: isVid,
          thumbUri: getCachedThumb(it.m?.path),
          directUrl: resolveDirectMediaUrl(source, it.m),
        };
      });
      if (mapped.length === 0) {
        const isVid = clickedItem.t === 3 || clickedItem.t === 13 || Boolean(clickedItem.m?.mime?.startsWith('video/'));
        mapped.push({
          id: clickedItem.id,
          ts: clickedItem.ts,
          sender: clickedItem.s || chat.name,
          fromMe: clickedItem.f,
          media: clickedItem.m,
          caption: clickedItem.cap || clickedItem.txt,
          isGif: clickedItem.t === 13,
          isVideo: isVid,
          thumbUri: getCachedThumb(clickedItem.m?.path),
          directUrl: resolveDirectMediaUrl(source, clickedItem.m),
        });
      }
      setLightboxItems(mapped);
      setLightboxIndex(clickedIdx);

      // Hydrate full chronological chat gallery in background if more shards exist
      if (loadedShardsCount < mediaShards.length) {
        setLightboxLoading(true);
        loadChatVisualGallery(chat, source)
          .then((fullGallery) => {
            if (lightboxSeqRef.current !== seq || fullGallery.length === 0) return;
            const activeId = currentLightboxIdRef.current ?? clickedItem.id;
            const foundIdx = fullGallery.findIndex((x) => x.id === activeId);
            if (foundIdx >= 0) {
              setLightboxItems(fullGallery);
              setLightboxIndex(foundIdx);
            } else {
              const fallback = mapped[clickedIdx];
              const merged = fallback
                ? [...fullGallery, fallback].sort((a, b) => a.ts - b.ts || a.id - b.id)
                : fullGallery;
              setLightboxItems(merged);
              setLightboxIndex(Math.max(0, merged.findIndex((x) => x.id === activeId)));
            }
          })
          .catch(() => {})
          .finally(() => {
            if (lightboxSeqRef.current === seq) setLightboxLoading(false);
          });
      } else {
        setLightboxLoading(false);
      }
    },
    [activeItems, chat, source, loadedShardsCount, mediaShards.length],
  );

  const toggleTab = (id: DrawerFilter, additiveClick: boolean) => {
    if (id === 'imports') {
      // Imports history panel is standalone
      setSelectedFilters(['imports']);
      setMultiMode(false);
      return;
    }
    const useMulti = multiMode || additiveClick;
    if (!useMulti) {
      setSelectedFilters([id]);
      return;
    }
    setSelectedFilters((prev) => {
      const clean = prev.filter((x) => x !== 'imports');
      if (clean.includes(id)) {
        const next = clean.filter((x) => x !== id);
        return next.length > 0 ? next : [id];
      }
      return [...clean, id];
    });
  };

  if (!open) return null;

  const firstTs = chat.shards[0]?.minTs;
  const phoneDisplay = formatPhoneJid(chat.jid);
  const importKind = getChatImportKind(chat.importedCount, chat.phoneCount);
  const importBatches = chat.importBatches ?? [];
  const counts = chat.mediaCounts;
  const partialMediaSuffix = loadedShardsCount < mediaShards.length ? '+' : '';

  const tabs: { id: DrawerFilter; label: string; countText: string }[] = [
    {
      id: 'photos',
      label: 'Photos',
      countText: loadedBreakdown.photos > 0 ? `${loadedBreakdown.photos.toLocaleString()}${partialMediaSuffix}` : '',
    },
    {
      id: 'videos',
      label: 'Videos',
      countText: loadedBreakdown.videos > 0 ? `${loadedBreakdown.videos.toLocaleString()}${partialMediaSuffix}` : '',
    },
    {
      id: 'gifs',
      label: 'GIFs',
      countText: (counts ? counts.gifs : allItems.filter(isGifItem).length) > 0
        ? (counts ? counts.gifs : allItems.filter(isGifItem).length).toLocaleString()
        : '',
    },
    {
      id: 'voice',
      label: 'Voice',
      countText: (counts ? counts.voice : allItems.filter((x) => x.cats.includes('voice')).length) > 0
        ? (counts ? counts.voice : allItems.filter((x) => x.cats.includes('voice')).length).toLocaleString()
        : '',
    },
    {
      id: 'files',
      label: 'Files',
      countText: (counts ? counts.files : allItems.filter((x) => x.cats.includes('files')).length) > 0
        ? (counts ? counts.files : allItems.filter((x) => x.cats.includes('files')).length).toLocaleString()
        : '',
    },
    {
      id: 'links',
      label: 'Links',
      countText: (counts ? counts.links : allItems.filter((x) => x.cats.includes('links')).length) > 0
        ? (counts ? counts.links : allItems.filter((x) => x.cats.includes('links')).length).toLocaleString()
        : '',
    },
    {
      id: 'starred',
      label: 'Starred',
      countText: (() => {
        const total =
          counts?.starred !== undefined
            ? Math.max(0, counts.starred + starredDelta.added.length - starredDelta.removedSet.size)
            : allItems.filter((x) => x.cats.includes('starred')).length;
        return total > 0 ? total.toLocaleString() : '';
      })(),
    },
    {
      id: 'deleted',
      label: 'Deleted',
      countText: (counts ? counts.deleted : allItems.filter((x) => x.cats.includes('deleted')).length) > 0
        ? (counts ? counts.deleted : allItems.filter((x) => x.cats.includes('deleted')).length).toLocaleString()
        : '',
    },
    ...(importKind !== 'none'
      ? [
          {
            id: 'imports' as DrawerFilter,
            label: 'Imports',
            countText: String(importBatches.length || 1),
          },
        ]
      : []),
  ];

  const isPhotosAndVideos =
    selectedFilters.length === 2 &&
    selectedFilters.includes('photos') &&
    selectedFilters.includes('videos');

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--panel-bg)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header (NO common groups; clean direct shared tabs!) */}
        <div
          className={`flex items-center justify-between px-4 ${
            isWa ? 'border-b border-[var(--border-subtle)] py-3' : 'pt-3'
          }`}
        >
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-1)] text-[var(--text-main)] hover:bg-[var(--surface-2)]"
          >
            {isWa ? <X className="h-4.5 w-4.5" /> : <ArrowLeft className="h-5 w-5" />}
          </button>
          <span className="text-xs font-semibold text-[var(--text-dim)]">
            {isWa ? 'Contact info' : 'Chat Profile'}
          </span>
          <div className="w-9" />
        </div>

        {/* Profile Hero */}
        <div className="flex flex-col items-center px-4 pt-3 pb-3.5 text-center">
          <div className="flex h-18 w-18 items-center justify-center rounded-full bg-[#e15b5b] text-2xl font-bold text-white shadow-lg">
            {chat.isGroup ? <Users className="h-8 w-8" /> : chat.name.slice(0, 2).toUpperCase()}
          </div>
          <h3 className="mt-2.5 text-lg font-semibold text-[var(--text-main)]">{chat.name}</h3>
          <p className="text-xs text-[var(--text-dim)]">
            {chat.msgCount.toLocaleString()} messages · {chat.deletedCount.toLocaleString()} deleted
            {firstTs ? ` · since ${new Date(firstTs).toLocaleDateString()}` : ''}
          </p>

          <div className="mt-3 grid w-full grid-cols-4 gap-2 text-[11px]">
            <button
              onClick={() => {
                onSearchChat();
                onClose();
              }}
              className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] py-2 text-[var(--text-main)] hover:border-[var(--accent)]/60"
            >
              <Search className="h-4 w-4 text-[var(--accent)]" />
              <span>Search</span>
            </button>
            <button
              onClick={onTogglePin}
              className={`flex flex-col items-center gap-1 rounded-2xl border py-2 ${
                isPinned
                  ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-main)] hover:border-[var(--accent)]/60'
              }`}
            >
              <Pin className="h-4 w-4 text-[var(--accent)]" />
              <span>{isPinned ? 'Pinned' : 'Pin'}</span>
            </button>
            <button
              onClick={() => {
                onJumpFirst();
                onClose();
              }}
              className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] py-2 text-[var(--text-main)] hover:border-[var(--accent)]/60"
            >
              <Calendar className="h-4 w-4 text-[var(--accent)]" />
              <span>First Msg</span>
            </button>
            <button
              onClick={() => {
                setSelectedFilters(['deleted']);
                setMultiMode(false);
                onFilterDeleted();
              }}
              className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] py-2 text-rose-300 hover:border-rose-400/50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Deleted</span>
            </button>
          </div>
        </div>

        {/* Mobile / JID Info Card */}
        <div className="mx-4 mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3 text-xs space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--text-main)] truncate">{phoneDisplay}</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {chat.isGroup ? 'Group JID' : chat.jid.endsWith('@s.whatsapp.net') ? 'Phone Number' : 'WhatsApp ID'}
              </div>
            </div>
            {importKind === 'hybrid' && (
              <span className="shrink-0 rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                Hybrid (Phone + ZIP)
              </span>
            )}
            {importKind === 'imported' && (
              <span className="shrink-0 rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                Imported Only (ZIP)
              </span>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-white/5 pt-1.5 text-[11px] text-[var(--text-dim)]">
            <span>Photos &amp; Videos: {(counts?.media ?? chat.mediaCount).toLocaleString()}</span>
            <span>Edited: {chat.editedCount.toLocaleString()}</span>
            {importKind !== 'none' && (
              <span>ZIP: {(chat.importedCount ?? 0).toLocaleString()}</span>
            )}
          </div>
        </div>

        {/* Separate + Multi-Select Quick Controls */}
        <div className="mx-4 mb-1.5 flex items-center justify-between gap-1.5 text-[10.5px]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSelectedFilters(['photos', 'videos']);
                setMultiMode(true);
              }}
              className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                isPhotosAndVideos
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)] ring-1 ring-[var(--accent)]/50'
                  : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
              }`}
            >
              Photos + Videos
            </button>
            <button
              type="button"
              onClick={() => setMultiMode((v) => !v)}
              title="Pick multiple categories at once (or Ctrl+click any tab)"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                multiMode
                  ? 'bg-[var(--accent)] text-[var(--accent-btn-fg)]'
                  : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>{multiMode ? 'Multi ON' : 'Multi'}</span>
            </button>
          </div>
          {selectedFilters.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setSelectedFilters(['photos']);
                setMultiMode(false);
              }}
              className="text-[10.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              Reset ({selectedFilters.length})
            </button>
          )}
        </div>

        {/* Shared Category Pills (Separate + Multi-Select!) */}
        <div className="mx-4 mb-2 flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-1.5 text-[10.5px]">
          {tabs.map((t) => {
            const active = selectedFilters.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={(e) => toggleTab(t.id, e.ctrlKey || e.metaKey || e.shiftKey)}
                title={
                  t.id === 'imports'
                    ? 'Open import history & editable marks'
                    : multiMode
                      ? `Toggle ${t.label} in combined view`
                      : `View ${t.label} (Ctrl+click or turn on Multi to combine)`
                }
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)] ring-1 ring-[var(--accent)]/45'
                    : 'text-[var(--text-dim)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]'
                }`}
              >
                {multiMode && t.id !== 'imports' && active && <Check className="h-2.5 w-2.5" />}
                <span>{t.label}</span>
                {t.countText && <span className="opacity-75">({t.countText})</span>}
              </button>
            );
          })}
        </div>

        {/* In-drawer search bar for Starred messages */}
        {selectedFilters.includes('starred') && !showingImportsView && (
          <div className="mx-4 mb-2">
            <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <input
                type="text"
                value={starredQuery}
                onChange={(e) => setStarredQuery(e.target.value)}
                placeholder="Search starred messages..."
                className="w-full bg-transparent text-[11.5px] text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
              />
              {starredQuery && (
                <button
                  type="button"
                  onClick={() => setStarredQuery('')}
                  className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        {/* Complete History Progress Bar */}
        {!showingImportsView && (
          <div className="flex items-center justify-between px-4 pb-1.5 text-[10.5px] text-[var(--text-muted)]">
            <span>
              {hasCompleteIndex
                ? `${activeItems.length.toLocaleString()} shown · ${selectedFilters.join(' + ')}`
                : `Loaded window (${loadedMessages.length.toLocaleString()} msgs)`}
            </span>
            {hasCompleteIndex && loadedShardsCount < mediaShards.length && (
              <button
                type="button"
                onClick={loadAllRemainingShards}
                disabled={loadingMore}
                className="flex items-center gap-1 font-medium text-[var(--accent-fg)] hover:underline disabled:opacity-50"
              >
                {loadingMore ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                <span>
                  Load all ({loadedShardsCount}/{mediaShards.length})
                </span>
              </button>
            )}
          </div>
        )}

        {/* Imports History & Editable Custom Marks Tab */}
        {showingImportsView ? (
          <div className="gpu-scroll min-h-0 flex-1 space-y-2.5 px-4 pb-5 text-xs">
            <div className="rounded-xl border border-white/10 bg-[var(--surface-1)] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[var(--text-main)]">Message Badge Style</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => writeImportBadgeMode('simple')}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    badgeMode === 'simple'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)] ring-1 ring-[var(--accent)]/50'
                      : 'bg-[var(--canvas-bg)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  Simple ("imported")
                </button>
                <button
                  type="button"
                  onClick={() => writeImportBadgeMode('named')}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    badgeMode === 'named'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-[var(--canvas-bg)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  Named (Mark 1, 2…)
                </button>
              </div>
              <p className="text-[10.5px] text-[var(--text-muted)]">
                Rename any mark below — changes update message bubbles immediately!
              </p>
            </div>

            {importBatches.length === 0 ? (
              <div className="rounded-xl bg-[var(--surface-1)] p-3 text-[var(--text-dim)]">
                {(chat.importedCount ?? 0).toLocaleString()} imported message(s) in this chat. Rebuild index in WTSB to view full per-batch import dates.
              </div>
            ) : (
              importBatches.map((b) => {
                const currentMark = resolveBatchMark(chat.chatId, b.id, b.mark, markOverrides);
                const draft = markDrafts[b.id] ?? currentMark;
                return (
                  <div
                    key={b.id}
                    className="rounded-xl border border-indigo-500/25 bg-[var(--surface-1)] p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[var(--text-main)]">{b.source || 'ZIP Import'}</div>
                        <div className="text-[10.5px] text-[var(--text-dim)]">
                          Imported {b.importedAt ? new Date(b.importedAt).toLocaleString() : '—'}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                        {currentMark}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-[var(--text-dim)]">
                      <span>{b.msgCount.toLocaleString()} msgs</span>
                      <span>{b.mediaCount.toLocaleString()} media</span>
                      {b.minTs > 0 && b.maxTs > 0 && (
                        <span>
                          {new Date(b.minTs).toLocaleDateString()} – {new Date(b.maxTs).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draft}
                        maxLength={32}
                        onChange={(e) => setMarkDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))}
                        placeholder="Custom mark (e.g. Mark 1)"
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1 text-[11px] text-[var(--text-main)] outline-none focus:border-indigo-400"
                      />
                      <button
                        type="button"
                        onClick={() => writeMarkOverride(chat.chatId, b.id, draft)}
                        className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                      >
                        Save Mark
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="gpu-scroll min-h-0 flex-1 px-4 pb-5 text-xs"
          >
            {activeItems.length === 0 ? (
              <div className="py-12 text-center text-[var(--text-muted)]">
                {loadingMore ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                    Loading full chat history...
                  </span>
                ) : (
                  `No items match ${selectedFilters.join(' + ')} yet.`
                )}
              </div>
            ) : (
              <div
                style={{
                  height: `${virtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {virtualizer.getVirtualItems().map((vRow) => {
                  if (isGridMode) {
                    const base = vRow.index * 3;
                    const rowSlice = activeItems.slice(base, base + 3);
                    return (
                      <div
                        key={vRow.key}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${vRow.start}px)`,
                        }}
                        className="grid grid-cols-3 gap-1.5 pb-1.5"
                      >
                        {rowSlice.map((item, colIdx) => (
                          <MediaGridTile
                            key={`${item.id}:${colIdx}`}
                            item={item}
                            manifest={manifest}
                            source={source}
                            onClick={() => openGalleryLightbox(item)}
                          />
                        ))}
                      </div>
                    );
                  }

                  const item = activeItems[vRow.index];
                  const isVisual = isPhotoItem(item) || isVideoItem(item) || isGifItem(item);
                  const isDeletedCard = item.del && selectedFilters.includes('deleted');
                  const isStarredCard = item.star && selectedFilters.includes('starred') && !isDeletedCard;
                  const isVoiceCard = item.cats.includes('voice');
                  const isFileCard = item.cats.includes('files');
                  const isLinkCard = item.cats.includes('links') && Boolean(item.urls?.[0]);

                  return (
                    <div
                      key={vRow.key}
                      data-index={vRow.index}
                      ref={virtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      className="pb-2"
                    >
                      {isDeletedCard ? (
                        <button
                          onClick={() => {
                            onJumpToMsg(item.id, item.ts);
                            onClose();
                          }}
                          className="flex h-[66px] w-full items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-[#2a1721] px-3 py-2 text-left hover:bg-[#351c29]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 text-[10.5px] text-rose-300">
                              <span className="truncate font-medium">
                                {item.f ? 'You' : item.s || chat.name}
                                {item.delBy ? ` · del by ${item.delBy}` : ''}
                              </span>
                              <span className="shrink-0">
                                {new Date(item.ts).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-rose-100">
                              🚫 {item.txt || item.cap || item.m?.name || 'Deleted media/message'}
                            </div>
                          </div>
                        </button>
                      ) : isStarredCard ? (
                        <StarredMessageCard
                          item={item}
                          chatId={chat.chatId}
                          chatName={chat.name}
                          manifest={manifest}
                          source={source}
                          isManual={isManuallyStarred(chat.chatId, item.id)}
                          onJump={() => {
                            onJumpToMsg(item.id, item.ts);
                            onClose();
                          }}
                          onOpenMedia={() => openGalleryLightbox(item)}
                        />
                      ) : isVisual ? (
                        <button
                          onClick={() => openGalleryLightbox(item)}
                          className="flex h-[66px] w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2 text-left hover:bg-[var(--surface-2)]"
                        >
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-fg)]">
                            {isVideoItem(item) ? <Film className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium text-[var(--text-main)]">
                              {isGifItem(item) ? 'GIF' : isVideoItem(item) ? 'Video' : 'Photo'} · {item.m?.name || 'Media'}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {formatBytes(item.m?.size || 0)}
                              {item.m?.dur ? ` · ${formatDuration(item.m.dur)}` : ''} ·{' '}
                              {new Date(item.ts).toLocaleDateString()}
                            </div>
                          </div>
                        </button>
                      ) : isVoiceCard ? (
                        <div className="flex h-[66px] w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2.5 hover:bg-[var(--surface-2)]">
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToMsg(item.id, item.ts);
                              onClose();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <Mic className="h-4 w-4 shrink-0 text-emerald-400" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[var(--text-main)]">
                                {item.f ? 'Sent Voice' : 'Received Voice'} ({formatDuration(item.m?.dur || 0)}) ·{' '}
                                <span className="text-[10px] text-[var(--text-muted)]">
                                  {new Date(item.ts).toLocaleDateString()}
                                </span>
                              </div>
                              {item.tr && (
                                <div className="truncate text-[11px] text-[var(--text-dim)]">{item.tr}</div>
                              )}
                            </div>
                          </button>
                          {(() => {
                            const url = resolveDirectMediaUrl(source, item.m);
                            return url ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerFileDownload(url, item.m?.name);
                                }}
                                title="Download voice note"
                                className="shrink-0 rounded-lg bg-[var(--canvas-bg)] p-1.5 text-[var(--text-dim)] hover:text-[var(--accent-fg)]"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            ) : null;
                          })()}
                        </div>
                      ) : isFileCard ? (
                        <div className="flex h-[66px] w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2.5 hover:bg-[var(--surface-2)]">
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToMsg(item.id, item.ts);
                              onClose();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <FileText className="h-5 w-5 shrink-0 text-amber-400" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-[var(--text-main)]">
                                {item.m?.name || 'Document'}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {formatBytes(item.m?.size || 0)} · {new Date(item.ts).toLocaleDateString()}
                              </div>
                            </div>
                          </button>
                          {(() => {
                            const url = resolveDirectMediaUrl(source, item.m);
                            return url ? (
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openFileInNewTab(url);
                                  }}
                                  title="Open document"
                                  className="rounded-lg bg-[var(--canvas-bg)] p-1.5 text-[var(--text-dim)] hover:text-[var(--accent-fg)]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    triggerFileDownload(url, item.m?.name);
                                  }}
                                  title="Download document"
                                  className="rounded-lg bg-[var(--canvas-bg)] p-1.5 text-[var(--text-dim)] hover:text-[var(--accent-fg)]"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : null;
                          })()}
                        </div>
                      ) : isLinkCard ? (
                        <button
                          onClick={() => {
                            onJumpToMsg(item.id, item.ts);
                            onClose();
                          }}
                          className="flex h-[66px] w-full items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2.5 text-left hover:bg-[var(--surface-2)]"
                        >
                          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sky-300">{item.urls?.[0]}</div>
                            <div className="truncate text-[10px] text-[var(--text-muted)]">
                              {new Date(item.ts).toLocaleString()}
                            </div>
                          </div>
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            onJumpToMsg(item.id, item.ts);
                            onClose();
                          }}
                          className="flex h-[66px] w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2.5 text-left hover:bg-[var(--surface-2)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[var(--text-main)]">
                              {item.txt || item.cap || item.m?.name || 'Message'}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {new Date(item.ts).toLocaleDateString()}
                            </div>
                          </div>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </aside>

      <MediaLightbox
        items={lightboxItems}
        index={lightboxIndex}
        onChangeIndex={setLightboxIndex}
        onClose={() => {
          lightboxSeqRef.current += 1;
          setLightboxLoading(false);
          setLightboxIndex(-1);
        }}
        manifest={manifest}
        source={source}
        loadingGallery={lightboxLoading}
        onJumpToChat={(msgId, ts) => {
          onJumpToMsg(msgId, ts);
          onClose();
        }}
      />
    </div>
  );
}
