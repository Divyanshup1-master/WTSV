import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Pin,
  Play,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  getCachedThumb,
  loadMediaShard,
  resolveDirectMediaUrl,
  type DataSource,
  type PinnedMsgRef,
} from '../db';
import { useThumbUrl } from '../hooks/useThumbUrl';
import type {
  ChatMessage,
  ChatSummary,
  Manifest,
  MediaCategory,
  MediaIndexItem,
  MediaMeta,
} from '../types';
import {
  getChatStarredDelta,
  isManuallyStarred,
  toggleManualStar,
  useViewerState,
} from '../viewerState';
import type { LightboxItem } from './MediaLightbox';

export type ChatDockTab = 'pinned' | 'starred';

interface Props {
  tab: ChatDockTab;
  onChangeTab: (tab: ChatDockTab) => void;
  onClose: () => void;
  chat: ChatSummary;
  manifest: Manifest | null;
  source: DataSource | null;
  pinnedMsgs: PinnedMsgRef[];
  visibleMessages: ChatMessage[];
  onUnpinMsg: (msgId: number) => void;
  onJumpToMsg: (msgId: number, ts: number) => void;
  onOpenMediaItem: (item: LightboxItem) => void;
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

function formatDateShort(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function formatTimeShort(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function isVisualMediaMeta(t: number, m?: MediaMeta): boolean {
  if (!m) return false;
  if (t === 2 || t === 9 || t === 20) return false;
  const mime = m.mime || '';
  if (mime.startsWith('audio/')) return false;
  return t === 1 || t === 3 || t === 13 || mime.startsWith('image/') || mime.startsWith('video/');
}

function isVideoMeta(t: number, m?: MediaMeta): boolean {
  return t === 3 || t === 13 || Boolean(m?.mime?.startsWith('video/'));
}

function fallbackStarredFromWindow(visibleMessages: ChatMessage[]): MediaIndexItem[] {
  const items: MediaIndexItem[] = [];
  for (let i = visibleMessages.length - 1; i >= 0; i--) {
    const m = visibleMessages[i];
    if (!m.star) continue;
    const cats: MediaCategory[] = ['starred'];
    if (m.m) {
      const mime = m.m.mime || '';
      if (m.t === 13) cats.push('gifs');
      else if (m.t === 2 || mime.startsWith('audio/')) cats.push('voice');
      else if (m.t === 9 || (!mime.startsWith('image/') && !mime.startsWith('video/') && m.t !== 20))
        cats.push('files');
      else if (m.t !== 20) cats.push('media');
    }
    items.push({
      id: m.id,
      ts: m.ts,
      t: m.t,
      f: m.f,
      cats,
      s: m.s,
      m: m.m,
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

function DockMediaThumb({
  msgId,
  ts,
  sender,
  fromMe,
  msgType,
  media,
  caption,
  manifest,
  source,
  onOpenMediaItem,
}: {
  msgId: number;
  ts: number;
  sender: string;
  fromMe: boolean;
  msgType: number;
  media: MediaMeta;
  caption?: string;
  manifest: Manifest | null;
  source: DataSource | null;
  onOpenMediaItem: (item: LightboxItem) => void;
}) {
  const thumbUri = useThumbUrl(media.path, manifest, source);
  const directUrl = resolveDirectMediaUrl(source, media);
  const isVid = isVideoMeta(msgType, media);
  const isGif = msgType === 13;
  const isLocalSource = source?.kind === 'local-http' || source?.kind === 'directory';
  const [imgFailed, setImgFailed] = useState(false);
  const previewSrc = thumbUri || (!isVid && !imgFailed ? directUrl : null);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpenMediaItem({
          id: msgId,
          ts,
          sender,
          fromMe,
          media,
          caption,
          isGif,
          isVideo: isVid,
          thumbUri: thumbUri || getCachedThumb(media.path),
          directUrl,
        });
      }}
      className="relative mb-1.5 block w-full overflow-hidden rounded-lg bg-black/40 text-left hover:opacity-95"
    >
      {previewSrc ? (
        <img
          src={previewSrc}
          alt={media.name || 'Media'}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="max-h-40 w-full object-cover"
        />
      ) : isVid && isLocalSource && directUrl ? (
        <video
          src={`${directUrl}#t=0.4`}
          preload="metadata"
          muted
          playsInline
          className="pointer-events-none max-h-40 w-full object-cover"
        />
      ) : (
        <div className="flex h-20 w-full items-center justify-center gap-1.5 px-2 text-[11px] text-white/75">
          {isVid ? <Film className="h-4 w-4 shrink-0" /> : <ImageIcon className="h-4 w-4 shrink-0" />}
          <span className="truncate">{media.name || 'Media preview'}</span>
        </div>
      )}
      {isVid && (
        <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
          <Play className="h-2.5 w-2.5 fill-current" />
          <span>{isGif ? 'GIF' : media.dur ? formatDuration(media.dur) : 'Video'}</span>
        </div>
      )}
    </button>
  );
}

function PinnedDockCard({
  pin,
  pinNumber,
  liveMsg,
  chatName,
  manifest,
  source,
  onJump,
  onUnpin,
  onOpenMediaItem,
}: {
  pin: PinnedMsgRef;
  pinNumber: number;
  liveMsg?: ChatMessage;
  chatName: string;
  manifest: Manifest | null;
  source: DataSource | null;
  onJump: () => void;
  onUnpin: () => void;
  onOpenMediaItem: (item: LightboxItem) => void;
}) {
  const isMe = pin.f !== undefined ? pin.f : liveMsg ? liveMsg.f : false;
  const senderName = pin.s ?? liveMsg?.s;
  const msgType = pin.t ?? liveMsg?.t ?? 0;
  const media = pin.m ?? liveMsg?.m;
  const isVisual = isVisualMediaMeta(msgType, media);
  const isVoice = msgType === 2 || Boolean(media?.mime?.startsWith('audio/'));
  const isDoc = msgType === 9 || (Boolean(media) && !isVisual && !isVoice && msgType !== 20);
  const bodyText = liveMsg ? liveMsg.txt || liveMsg.cap || liveMsg.tr || pin.preview : pin.preview;
  const displaySender = isMe ? 'You' : senderName || chatName;

  return (
    <div
      data-dock-align={isMe ? 'right' : 'left'}
      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
    >
      <div
        className={`mb-1 flex max-w-[92%] items-center gap-1.5 text-[10px] ${
          isMe ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[var(--accent-soft)] px-1.5 py-px font-bold text-[var(--accent-fg)]">
          #{pinNumber}
        </span>
        <span className="truncate font-semibold text-[var(--text-main)]">{displaySender}</span>
        <button
          type="button"
          onClick={onJump}
          title="Jump to this pinned message in live chat"
          className="shrink-0 text-[var(--text-muted)] hover:text-[var(--accent-fg)]"
        >
          {formatDateShort(pin.ts)} ›
        </button>
      </div>

      <div
        onClick={onJump}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onJump();
          }
        }}
        className={`w-fit max-w-[90%] cursor-pointer rounded-xl px-2.5 py-2 text-xs shadow-sm transition-opacity hover:opacity-95 ${
          isMe
            ? 'rounded-tr-xs bg-[var(--msg-out)] text-[#f5f5f5]'
            : 'rounded-tl-xs bg-[var(--msg-in)] text-[#f5f5f5]'
        }`}
      >
        {isVisual && media && (
          <DockMediaThumb
            msgId={pin.id}
            ts={pin.ts}
            sender={displaySender}
            fromMe={isMe}
            msgType={msgType}
            media={media}
            caption={bodyText}
            manifest={manifest}
            source={source}
            onOpenMediaItem={onOpenMediaItem}
          />
        )}

        {isVoice && (
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] text-white/90">
            <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Voice note ({formatDuration(media?.dur || 0)})</span>
          </div>
        )}

        {isDoc && media && (
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] text-white/90">
            <FileText className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">{media.name || 'Document'}</span>
            {media.size ? <span className="shrink-0 opacity-70">· {formatBytes(media.size)}</span> : null}
          </div>
        )}

        {bodyText && (
          <div className="whitespace-pre-wrap break-words text-left text-[12px] leading-relaxed">
            {bodyText}
          </div>
        )}

        <div className="mt-1.5 flex items-center justify-between gap-3 text-[10px] text-[var(--msg-meta)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onUnpin();
            }}
            title="Unpin message (saved permanently)"
            className="rounded px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--accent-fg)] opacity-80 hover:bg-black/30 hover:opacity-100"
          >
            Unpin
          </button>
          <span className="inline-flex items-center gap-1">
            <Pin className="h-2.5 w-2.5" />
            <span>{formatTimeShort(pin.ts)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function StarredDockCard({
  item,
  chatId,
  chatName,
  manifest,
  source,
  isManual,
  onJump,
  onOpenMediaItem,
}: {
  item: MediaIndexItem;
  chatId: number;
  chatName: string;
  manifest: Manifest | null;
  source: DataSource | null;
  isManual: boolean;
  onJump: () => void;
  onOpenMediaItem: (item: LightboxItem) => void;
}) {
  const isMe = Boolean(item.f);
  const displaySender = isMe ? 'You' : item.s || chatName;
  const isVisual = isVisualMediaMeta(item.t, item.m);
  const isVoice = item.cats.includes('voice') || item.t === 2 || Boolean(item.m?.mime?.startsWith('audio/'));
  const isDoc =
    item.cats.includes('files') ||
    item.t === 9 ||
    (Boolean(item.m) && !isVisual && !isVoice && item.t !== 20);
  const bodyText = item.txt || item.cap || item.tr || '';

  return (
    <div
      data-dock-align={isMe ? 'right' : 'left'}
      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
    >
      <div
        className={`mb-1 flex max-w-[92%] items-center gap-1.5 text-[10px] ${
          isMe ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <span className="truncate font-semibold text-[var(--text-main)]">{displaySender}</span>
        {isManual && (
          <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-px text-[8.5px] font-bold text-amber-300">
            Manual
          </span>
        )}
        <button
          type="button"
          onClick={onJump}
          title="Jump to this starred message in live chat"
          className="shrink-0 text-[var(--text-muted)] hover:text-[var(--accent-fg)]"
        >
          {formatDateShort(item.ts)} ›
        </button>
      </div>

      <div
        onClick={onJump}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onJump();
          }
        }}
        className={`w-fit max-w-[90%] cursor-pointer rounded-xl px-2.5 py-2 text-xs shadow-sm transition-opacity hover:opacity-95 ${
          isMe
            ? 'rounded-tr-xs bg-[var(--msg-out)] text-[#f5f5f5]'
            : 'rounded-tl-xs bg-[var(--msg-in)] text-[#f5f5f5]'
        }`}
      >
        {isVisual && item.m && (
          <DockMediaThumb
            msgId={item.id}
            ts={item.ts}
            sender={displaySender}
            fromMe={isMe}
            msgType={item.t}
            media={item.m}
            caption={bodyText}
            manifest={manifest}
            source={source}
            onOpenMediaItem={onOpenMediaItem}
          />
        )}

        {isVoice && (
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] text-white/90">
            <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Voice note ({formatDuration(item.m?.dur || 0)})</span>
          </div>
        )}

        {isDoc && item.m && (
          <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] text-white/90">
            <FileText className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">{item.m.name || 'Document'}</span>
            {item.m.size ? <span className="shrink-0 opacity-70">· {formatBytes(item.m.size)}</span> : null}
          </div>
        )}

        {bodyText && (
          <div className="whitespace-pre-wrap break-words text-left text-[12px] leading-relaxed">
            {bodyText}
          </div>
        )}

        <div className="mt-1.5 flex items-center justify-between gap-3 text-[10px] text-[var(--msg-meta)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleManualStar(chatId, item, Boolean(item.star && !isManual));
            }}
            title="Remove star (saved permanently)"
            className="rounded px-1.5 py-0.5 text-[9.5px] font-medium text-amber-200/90 opacity-80 hover:bg-black/30 hover:opacity-100"
          >
            Unstar
          </button>
          <span className="inline-flex items-center gap-1">
            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
            <span>{formatTimeShort(item.ts)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function ChatDockPanel({
  tab,
  onChangeTab,
  onClose,
  chat,
  manifest,
  source,
  pinnedMsgs,
  visibleMessages,
  onUnpinMsg,
  onJumpToMsg,
  onOpenMediaItem,
}: Props) {
  useViewerState();
  const [pinnedQuery, setPinnedQuery] = useState('');
  const [starredQuery, setStarredQuery] = useState('');
  const [manualOnly, setManualOnly] = useState(false);

  const [loadedShardsCount, setLoadedShardsCount] = useState(0);
  const [shardItems, setShardItems] = useState<MediaIndexItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const autoPullCountRef = useRef(0);
  const pinnedScrollRef = useRef<HTMLDivElement>(null);
  const starredScrollRef = useRef<HTMLDivElement>(null);

  const mediaShards = useMemo(() => chat.mediaShards ?? [], [chat.mediaShards]);
  const hasCompleteIndex = mediaShards.length > 0;

  const liveMsgById = useMemo(() => {
    const map = new Map<number, ChatMessage>();
    for (const m of visibleMessages) map.set(m.id, m);
    return map;
  }, [visibleMessages]);

  // Reset shard cache cleanly when switching chats
  useEffect(() => {
    setShardItems([]);
    setLoadedShardsCount(0);
    autoPullCountRef.current = 0;
    setPinnedQuery('');
    setStarredQuery('');
    setManualOnly(false);
  }, [chat.chatId]);

  // Load first media shard when Starred tab opens (or chat changes while on Starred)
  useEffect(() => {
    if (tab !== 'starred' || mediaShards.length === 0 || loadedShardsCount > 0) return;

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
  }, [tab, chat.chatId, mediaShards, loadedShardsCount, source]);

  const loadNextShard = useCallback(async () => {
    if (loadingMore || loadedShardsCount >= mediaShards.length) return;
    setLoadingMore(true);
    try {
      const next = await loadMediaShard(chat.chatId, mediaShards[loadedShardsCount], source);
      setShardItems((prev) => [...prev, ...next]);
      setLoadedShardsCount((n) => n + 1);
    } catch {
      // ignore transient shard error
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
  const totalStarredCount = Math.max(
    0,
    (chat.mediaCounts?.starred ?? 0) + starredDelta.added.length - starredDelta.removedSet.size,
  );

  const allStarredItems = useMemo(() => {
    const base = hasCompleteIndex ? shardItems : fallbackStarredFromWindow(visibleMessages);
    const out: MediaIndexItem[] = [];
    const seenIds = new Set<number>();

    // Manual stars merged first so newly starred items appear immediately
    for (const a of starredDelta.added) {
      if (starredDelta.removedSet.has(a.id) || seenIds.has(a.id)) continue;
      seenIds.add(a.id);
      const fromBase = base.find((it) => it.id === a.id);
      if (fromBase) {
        out.push({
          ...fromBase,
          star: true,
          cats: fromBase.cats.includes('starred')
            ? fromBase.cats
            : [...fromBase.cats, 'starred' as MediaCategory],
        });
      } else {
        const cats: MediaCategory[] = ['starred'];
        if (a.m) {
          const mime = a.m.mime || '';
          if (a.t === 13) cats.push('gifs');
          else if (a.t === 2 || mime.startsWith('audio/')) cats.push('voice');
          else if (a.t === 9 || (!mime.startsWith('image/') && !mime.startsWith('video/') && a.t !== 20))
            cats.push('files');
          else if (a.t !== 20) cats.push('media');
        }
        out.push({
          id: a.id,
          ts: a.ts,
          t: a.t,
          f: a.f,
          cats,
          s: a.s,
          m: a.m,
          tr: a.tr,
          cap: a.cap,
          txt: a.txt,
          star: true,
        });
      }
    }

    for (const it of base) {
      if (seenIds.has(it.id)) continue;
      if (starredDelta.removedSet.has(it.id)) continue;
      if (!it.cats.includes('starred') && !it.star) continue;
      seenIds.add(it.id);
      out.push(it);
    }

    return out.sort((a, b) => b.ts - a.ts || b.id - a.id);
  }, [hasCompleteIndex, shardItems, visibleMessages, starredDelta.added, starredDelta.removedSet]);

  const filteredStarred = useMemo(() => {
    const q = starredQuery.trim().toLowerCase();
    return allStarredItems.filter((it) => {
      if (manualOnly && !isManuallyStarred(chat.chatId, it.id)) return false;
      if (!q) return true;
      const hay = `${it.txt || ''} ${it.cap || ''} ${it.tr || ''} ${it.s || ''} ${it.m?.name || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allStarredItems, starredQuery, manualOnly, chat.chatId]);

  // Pinned tab follows real Telegram/chat order: oldest (#1) at TOP → newest (#N) at BOTTOM
  const orderedPinned = useMemo(
    () => [...pinnedMsgs].sort((a, b) => a.ts - b.ts || a.id - b.id),
    [pinnedMsgs],
  );

  const filteredPinned = useMemo(() => {
    const q = pinnedQuery.trim().toLowerCase();
    if (!q) return orderedPinned;
    return orderedPinned.filter((p) => {
      const live = liveMsgById.get(p.id);
      const hay = `${p.preview || ''} ${live?.txt || ''} ${live?.cap || ''} ${p.s || live?.s || ''} ${p.m?.name || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [orderedPinned, pinnedQuery, liveMsgById]);

  // Auto-scroll Pinned tab to the bottom so the newest pinned message is visible immediately
  useEffect(() => {
    if (tab !== 'pinned' || pinnedQuery.trim()) return;
    const el = pinnedScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [tab, chat.chatId, orderedPinned.length, pinnedQuery]);

  // Sparse auto-pull: up to 8 shards per pass when fewer than 40 starred items loaded
  useEffect(() => {
    if (
      tab !== 'starred' ||
      !hasCompleteIndex ||
      loadingMore ||
      manualOnly ||
      starredQuery.trim()
    ) {
      return;
    }
    if (
      allStarredItems.length < 40 &&
      allStarredItems.length < totalStarredCount &&
      loadedShardsCount > 0 &&
      loadedShardsCount < mediaShards.length &&
      autoPullCountRef.current < 8
    ) {
      autoPullCountRef.current += 1;
      loadNextShard();
    }
  }, [
    tab,
    hasCompleteIndex,
    loadingMore,
    manualOnly,
    starredQuery,
    allStarredItems.length,
    totalStarredCount,
    loadedShardsCount,
    mediaShards.length,
    loadNextShard,
  ]);

  const handleStarredScroll = useCallback(() => {
    const el = starredScrollRef.current;
    if (!el || !hasCompleteIndex || loadingMore || loadedShardsCount >= mediaShards.length) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 1200) {
      loadNextShard();
    }
  }, [hasCompleteIndex, loadingMore, loadedShardsCount, mediaShards.length, loadNextShard]);

  const starredVirtualizer = useVirtualizer({
    count: filteredStarred.length,
    getScrollElement: () => starredScrollRef.current,
    estimateSize: () => 136,
    overscan: 6,
  });

  return (
    <aside
      aria-label="Pinned and starred side panel"
      className="flex h-full min-h-0 w-[330px] max-w-[92vw] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--sidebar-bg)] max-[1199px]:absolute max-[1199px]:inset-y-0 max-[1199px]:right-0 max-[1199px]:z-30 max-[1199px]:shadow-2xl xl:w-[356px]"
    >
      {/* Header with 2 instant tabs + close button */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-2.5 pt-2.5 pb-2">
        <div className="flex items-center gap-1.5">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-[var(--canvas-bg)] p-1">
            <button
              type="button"
              onClick={() => onChangeTab('pinned')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold transition-colors ${
                tab === 'pinned'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              <span>Pinned ({pinnedMsgs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('starred')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold transition-colors ${
                tab === 'starred'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${tab === 'starred' ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span>Starred ({totalStarredCount.toLocaleString()})</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close side panel"
            title="Close side panel"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-dim)] hover:bg-[var(--surface-2)] hover:text-[var(--text-main)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1.5 px-1 text-[10px] text-[var(--text-muted)]">
          Click any message to jump in live chat · Panel stays open
        </p>
      </div>

      {tab === 'pinned' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {pinnedMsgs.length > 0 && (
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-2.5 py-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={pinnedQuery}
                  onChange={(e) => setPinnedQuery(e.target.value)}
                  placeholder="Search pinned messages..."
                  className="w-full min-w-0 bg-transparent text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
                />
                {pinnedQuery && (
                  <button
                    type="button"
                    onClick={() => setPinnedQuery('')}
                    className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div ref={pinnedScrollRef} className="gpu-scroll min-h-0 flex-1 space-y-3 px-2.5 py-3">
            {filteredPinned.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-1)] text-[var(--text-muted)]">
                  <Pin className="h-5 w-5" />
                </div>
                <p className="text-xs font-medium text-[var(--text-main)]">
                  {pinnedMsgs.length === 0 ? 'No pinned messages yet' : 'No matching pinned messages'}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {pinnedMsgs.length === 0
                    ? 'Hover any message in chat and click the Pin icon to save it here.'
                    : 'Try clearing the search box above.'}
                </p>
              </div>
            ) : (
              filteredPinned.map((pin) => {
                const origIdx = orderedPinned.findIndex((p) => p.id === pin.id);
                const pinNumber = origIdx >= 0 ? origIdx + 1 : 1;
                return (
                  <PinnedDockCard
                    key={pin.id}
                    pin={pin}
                    pinNumber={pinNumber}
                    liveMsg={liveMsgById.get(pin.id)}
                    chatName={chat.name}
                    manifest={manifest}
                    source={source}
                    onJump={() => onJumpToMsg(pin.id, pin.ts)}
                    onUnpin={() => onUnpinMsg(pin.id)}
                    onOpenMediaItem={onOpenMediaItem}
                  />
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Starred toolbar: search + All | Manual filter + Load all */}
          <div className="shrink-0 space-y-2 border-b border-[var(--border-subtle)] px-2.5 py-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <input
                type="text"
                value={starredQuery}
                onChange={(e) => setStarredQuery(e.target.value)}
                placeholder="Search starred messages..."
                className="w-full min-w-0 bg-transparent text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
              />
              {starredQuery && (
                <button
                  type="button"
                  onClick={() => setStarredQuery('')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setManualOnly(false)}
                  className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                    !manualOnly
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setManualOnly(true)}
                  className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                    manualOnly
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  Manual ({starredDelta.added.length})
                </button>
              </div>
              <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <span>{filteredStarred.length} shown</span>
                {hasCompleteIndex && loadedShardsCount < mediaShards.length && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={loadAllRemainingShards}
                    className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading...' : 'Load all'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div
            ref={starredScrollRef}
            onScroll={handleStarredScroll}
            className="gpu-scroll min-h-0 flex-1 px-2.5 py-3"
          >
            {loadingMore && filteredStarred.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                <span>Loading starred messages...</span>
              </div>
            ) : filteredStarred.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-1)] text-[var(--text-muted)]">
                  <Star className="h-5 w-5" />
                </div>
                <p className="text-xs font-medium text-[var(--text-main)]">
                  No starred messages match
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Hover any message in chat and click ★ to star it permanently.
                </p>
              </div>
            ) : (
              <div
                style={{
                  height: `${starredVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {starredVirtualizer.getVirtualItems().map((vRow) => {
                  const item = filteredStarred[vRow.index];
                  if (!item) return null;
                  const manual = isManuallyStarred(chat.chatId, item.id);
                  return (
                    <div
                      key={item.id}
                      data-index={vRow.index}
                      ref={starredVirtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translate3d(0, ${vRow.start}px, 0)`,
                      }}
                      className="pb-3"
                    >
                      <StarredDockCard
                        item={item}
                        chatId={chat.chatId}
                        chatName={chat.name}
                        manifest={manifest}
                        source={source}
                        isManual={manual}
                        onJump={() => onJumpToMsg(item.id, item.ts)}
                        onOpenMediaItem={onOpenMediaItem}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {loadingMore && filteredStarred.length > 0 && (
              <div className="flex items-center justify-center gap-1.5 py-2 text-[11px] text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                <span>Scanning more shards...</span>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
