import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowLeft,
  Calendar,
  CheckCheck,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Images,
  Keyboard,
  LayoutList,
  Loader2,
  MapPin,
  Maximize2,
  Mic,
  MoreVertical,
  Palette,
  Pin,
  Play,
  Repeat,
  Search,
  SlidersHorizontal,
  Star,
  Sticker,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  getCachedThumb,
  getPinnedMessages,
  loadShard,
  resolveDirectMediaUrl,
  setPinnedMessages,
  type DataSource,
  type PinnedMsgRef,
  type WallpaperTheme,
} from '../db';
import {
  getNotoAnimatedEmojiUrl,
  markAnimatedEmojiFailed,
  parseEmojiOnlyMessage,
} from '../emojiUtils';
import { useThumbUrl } from '../hooks/useThumbUrl';
import {
  formatPhoneJid,
  getChatImportKind,
  readImportBadgeMode,
  readMarkOverrides,
  resolveBatchMark,
} from '../importPrefs';
import { loadChatVisualGallery, openFileInNewTab, triggerFileDownload } from '../mediaGallery';
import { pauseAllMedia } from '../mediaPlayback';
import type { ChatMessage, ChatSummary, ImportBadgeMode, Manifest, MediaCategory } from '../types';
import { useUiTheme, type EmojiAnimLevel } from '../uiTheme';
import {
  getChatStarredDelta,
  isEffectivelyStarred,
  savePinnedMessagesPermanent,
  toggleManualStar,
  useViewerState,
} from '../viewerState';
import { ChatDockPanel, type ChatDockTab } from './ChatDockPanel';
import { ChatInfoDrawer } from './ChatInfoDrawer';
import { ExportChatModal } from './ExportChatModal';
import { MediaLightbox, type LightboxItem } from './MediaLightbox';

export interface MessageViewHandle {
  focusInChatSearch: () => void;
  toggleDock: (tab: ChatDockTab) => void;
  openInfo: (tab: MediaCategory) => void;
  toggleDatePop: () => void;
  openExport: () => void;
  jumpFirst: () => void;
  jumpLatest: () => void;
  scrollPage: (dir: -1 | 1) => void;
  isLightboxOpen: () => boolean;
  handleEscape: () => boolean;
}

interface Props {
  chat: ChatSummary;
  manifest: Manifest | null;
  source: DataSource | null;
  isPinned: boolean;
  onTogglePin: () => void;
  wallpaper: WallpaperTheme;
  onCycleWallpaper: () => void;
  jumpTargetTs?: number | null;
  jumpTargetMsgId?: number | null;
  onBackMobile: () => void;
  onSearchThisChat: (initialQuery?: string) => void;
  onOpenShortcuts?: () => void;
}

type TimelineEntry =
  | { kind: 'single'; msg: ChatMessage; firstIdx: number }
  | { kind: 'album'; msgs: ChatMessage[]; firstIdx: number };

function isVisualPhotoOrVideo(m: ChatMessage): boolean {
  if (!m.m) return false;
  if (m.t === 20 || m.t === 13 || m.t === 2 || m.t === 9) return false;
  const mime = m.m.mime || '';
  if (mime.startsWith('audio/')) return false;
  return m.t === 1 || m.t === 3 || mime.startsWith('image/') || mime.startsWith('video/');
}

function isAlbumEligible(m: ChatMessage): boolean {
  if (!isVisualPhotoOrVideo(m)) return false;
  if ((m.cap || m.txt || '').trim()) return false;
  if (m.q || m.del || m.vo || m.ed) return false;
  if (m.rx && m.rx.length > 0) return false;
  return true;
}

function buildTimelineEntries(messages: ChatMessage[], enabled: boolean): TimelineEntry[] {
  if (!enabled) {
    return messages.map((msg, idx) => ({ kind: 'single', msg, firstIdx: idx }));
  }
  const entries: TimelineEntry[] = [];
  let i = 0;
  while (i < messages.length) {
    const cur = messages[i];
    if (!isAlbumEligible(cur)) {
      entries.push({ kind: 'single', msg: cur, firstIdx: i });
      i += 1;
      continue;
    }
    const dayStr = new Date(cur.ts).toDateString();
    const senderKey = cur.s || '';
    const group: ChatMessage[] = [cur];
    let j = i + 1;
    while (j < messages.length) {
      const next = messages[j];
      const prev = group[group.length - 1];
      if (!isAlbumEligible(next)) break;
      if (next.f !== cur.f || (next.s || '') !== senderKey) break;
      if (new Date(next.ts).toDateString() !== dayStr) break;
      if (Math.abs(next.ts - prev.ts) > 90_000) break;
      group.push(next);
      j += 1;
    }
    if (group.length >= 2) {
      entries.push({ kind: 'album', msgs: group, firstIdx: i });
    } else {
      entries.push({ kind: 'single', msg: cur, firstIdx: i });
    }
    i = j;
  }
  return entries;
}

function getFileExtension(name?: string | null, path?: string | null): string {
  const src = (name || path || '').split('?')[0];
  const idx = src.lastIndexOf('.');
  if (idx >= 0 && idx < src.length - 1) {
    return src.slice(idx + 1).toUpperCase().slice(0, 5);
  }
  return 'FILE';
}

function toLightboxItem(
  msg: ChatMessage,
  chatName: string,
  source: DataSource | null,
  thumbOverride?: string,
): LightboxItem {
  const m = msg.m;
  const isGif = msg.t === 13;
  const isVideo = msg.t === 3 || msg.t === 13 || Boolean(m?.mime?.startsWith('video/'));
  return {
    id: msg.id,
    ts: msg.ts,
    sender: msg.s || chatName,
    fromMe: msg.f,
    media: m,
    caption: msg.cap || msg.txt,
    isGif,
    isVideo,
    thumbUri: thumbOverride || getCachedThumb(m?.path),
    directUrl: resolveDirectMediaUrl(source, m),
  };
}

function JumboEmoji({
  grapheme,
  sizePx,
  animLevel,
}: {
  grapheme: string;
  sizePx: number;
  animLevel: EmojiAnimLevel;
}) {
  const [animFailed, setAnimFailed] = useState(false);
  const animUrl = animLevel === 2 && !animFailed ? getNotoAnimatedEmojiUrl(grapheme) : null;

  if (animUrl) {
    return (
      <img
        src={animUrl}
        alt={grapheme}
        draggable={false}
        style={{ width: sizePx, height: sizePx }}
        onError={() => {
          markAnimatedEmojiFailed(grapheme);
          setAnimFailed(true);
        }}
        className="inline-block select-none object-contain align-middle"
      />
    );
  }

  return (
    <span
      style={{ fontSize: sizePx, lineHeight: 1.15 }}
      className={`inline-block select-text align-middle ${
        animLevel === 1 ? 'emoji-subtle-anim' : ''
      }`}
    >
      {grapheme}
    </span>
  );
}

function AlbumTile({
  msg,
  manifest,
  source,
  extraCount,
  className,
  onClick,
}: {
  msg: ChatMessage;
  manifest: Manifest | null;
  source: DataSource | null;
  extraCount?: number;
  className: string;
  onClick: (thumbUri?: string) => void;
}) {
  const m = msg.m;
  const thumbUri = useThumbUrl(m?.path, manifest, source);
  const [imgFailed, setImgFailed] = useState(false);
  const directUrl = resolveDirectMediaUrl(source, m);
  const isVid = msg.t === 3 || Boolean(m?.mime?.startsWith('video/'));
  const isLocalSource = source?.kind === 'local-http' || source?.kind === 'directory';
  const photoSrc = thumbUri || directUrl || '';

  return (
    <button
      type="button"
      onClick={() => onClick(thumbUri)}
      className={`group/tile relative overflow-hidden rounded-[6px] bg-black/40 text-left ${className}`}
    >
      {isVid ? (
        thumbUri && !imgFailed ? (
          <img
            src={thumbUri}
            alt={m?.name || 'Video'}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-150 group-hover/tile:scale-105"
          />
        ) : isLocalSource && directUrl ? (
          <video
            src={`${directUrl}#t=0.4`}
            preload="metadata"
            muted
            playsInline
            className="pointer-events-none h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-black/60 text-white/70">
            <Film className="h-6 w-6" />
          </div>
        )
      ) : photoSrc && !imgFailed ? (
        <img
          src={photoSrc}
          alt={m?.name || 'Photo'}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-150 group-hover/tile:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-black/60 text-white/70">
          <ImageIcon className="h-6 w-6" />
        </div>
      )}

      {isVid && !extraCount && (
        <div className="absolute bottom-1.5 left-1.5 flex items-center gap-0.5 rounded bg-black/70 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
          <Play className="h-2.5 w-2.5 fill-current" />
          <span>{m?.dur ? formatDuration(m.dur) : 'Video'}</span>
        </div>
      )}

      {msg.imp && !extraCount && (
        <span className="absolute top-1.5 left-1.5 rounded bg-indigo-500/90 px-1 py-px text-[8.5px] font-bold text-white">
          ZIP
        </span>
      )}

      {extraCount && extraCount > 0 ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xl font-bold text-white backdrop-blur-[1px]">
          +{extraCount}
        </div>
      ) : null}
    </button>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDuration(secs: number): string {
  if (!secs) return '0:00';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateDay(ts: number): string {
  return new Date(ts).toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function MediaPlaceholder({
  msg,
  manifest,
  source,
  tightMedia,
  onOpenLightbox,
}: {
  msg: ChatMessage;
  manifest: Manifest | null;
  source: DataSource | null;
  tightMedia?: boolean;
  onOpenLightbox: (item: LightboxItem) => void;
}) {
  const m = msg.m;
  const thumbUri = useThumbUrl(m?.path, manifest, source);
  const { videoLoop, setVideoLoop } = useUiTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const [playingVideo, setPlayingVideo] = useState(false);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [audioRate, setAudioRate] = useState<1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement>(null);
  const inlineVideoRef = useRef<HTMLVideoElement>(null);

  // Stop any playing inline media immediately on virtualized unmount (no ghost audio!)
  useEffect(() => {
    return () => {
      inlineVideoRef.current?.pause();
      audioRef.current?.pause();
    };
  }, []);

  if (!m) return null;

  const mime = m.mime || '';
  const isSticker = msg.t === 20;
  const isAudio = msg.t === 2 || mime.startsWith('audio/');
  const isVideo = msg.t === 3 || msg.t === 13 || mime.startsWith('video/');
  const isImage = msg.t === 1 || (!isSticker && !isVideo && !isAudio && mime.startsWith('image/'));

  const directUrl = resolveDirectMediaUrl(source, m);
  const visualSrc = directUrl || thumbUri || null;
  const isLocalSource = source?.kind === 'local-http' || source?.kind === 'directory';

  const cycleSpeed = () => {
    const next: 1 | 1.5 | 2 = audioRate === 1 ? 1.5 : audioRate === 1.5 ? 2 : 1;
    setAudioRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  if (isAudio) {
    return (
      <div className="mb-1 rounded-xl bg-black/20 px-2.5 py-2 text-xs">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => directUrl && setPlayingAudio((v) => !v)}
            disabled={!directUrl}
            title={directUrl ? 'Play voice / audio' : 'Attach Media folder to play audio'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#2b5278] disabled:opacity-60"
          >
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </button>
          <div className="min-w-0 flex-1">
            {playingAudio && directUrl ? (
              <audio
                ref={audioRef}
                controls
                autoPlay
                preload="metadata"
                src={directUrl}
                onPlay={() => {
                  if (audioRef.current) audioRef.current.playbackRate = audioRate;
                }}
                className="h-8 w-full max-w-[240px]"
              />
            ) : (
              <div className="flex items-center gap-1 h-4">
                {[4, 8, 12, 7, 14, 10, 6, 13, 9, 5, 11, 8, 6, 10, 4].map((h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}px` }}
                    className="w-0.5 rounded-full bg-white/75"
                  />
                ))}
              </div>
            )}
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#cfe2f5]">
              <span>{formatDuration(m.dur)}</span>
              <span>· {m.fromMe ? 'Sent' : 'Received'}</span>
              {m.size > 0 && <span>· {formatBytes(m.size)}</span>}
            </div>
          </div>
          {directUrl && (
            <>
              <button
                type="button"
                onClick={cycleSpeed}
                title="Voice playback speed"
                className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-white/25"
              >
                {audioRate}×
              </button>
              <button
                type="button"
                onClick={() => triggerFileDownload(directUrl, m.name)}
                title="Download voice note"
                className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
              >
                <Download className="h-3 w-3" />
              </button>
            </>
          )}
          {msg.tr && (
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              →A
            </span>
          )}
        </div>
        {msg.tr && (
          <p className="mt-1.5 rounded-lg bg-black/25 px-2 py-1 text-[11px] italic text-[#dbeafe]">
            {msg.tr}
          </p>
        )}
      </div>
    );
  }

  if ((isImage || isSticker) && visualSrc && !imgFailed) {
    return (
      <div className={tightMedia ? 'group/img relative' : 'group/img relative mb-1.5'}>
        <button
          type="button"
          onClick={() =>
            visualSrc &&
            onOpenLightbox({
              id: msg.id,
              ts: msg.ts,
              sender: msg.s,
              fromMe: msg.f,
              media: m,
              caption: msg.cap || msg.txt,
              isVideo: false,
              thumbUri,
              directUrl: directUrl || visualSrc,
            })
          }
          className={`block overflow-hidden ${
            isSticker ? 'bg-transparent p-0.5' : 'rounded-[8px] bg-black/30'
          }`}
        >
          <img
            src={visualSrc}
            alt={m.name || 'Media'}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className={
              isSticker
                ? 'h-32 w-32 object-contain drop-shadow-md'
                : 'max-h-[340px] w-full max-w-[300px] rounded-[8px] object-cover'
            }
          />
        </button>
        {!isSticker && directUrl && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerFileDownload(directUrl, m.name);
            }}
            title="Download photo"
            className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white opacity-0 backdrop-blur-xs transition-opacity group-hover/img:opacity-100 hover:bg-black/85"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  if (isVideo && (directUrl || thumbUri)) {
    const driveFallbackLink = m.driveId ? (
      <a
        href={`https://drive.google.com/file/d/${encodeURIComponent(m.driveId)}/preview`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-medium text-[#9fd3ff] hover:bg-white/20"
      >
        Open in Drive Player
      </a>
    ) : null;

    const openVidLightbox = (startTime?: number) => {
      const vid = inlineVideoRef.current;
      const curTime = startTime !== undefined ? startTime : vid ? vid.currentTime : 0;
      vid?.pause();
      setPlayingVideo(false);
      pauseAllMedia();
      onOpenLightbox({
        id: msg.id,
        ts: msg.ts,
        sender: msg.s,
        fromMe: msg.f,
        media: m,
        caption: msg.cap || msg.txt,
        isGif: msg.t === 13,
        isVideo: true,
        thumbUri,
        directUrl,
        startTime: curTime > 0.5 ? curTime : undefined,
      });
    };

    if (playingVideo && directUrl) {
      return (
        <div className={tightMedia ? '' : 'mb-1.5'}>
          <div className="mb-1 flex flex-wrap items-center justify-end gap-1 px-1 pt-0.5">
            <button
              type="button"
              onClick={() => setVideoLoop(!videoLoop)}
              title={videoLoop ? 'Loop ON' : 'Loop OFF'}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium ${
                videoLoop || msg.t === 13
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'bg-black/45 text-white hover:bg-black/70'
              }`}
            >
              <Repeat className="h-3 w-3" />
              <span>{videoLoop || msg.t === 13 ? 'Loop ON' : 'Loop'}</span>
            </button>
            <button
              type="button"
              onClick={() => openVidLightbox()}
              title="Open in full-history filmstrip lightbox"
              className="inline-flex items-center gap-1 rounded-md bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-black/70"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Expand</span>
            </button>
            <button
              type="button"
              onClick={() => triggerFileDownload(directUrl, m.name)}
              title="Download video"
              className="inline-flex items-center gap-1 rounded-md bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-black/70"
            >
              <Download className="h-3 w-3" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => {
                inlineVideoRef.current?.pause();
                setPlayingVideo(false);
              }}
              title="Close inline video"
              className="inline-flex items-center rounded-md bg-black/45 p-1 text-white hover:bg-black/70"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="overflow-hidden rounded-[8px] bg-black">
            <video
              ref={inlineVideoRef}
              controls
              autoPlay
              loop={Boolean(msg.t === 13 || videoLoop)}
              playsInline
              preload="metadata"
              poster={thumbUri}
              src={directUrl}
              onPlay={() => pauseAllMedia(inlineVideoRef.current)}
              className="max-h-80 w-full max-w-[320px] rounded-[8px]"
            />
          </div>
          {driveFallbackLink}
        </div>
      );
    }
    return (
      <div className={tightMedia ? 'group/vid relative' : 'group/vid relative mb-1.5'}>
        <button
          type="button"
          onClick={() => {
            if (directUrl) {
              pauseAllMedia();
              setPlayingVideo(true);
            } else {
              openVidLightbox(0);
            }
          }}
          className="relative flex min-h-[140px] min-w-[220px] max-w-[300px] items-center justify-center overflow-hidden rounded-[8px] bg-black/50"
        >
          {thumbUri && !imgFailed ? (
            <img
              src={thumbUri}
              alt={m.name || 'Video preview'}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="max-h-[320px] w-full object-cover opacity-90 transition-opacity group-hover/vid:opacity-100"
            />
          ) : isLocalSource && directUrl ? (
            <video
              src={`${directUrl}#t=0.5`}
              preload="metadata"
              muted
              playsInline
              className="pointer-events-none max-h-[320px] w-full object-cover opacity-90"
            />
          ) : (
            <div className="flex flex-col items-center gap-1 py-8 text-[#9bb0c4]">
              <Film className="h-7 w-7 text-[var(--accent-fg)]" />
              <span className="text-[11px]">{m.name || 'Video'}</span>
            </div>
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-black/20">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/25 transition-transform group-hover/vid:scale-105">
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            </div>
          </div>
          <div className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
            {msg.t === 13 ? 'GIF' : m.dur > 0 ? formatDuration(m.dur) : 'Video'}
            {m.size > 0 ? ` · ${formatBytes(m.size)}` : ''}
          </div>
        </button>

        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity group-hover/vid:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openVidLightbox();
            }}
            title="Expand in full-history filmstrip lightbox"
            className="rounded-full bg-black/65 p-1.5 text-white backdrop-blur-xs hover:bg-black/90"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          {directUrl && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerFileDownload(directUrl, m.name);
              }}
              title="Download video"
              className="rounded-full bg-black/65 p-1.5 text-white backdrop-blur-xs hover:bg-black/90"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {driveFallbackLink}
      </div>
    );
  }

  let Icon = FileText;
  let label = 'Document';
  if (isSticker) {
    Icon = Sticker;
    label = 'Sticker';
  } else if (isVideo) {
    Icon = Film;
    label = 'Video';
  } else if (isImage) {
    Icon = ImageIcon;
    label = 'Photo';
  } else if (mime.startsWith('audio/')) {
    Icon = Mic;
    label = 'Audio';
  }

  const ext = getFileExtension(m.name, m.path);

  return (
    <div className="mb-1.5 rounded-xl border border-white/10 bg-black/25 p-2.5 text-xs">
      <div className="flex items-center gap-2.5">
        <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-fg)]">
          <Icon className="h-4 w-4" />
          {!isSticker && !isVideo && !isImage && (
            <span className="text-[7.5px] font-extrabold leading-none mt-0.5">{ext}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-medium text-white">{m.name || label}</span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.2 text-[9.5px] font-medium ${
                m.fromMe ? 'bg-sky-500/20 text-sky-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {m.fromMe ? 'Sent' : 'Received'}
            </span>
          </div>
          <p className="truncate text-[10.5px] text-[var(--text-dim)]">
            {label}
            {m.size > 0 ? ` · ${formatBytes(m.size)}` : ''}
            {m.dur > 0 ? ` · ${formatDuration(m.dur)}` : ''}
          </p>
        </div>
      </div>

      {directUrl && (
        <div className="mt-2 flex items-center gap-1.5 border-t border-white/10 pt-2">
          <button
            type="button"
            onClick={() => openFileInNewTab(directUrl)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open</span>
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload(directUrl, m.name)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-fg)] hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </button>
        </div>
      )}
    </div>
  );
}

export const MessageView = forwardRef<MessageViewHandle, Props>(function MessageView(
  {
    chat,
    manifest,
    source,
    isPinned,
    onTogglePin,
    wallpaper,
    onCycleWallpaper,
    jumpTargetTs,
    jumpTargetMsgId,
    onBackMobile,
    onSearchThisChat,
    onOpenShortcuts,
  },
  ref,
) {
  const {
    skin,
    emojiPack,
    albumGrouping,
    emojiAnimLevel,
    lightboxFadeSec,
    videoLoop,
    setSkin,
    toggleSkin,
    setEmojiPack,
    setAlbumGrouping,
    setEmojiAnimLevel,
    setLightboxFadeSec,
    setVideoLoop,
  } = useUiTheme();
  useViewerState();
  const isWa = skin === 'whatsapp';
  const scrollRef = useRef<HTMLDivElement>(null);
  const datePopRef = useRef<HTMLDivElement>(null);
  const quickCtrlRef = useRef<HTMLDivElement>(null);
  const quickSearchInputRef = useRef<HTMLInputElement>(null);
  const [shardWindow, setShardWindow] = useState<[number, number]>([0, 0]);
  const [loadedByShard, setLoadedByShard] = useState<Map<number, ChatMessage[]>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyDeleted, setOnlyDeleted] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [dateInput, setDateInput] = useState('');
  const [datePopOpen, setDatePopOpen] = useState(false);
  const [quickCtrlOpen, setQuickCtrlOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<MediaCategory>('media');
  const [dockTab, setDockTab] = useState<ChatDockTab | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [pinnedMsgs, setPinnedMsgsState] = useState<PinnedMsgRef[]>([]);
  const [pinnedIdx, setPinnedIdx] = useState(0);
  const [jumpToast, setJumpToast] = useState<string | null>(null);
  const [importBadgeMode, setImportBadgeMode] = useState<ImportBadgeMode>(() => readImportBadgeMode());
  const [markOverrides, setMarkOverrides] = useState<Record<string, string>>(() => readMarkOverrides());
  const [lightboxItems, setLightboxItems] = useState<LightboxItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [lightboxLoading, setLightboxLoading] = useState(false);
  const pendingScrollRef = useRef<'bottom' | { msgId?: number; ts?: number; keyId?: string } | null>('bottom');
  const prependAnchorRef = useRef<{ firstMsgId: number; prevScrollTop: number } | null>(null);
  const autoExtendLockRef = useRef(false);
  const autoUnlockTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const quoteJumpSeqRef = useRef(0);
  const lightboxLoadSeqRef = useRef(0);
  const currentLightboxIdRef = useRef<number | null>(null);

  const totalShards = chat.shards.length;

  const showToast = useCallback((msg: string, ms = 2200) => {
    setJumpToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setJumpToast(null), ms);
  }, []);

  const pulseMessage = useCallback((msgId: number) => {
    setHighlightId(msgId);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setHighlightId((cur) => (cur === msgId ? null : cur));
    }, 2400);
  }, []);

  useEffect(() => {
    currentLightboxIdRef.current =
      lightboxIndex >= 0 && lightboxItems[lightboxIndex]
        ? lightboxItems[lightboxIndex].id
        : null;
  }, [lightboxItems, lightboxIndex]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (autoUnlockTimerRef.current) window.clearTimeout(autoUnlockTimerRef.current);
      pauseAllMedia();
    };
  }, []);

  useEffect(() => {
    if (!datePopOpen && !quickCtrlOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (datePopOpen && datePopRef.current && !datePopRef.current.contains(e.target as Node)) {
        setDatePopOpen(false);
      }
      if (quickCtrlOpen && quickCtrlRef.current && !quickCtrlRef.current.contains(e.target as Node)) {
        setQuickCtrlOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [datePopOpen, quickCtrlOpen]);

  useEffect(() => {
    const syncPrefs = () => {
      setImportBadgeMode(readImportBadgeMode());
      setMarkOverrides(readMarkOverrides());
    };
    window.addEventListener('wa-import-prefs-changed', syncPrefs);
    return () => window.removeEventListener('wa-import-prefs-changed', syncPrefs);
  }, []);

  useEffect(() => {
    quoteJumpSeqRef.current += 1;
    prependAnchorRef.current = null;
    autoExtendLockRef.current = false;
    setLoadedByShard(new Map());
    setOnlyDeleted(false);
    setOnlyStarred(false);
    setMenuOpen(false);
    setDatePopOpen(false);
    setExportOpen(false);
    setDockTab(null);
    setError(null);
    getPinnedMessages(chat.chatId).then((items) => {
      setPinnedMsgsState(items);
      setPinnedIdx(0);
    });
    if (totalShards === 0) return;

    let targetIdx = totalShards - 1;
    if (jumpTargetTs) {
      const found = chat.shards.findIndex(
        (s) => jumpTargetTs >= s.minTs && jumpTargetTs <= s.maxTs,
      );
      if (found >= 0) {
        targetIdx = found;
      } else {
        const after = chat.shards.findIndex((s) => s.maxTs >= jumpTargetTs);
        targetIdx = after >= 0 ? after : totalShards - 1;
      }
      pendingScrollRef.current = { msgId: jumpTargetMsgId ?? undefined, ts: jumpTargetTs };
      setHighlightId(jumpTargetMsgId ?? null);
    } else {
      pendingScrollRef.current = 'bottom';
      setHighlightId(null);
    }

    const start = Math.max(0, targetIdx - 1);
    const end = Math.min(totalShards - 1, targetIdx);
    setShardWindow([start, end]);
  }, [chat.chatId, totalShards, jumpTargetTs, jumpTargetMsgId]);

  useEffect(() => {
    if (totalShards === 0) return;
    let cancelled = false;
    const [start, end] = shardWindow;
    const missing: number[] = [];
    for (let idx = start; idx <= end; idx++) {
      if (!loadedByShard.has(idx)) missing.push(idx);
    }
    if (missing.length === 0) return;

    setLoading(true);
    setError(null);
    Promise.all(
      missing.map(async (idx) => {
        const sh = chat.shards[idx];
        const msgs = await loadShard(chat.chatId, sh.id, sh.file, sh.sha256, source, sh.bundleKey);
        return [idx, msgs] as const;
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        setLoadedByShard((prev) => {
          const next = new Map(prev);
          for (const [idx, msgs] of entries) next.set(idx, msgs);
          return next;
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [chat.chatId, chat.shards, shardWindow, source, totalShards, loadedByShard]);

  const visibleMessages = useMemo(() => {
    const [start, end] = shardWindow;
    const all: ChatMessage[] = [];
    for (let idx = start; idx <= end; idx++) {
      const part = loadedByShard.get(idx);
      if (part) all.push(...part);
    }
    return all;
  }, [shardWindow, loadedByShard]);
  void onlyDeleted;
  void onlyStarred;

  const timelineEntries = useMemo(
    () => buildTimelineEntries(visibleMessages, albumGrouping),
    [visibleMessages, albumGrouping],
  );

  const virtualizer = useVirtualizer({
    count: timelineEntries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (idx) => (timelineEntries[idx]?.kind === 'album' ? 290 : 74),
    overscan: 14,
  });

  useEffect(() => {
    const pending = pendingScrollRef.current;
    if (!pending || timelineEntries.length === 0 || loading) return;

    if (pending === 'bottom') {
      virtualizer.scrollToIndex(timelineEntries.length - 1, { align: 'end' });
      pendingScrollRef.current = null;
      return;
    }

    let entryIdx = -1;
    let matchedMsgId: number | null = null;
    if (pending.msgId && pending.msgId > 0) {
      entryIdx = timelineEntries.findIndex((en) =>
        en.kind === 'single'
          ? en.msg.id === pending.msgId
          : en.msgs.some((m) => m.id === pending.msgId),
      );
      if (entryIdx >= 0) matchedMsgId = pending.msgId;
    }
    if (entryIdx < 0 && pending.keyId) {
      entryIdx = timelineEntries.findIndex((en) =>
        en.kind === 'single'
          ? en.msg.k === pending.keyId
          : en.msgs.some((m) => m.k === pending.keyId),
      );
      if (entryIdx >= 0) {
        const en = timelineEntries[entryIdx];
        matchedMsgId =
          en.kind === 'single'
            ? en.msg.id
            : en.msgs.find((m) => m.k === pending.keyId)?.id ?? en.msgs[0].id;
      }
    }
    if (entryIdx < 0 && pending.ts) {
      entryIdx = timelineEntries.findIndex((en) =>
        en.kind === 'single'
          ? en.msg.ts >= pending.ts!
          : en.msgs.some((m) => m.ts >= pending.ts!),
      );
      if (entryIdx < 0 && timelineEntries.length > 0) {
        entryIdx = timelineEntries.length - 1;
      }
      if (entryIdx >= 0) {
        const en = timelineEntries[entryIdx];
        matchedMsgId = en.kind === 'single' ? en.msg.id : en.msgs[0].id;
      }
    }

    if (entryIdx >= 0 && matchedMsgId !== null) {
      virtualizer.scrollToIndex(entryIdx, { align: 'center' });
      pulseMessage(matchedMsgId);
      pendingScrollRef.current = null;
    }
  }, [timelineEntries, loading, virtualizer, pulseMessage]);

  // Preserve exact visual reading position when older shards auto-prepend during infinite scroll
  useLayoutEffect(() => {
    if (loading || timelineEntries.length === 0) return;

    if (prependAnchorRef.current && scrollRef.current) {
      const { firstMsgId, prevScrollTop } = prependAnchorRef.current;
      const anchorIdx = timelineEntries.findIndex((en) =>
        en.kind === 'single'
          ? en.msg.id === firstMsgId
          : en.msgs.some((m) => m.id === firstMsgId),
      );
      if (anchorIdx > 0) {
        virtualizer.scrollToIndex(anchorIdx, { align: 'start' });
        scrollRef.current.scrollTop += prevScrollTop;
      }
      prependAnchorRef.current = null;
    }

    if (autoExtendLockRef.current) {
      if (autoUnlockTimerRef.current) window.clearTimeout(autoUnlockTimerRef.current);
      autoUnlockTimerRef.current = window.setTimeout(() => {
        autoExtendLockRef.current = false;
      }, 220);
    }
  }, [timelineEntries, loading, virtualizer]);

  const openFullLightboxForItem = useCallback(
    (clickedItem: LightboxItem) => {
      pauseAllMedia();
      const seq = ++lightboxLoadSeqRef.current;
      currentLightboxIdRef.current = clickedItem.id;
      setLightboxItems([clickedItem]);
      setLightboxIndex(0);
      setLightboxLoading(true);

      loadChatVisualGallery(chat, source)
        .then((fullGallery) => {
          if (lightboxLoadSeqRef.current !== seq) return;
          if (fullGallery.length === 0) return;
          const activeId = currentLightboxIdRef.current ?? clickedItem.id;
          const existingIdx = fullGallery.findIndex((x) => x.id === activeId);
          if (existingIdx >= 0) {
            setLightboxItems(fullGallery);
            setLightboxIndex(existingIdx);
          } else {
            const merged = [...fullGallery, clickedItem].sort(
              (a, b) => a.ts - b.ts || a.id - b.id,
            );
            setLightboxItems(merged);
            setLightboxIndex(Math.max(0, merged.findIndex((x) => x.id === activeId)));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (lightboxLoadSeqRef.current === seq) setLightboxLoading(false);
        });
    },
    [chat, source],
  );

  const handleSaveAlbumAll = useCallback(
    (msgs: ChatMessage[]) => {
      const targets = msgs
        .map((m) => ({ url: resolveDirectMediaUrl(source, m.m), name: m.m?.name }))
        .filter((x): x is { url: string; name: string | null | undefined } => Boolean(x.url));
      if (targets.length === 0) {
        showToast('No local media files available to download.');
        return;
      }
      showToast(`Downloading ${targets.length} file${targets.length === 1 ? '' : 's'}...`);
      targets.forEach((t, i) => {
        window.setTimeout(() => {
          triggerFileDownload(t.url, t.name);
        }, i * 220);
      });
    },
    [source, showToast],
  );

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distFromBottom > 400);

    // Fluid infinite auto-scroll across shard boundaries (both older & newer!)
    if (loading || autoExtendLockRef.current || pendingScrollRef.current) return;
    if (el.scrollTop < 900 && shardWindow[0] > 0) {
      prependAnchorRef.current = {
        firstMsgId: visibleMessages[0]?.id ?? -1,
        prevScrollTop: el.scrollTop,
      };
      autoExtendLockRef.current = true;
      setShardWindow(([s, e]) => [Math.max(0, s - 1), e]);
    } else if (distFromBottom < 900 && shardWindow[1] < totalShards - 1) {
      autoExtendLockRef.current = true;
      setShardWindow(([s, e]) => [s, Math.min(totalShards - 1, e + 1)]);
    }
  }, [loading, shardWindow, totalShards, visibleMessages]);

  const handleJumpTsAndId = useCallback(
    (msgId: number, ts: number) => {
      if (msgId > 0) {
        const localIdx = timelineEntries.findIndex((en) =>
          en.kind === 'single' ? en.msg.id === msgId : en.msgs.some((m) => m.id === msgId),
        );
        if (localIdx >= 0) {
          virtualizer.scrollToIndex(localIdx, { align: 'center' });
          pulseMessage(msgId);
          return;
        }
      }
      let idx = chat.shards.findIndex((s) => ts >= s.minTs && ts <= s.maxTs);
      if (idx < 0) idx = chat.shards.findIndex((s) => s.maxTs >= ts);
      if (idx < 0) idx = totalShards - 1;
      pendingScrollRef.current = { msgId, ts };
      setShardWindow([Math.max(0, idx - 1), Math.min(totalShards - 1, idx)]);
    },
    [chat.shards, totalShards, timelineEntries, virtualizer, pulseMessage],
  );

  const handleJumpDate = useCallback(
    (isoDate: string) => {
      setDateInput(isoDate);
      setDatePopOpen(false);
      if (!isoDate || totalShards === 0) return;
      const targetTs = new Date(`${isoDate}T00:00:00`).getTime();
      if (Number.isNaN(targetTs)) return;
      handleJumpTsAndId(0, targetTs);
      showToast(`Jumped to ${new Date(targetTs).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}`);
    },
    [handleJumpTsAndId, totalShards, showToast],
  );

  const handleJumpFirst = useCallback(() => {
    if (totalShards === 0) return;
    setDatePopOpen(false);
    pendingScrollRef.current = { ts: chat.shards[0].minTs };
    setShardWindow([0, Math.min(totalShards - 1, 1)]);
    showToast('Jumped to first message ↑');
  }, [chat.shards, totalShards, showToast]);

  const handleJumpLatest = useCallback(() => {
    if (totalShards === 0) return;
    setDatePopOpen(false);
    if (shardWindow[1] < totalShards - 1) {
      pendingScrollRef.current = 'bottom';
      setShardWindow([Math.max(0, totalShards - 2), totalShards - 1]);
    } else if (timelineEntries.length > 0) {
      virtualizer.scrollToIndex(timelineEntries.length - 1, { align: 'end' });
    }
    showToast('Jumped to latest message ↓');
  }, [totalShards, shardWindow, timelineEntries.length, virtualizer, showToast]);

  // Cross-shard quote jump: checks current window -> loaded shards -> backward shard scan!
  const handleJumpQuote = useCallback(
    async (keyId?: string | null, replyTs?: number) => {
      if (!keyId) return;
      const seq = ++quoteJumpSeqRef.current;

      // 1. Instant match in visible timeline entries (including inside albums)
      const localIdx = timelineEntries.findIndex((en) =>
        en.kind === 'single' ? en.msg.k === keyId : en.msgs.some((m) => m.k === keyId),
      );
      if (localIdx >= 0) {
        const en = timelineEntries[localIdx];
        const targetId =
          en.kind === 'single'
            ? en.msg.id
            : en.msgs.find((m) => m.k === keyId)?.id ?? en.msgs[0].id;
        virtualizer.scrollToIndex(localIdx, { align: 'center' });
        pulseMessage(targetId);
        showToast('Scrolled to original tagged message ↑');
        return;
      }

      // 2. Match in already-loaded shards outside current window
      for (const [sIdx, msgs] of loadedByShard.entries()) {
        if (msgs.some((m) => m.k === keyId)) {
          pendingScrollRef.current = { keyId };
          setShardWindow([Math.max(0, sIdx - 1), Math.min(totalShards - 1, sIdx)]);
          showToast('Jumped to original tagged message ↑');
          return;
        }
      }

      // 3. Backward scan across earlier shards (with cancellation guard)
      if (totalShards === 0) return;
      let startIdx = totalShards - 1;
      if (replyTs) {
        const found = chat.shards.findIndex((s) => replyTs >= s.minTs && replyTs <= s.maxTs);
        if (found >= 0) startIdx = found;
      }
      showToast('Searching older messages for tagged reply...', 5000);
      for (let sIdx = startIdx; sIdx >= 0; sIdx--) {
        if (quoteJumpSeqRef.current !== seq) return;
        if (loadedByShard.has(sIdx)) continue;
        try {
          const sh = chat.shards[sIdx];
          const msgs = await loadShard(chat.chatId, sh.id, sh.file, sh.sha256, source, sh.bundleKey);
          if (quoteJumpSeqRef.current !== seq) return;
          setLoadedByShard((prev) => {
            if (prev.has(sIdx)) return prev;
            const next = new Map(prev);
            next.set(sIdx, msgs);
            return next;
          });
          if (msgs.some((m) => m.k === keyId)) {
            pendingScrollRef.current = { keyId };
            setShardWindow([Math.max(0, sIdx - 1), Math.min(totalShards - 1, sIdx)]);
            showToast('Scrolled to original tagged message ↑');
            return;
          }
        } catch {
          // keep scanning older shards
        }
      }
      if (quoteJumpSeqRef.current === seq) {
        showToast('Original tagged message is not in this backup.');
      }
    },
    [timelineEntries, loadedByShard, chat.chatId, chat.shards, totalShards, source, virtualizer, pulseMessage, showToast],
  );

  const handleUnpinMsgById = useCallback(
    async (msgId: number) => {
      const next = pinnedMsgs.filter((p) => p.id !== msgId);
      setPinnedMsgsState(next);
      setPinnedIdx(0);
      await setPinnedMessages(chat.chatId, next);
      savePinnedMessagesPermanent(chat.chatId, next);
      showToast('Unpinned message');
    },
    [chat.chatId, pinnedMsgs, showToast],
  );

  const handleTogglePinMsg = useCallback(
    async (msg: ChatMessage) => {
      const exists = pinnedMsgs.some((p) => p.id === msg.id);
      const preview = (msg.txt || msg.cap || (msg.m ? '[Media]' : '[Message]')).slice(0, 80);
      const next = exists
        ? pinnedMsgs.filter((p) => p.id !== msg.id)
        : [
            {
              id: msg.id,
              ts: msg.ts,
              preview,
              f: msg.f,
              s: msg.s,
              t: msg.t,
              m: msg.m,
            },
            ...pinnedMsgs,
          ];
      setPinnedMsgsState(next);
      setPinnedIdx(0);
      await setPinnedMessages(chat.chatId, next);
      savePinnedMessagesPermanent(chat.chatId, next);
      showToast(exists ? 'Unpinned message' : 'Pinned message (saved to vault)');
    },
    [chat.chatId, pinnedMsgs, showToast],
  );

  const handleToggleStarMsg = useCallback(
    (msg: ChatMessage) => {
      const willStar = toggleManualStar(chat.chatId, msg, Boolean(msg.star));
      showToast(willStar ? 'Starred ★ (saved to vault)' : 'Removed star');
    },
    [chat.chatId, showToast],
  );

  const quickDateChips = useMemo(() => {
    const seen = new Set<string>();
    const out: { iso: string; label: string }[] = [];
    for (const m of visibleMessages) {
      const d = new Date(m.ts);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (seen.has(iso)) continue;
      seen.add(iso);
      out.push({
        iso,
        label: d.toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' }),
      });
      if (out.length >= 6) break;
    }
    return out;
  }, [visibleMessages]);

  const wallpaperClass = isWa
    ? wallpaper === 'amoled'
      ? 'wa-wallpaper-amoled'
      : wallpaper === 'midnight'
        ? 'wa-wallpaper-solid'
        : 'wa-wallpaper-doodle'
    : wallpaper === 'amoled'
      ? 'tg-wallpaper-amoled'
      : wallpaper === 'midnight'
        ? 'tg-wallpaper-midnight'
        : 'tg-wallpaper-pattern';

  const wallLabel = isWa
    ? wallpaper === 'amoled'
      ? 'AMOLED'
      : wallpaper === 'midnight'
        ? 'Solid Dark'
        : 'WA Doodle'
    : wallpaper;

  const currentPinned = pinnedMsgs[pinnedIdx] || null;
  const pinnedIdsSet = useMemo(() => new Set(pinnedMsgs.map((p) => p.id)), [pinnedMsgs]);

  const openInfoTab = useCallback((tab: MediaCategory) => {
    setInfoTab(tab);
    setInfoOpen(true);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      focusInChatSearch: () => {
        const input = quickSearchInputRef.current;
        if (input && document.activeElement !== input) {
          input.focus();
          input.select();
          return;
        }
        onSearchThisChat(quickSearch.trim());
      },
      toggleDock: (tab: ChatDockTab) => {
        setInfoOpen(false);
        setDockTab((cur) => (cur === tab ? null : tab));
      },
      openInfo: (tab: MediaCategory) => {
        setInfoOpen((curOpen) => {
          if (curOpen && infoTab === tab) return false;
          setInfoTab(tab);
          return true;
        });
      },
      toggleDatePop: () => setDatePopOpen((v) => !v),
      openExport: () => setExportOpen(true),
      jumpFirst: handleJumpFirst,
      jumpLatest: handleJumpLatest,
      scrollPage: (dir: -1 | 1) => {
        const el = scrollRef.current;
        if (!el) return;
        el.scrollBy({ top: dir * Math.max(240, el.clientHeight * 0.85), behavior: 'smooth' });
      },
      isLightboxOpen: () => lightboxIndex >= 0,
      handleEscape: () => {
        if (exportOpen) {
          setExportOpen(false);
          return true;
        }
        if (infoOpen) {
          setInfoOpen(false);
          return true;
        }
        if (menuOpen || datePopOpen || quickCtrlOpen) {
          setMenuOpen(false);
          setDatePopOpen(false);
          setQuickCtrlOpen(false);
          return true;
        }
        if (dockTab !== null) {
          setDockTab(null);
          return true;
        }
        return false;
      },
    }),
    [
      onSearchThisChat,
      quickSearch,
      infoTab,
      handleJumpFirst,
      handleJumpLatest,
      lightboxIndex,
      exportOpen,
      infoOpen,
      menuOpen,
      datePopOpen,
      quickCtrlOpen,
      dockTab,
    ],
  );

  const starredDelta = getChatStarredDelta(chat.chatId);
  const starredCount = Math.max(
    0,
    (chat.mediaCounts?.starred ?? 0) + starredDelta.added.length - starredDelta.removedSet.size,
  );

  return (
    <div className="relative flex h-full flex-1 min-w-0 overflow-hidden">
      <section className={`relative flex h-full flex-1 flex-col min-w-0 ${wallpaperClass}`}>
      {/* Dual-Theme Chat Header (Flat bar in WA, floating pills in TG) */}
      <header
        className={`relative z-20 flex shrink-0 items-center justify-between gap-2 px-3 ${
          isWa
            ? 'h-[60px] border-b border-[var(--border-subtle)] bg-[var(--header-bg)]'
            : 'pt-2.5 pb-2'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            onClick={onBackMobile}
            aria-label="Back to chats"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-1)] text-[var(--text-main)] hover:bg-[var(--surface-2)] md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            onClick={() => openInfoTab('media')}
            className={`flex items-center gap-2.5 text-left transition-colors min-w-0 ${
              isWa
                ? 'rounded-xl py-1 pr-3 pl-1 hover:bg-[var(--surface-hover)] max-w-full'
                : 'rounded-full border border-white/5 bg-[#1a222d]/90 py-1.5 pr-4 pl-1.5 backdrop-blur-md hover:bg-[#232e3c] max-w-full'
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e15b5b] text-xs font-bold text-white">
              {chat.isGroup ? <Users className="h-4 w-4" /> : chat.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-semibold text-[var(--text-main)]">{chat.name}</h2>
                {getChatImportKind(chat.importedCount, chat.phoneCount) === 'hybrid' && (
                  <span className="shrink-0 rounded-full bg-teal-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-teal-300">
                    Hybrid
                  </span>
                )}
                {getChatImportKind(chat.importedCount, chat.phoneCount) === 'imported' && (
                  <span className="shrink-0 rounded-full bg-indigo-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-indigo-300">
                    ZIP
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-[var(--text-dim)]">
                {chat.jid.endsWith('@s.whatsapp.net') ? `${formatPhoneJid(chat.jid)} · ` : ''}
                {chat.msgCount.toLocaleString()} msgs
                {chat.deletedCount > 0 ? (
                  <span className="hidden lg:inline"> · {chat.deletedCount.toLocaleString()} deleted</span>
                ) : null}
              </p>
            </div>
          </button>
        </div>

        <div className="relative flex shrink-0 items-center gap-1" ref={datePopRef}>
          {/* Interactive Jump-to-Date Popover Button */}
          <button
            type="button"
            onClick={() => setDatePopOpen((v) => !v)}
            title="Jump to Date"
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              datePopOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                : isWa
                  ? 'text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)]'
                  : 'border border-white/5 bg-[#1a222d]/90 text-[#9bb0c4] backdrop-blur-md hover:text-white'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="hidden lg:inline">Date</span>
          </button>

          {datePopOpen && (
            <div className="absolute top-11 right-0 z-40 w-64 space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3 text-xs shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-main)]">Jump to Date</span>
                <button
                  type="button"
                  onClick={() => setDatePopOpen(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                type="date"
                value={dateInput}
                onChange={(e) => handleJumpDate(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)] [color-scheme:dark]"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleJumpFirst}
                  className="flex-1 rounded-lg bg-[var(--surface-2)] py-1 text-[11px] font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-fg)]"
                >
                  First Msg
                </button>
                <button
                  type="button"
                  onClick={handleJumpLatest}
                  className="flex-1 rounded-lg bg-[var(--surface-2)] py-1 text-[11px] font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-fg)]"
                >
                  Latest
                </button>
              </div>
              {quickDateChips.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {quickDateChips.map((chip) => (
                    <button
                      key={chip.iso}
                      type="button"
                      onClick={() => handleJumpDate(chip.iso)}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-dim)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {chat.deletedCount > 0 && (
            <button
              onClick={() => openInfoTab('deleted')}
              title="Browse all deleted messages in this chat"
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                infoOpen && infoTab === 'deleted'
                  ? 'bg-rose-600 text-white'
                  : isWa
                    ? 'text-rose-300 hover:bg-[var(--surface-1)]'
                    : 'border border-white/5 bg-[#1a222d]/90 text-rose-300 backdrop-blur-md hover:bg-[#2a1d26]'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                <span className="hidden lg:inline">Deleted </span>({chat.deletedCount.toLocaleString()})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setInfoOpen(false);
              setDockTab((cur) => (cur === 'starred' ? null : 'starred'));
            }}
            title="Toggle live Starred Messages side panel"
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              dockTab === 'starred'
                ? 'bg-amber-500 text-black'
                : isWa
                  ? 'text-amber-300 hover:bg-[var(--surface-1)]'
                  : 'border border-white/5 bg-[#1a222d]/90 text-amber-300 backdrop-blur-md hover:bg-[#27261c]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${dockTab === 'starred' ? 'fill-black' : ''}`} />
            {starredCount > 0 && (
              <span>
                <span className="hidden lg:inline">Starred </span>({starredCount.toLocaleString()})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleSkin}
            title={`Switch to ${isWa ? 'Telegram Dark' : 'WhatsApp Dark'} UI`}
            className={`hidden sm:inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1.5 text-[10.5px] font-bold transition-colors ${
              isWa
                ? 'border border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--accent-fg)] hover:border-[var(--accent)]'
                : 'border border-white/10 bg-[#1a222d]/90 text-[#72b8ff] backdrop-blur-md hover:border-[#3f8ae0]'
            }`}
          >
            ⇄ {isWa ? 'TG' : 'WA'}
          </button>

          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Chat menu"
            className={`flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-main)] transition-colors ${
              isWa
                ? 'hover:bg-[var(--surface-1)]'
                : 'border border-white/5 bg-[#1a222d]/90 backdrop-blur-md hover:bg-[#232e3c]'
            }`}
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Dot Dropdown Menu */}
        {menuOpen && (
          <div className="absolute top-14 right-3 z-40 w-56 rounded-2xl border border-white/10 bg-[var(--surface-1)]/98 p-1.5 text-xs shadow-2xl backdrop-blur-xl">
            <button
              onClick={() => {
                setMenuOpen(false);
                onSearchThisChat();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--text-main)] hover:bg-white/10"
            >
              <Search className="h-4 w-4 text-[var(--text-dim)]" />
              <span>Search</span>
            </button>
            <button
              onClick={() => {
                onCycleWallpaper();
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--text-main)] hover:bg-white/10"
            >
              <Palette className="h-4 w-4 text-[var(--text-dim)]" />
              <span>Change Wallpaper ({wallLabel})</span>
            </button>
            <button
              onClick={() => {
                toggleSkin();
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--accent-fg)] hover:bg-white/10"
            >
              <Palette className="h-4 w-4" />
              <span>Switch to {isWa ? 'Telegram Dark' : 'WhatsApp Dark'}</span>
            </button>
            <button
              onClick={() => {
                onTogglePin();
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--text-main)] hover:bg-white/10"
            >
              <Pin className="h-4 w-4 text-[var(--text-dim)]" />
              <span>{isPinned ? 'Unpin Chat' : 'Pin Chat'}</span>
            </button>
            <button
              onClick={() => {
                openInfoTab('media');
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--text-main)] hover:bg-white/10"
            >
              <Users className="h-4 w-4 text-[var(--text-dim)]" />
              <span>Chat Info & Shared Tabs</span>
            </button>
            <button
              onClick={() => {
                setMenuOpen(false);
                setExportOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--accent-fg)] hover:bg-white/10"
            >
              <FileText className="h-4 w-4" />
              <span>Export Chat (.txt / .zip)...</span>
            </button>
            {onOpenShortcuts && (
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onOpenShortcuts();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[var(--text-main)] hover:bg-white/10"
              >
                <Keyboard className="h-4 w-4 text-[var(--text-dim)]" />
                <span>Keyboard Shortcuts (?)</span>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Pinned Message Banner with Telegram-style right-side All Pinned list button */}
      {currentPinned && (
        <div className="mx-3 mb-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/95 px-3 py-1.5 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              handleJumpTsAndId(currentPinned.id, currentPinned.ts);
              if (pinnedMsgs.length > 1) {
                setPinnedIdx((idx) => (idx + 1) % pinnedMsgs.length);
              }
            }}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <div className="h-7 w-0.5 shrink-0 rounded-full bg-[var(--accent)]" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-[var(--accent-fg)]">
                Pinned Message {pinnedMsgs.length > 1 ? `(${pinnedIdx + 1}/${pinnedMsgs.length})` : ''}
              </div>
              <div className="truncate text-xs text-[var(--text-main)]">{currentPinned.preview}</div>
            </div>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setInfoOpen(false);
                setDockTab((cur) => (cur === 'pinned' ? null : 'pinned'));
              }}
              title="View all pinned messages in live side panel"
              aria-label="View all pinned messages"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                dockTab === 'pinned'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-dim)] hover:bg-[var(--surface-2)] hover:text-[var(--text-main)]'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              {pinnedMsgs.length > 1 && <span>{pinnedMsgs.length}</span>}
            </button>
            <button
              type="button"
              onClick={() => handleUnpinMsgById(currentPinned.id)}
              title="Unpin"
              aria-label="Unpin current message"
              className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text-main)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Shard Window Bar */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/5 bg-[var(--header-bar-bg)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
        <span className="flex items-center gap-2">
          <span>
            Shards {shardWindow[0] + 1}–{shardWindow[1] + 1} of {totalShards} (
            {visibleMessages.length.toLocaleString()} loaded)
          </span>
          {loading && visibleMessages.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--accent-fg)]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading more...
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          {shardWindow[0] > 0 && (
            <button
              onClick={() => {
                if (scrollRef.current) {
                  prependAnchorRef.current = {
                    firstMsgId: visibleMessages[0]?.id ?? -1,
                    prevScrollTop: scrollRef.current.scrollTop,
                  };
                }
                setShardWindow(([s, e]) => [Math.max(0, s - 1), e]);
              }}
              className="flex items-center gap-1 rounded-full bg-[var(--surface-1)] px-2.5 py-0.5 text-[var(--accent-fg)] hover:bg-[var(--surface-2)]"
            >
              <ChevronUp className="h-3 w-3" /> Load Earlier
            </button>
          )}
          {shardWindow[1] < totalShards - 1 && (
            <button
              onClick={() => setShardWindow(([s, e]) => [s, Math.min(totalShards - 1, e + 1)])}
              className="rounded-full bg-[var(--surface-1)] px-2.5 py-0.5 text-[var(--accent-fg)] hover:bg-[var(--surface-2)]"
            >
              Load Newer
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-rose-900/50 px-4 py-2 text-xs text-rose-200">{error}</div>
      )}

      {/* 120Hz Virtualized Timeline */}
      <div ref={scrollRef} onScroll={handleScroll} className="gpu-scroll min-h-0 flex-1 px-3 py-4 md:px-6">
        {loading && visibleMessages.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#7f91a4]">Loading messages...</div>
        ) : (
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((vItem) => {
              const entry = timelineEntries[vItem.index];
              const msg = entry.kind === 'single' ? entry.msg : entry.msgs[0];
              const prevMsg = entry.firstIdx > 0 ? visibleMessages[entry.firstIdx - 1] : null;
              const showDateDivider =
                !prevMsg ||
                new Date(prevMsg.ts).toDateString() !== new Date(msg.ts).toDateString();

              const isFirstInRun =
                !prevMsg ||
                showDateDivider ||
                prevMsg.f !== msg.f ||
                (prevMsg.s || '') !== (msg.s || '') ||
                prevMsg.t === 7 ||
                prevMsg.t === 99 ||
                prevMsg.t === 116;

              if (entry.kind === 'album') {
                const albumMsgs = entry.msgs;
                const albumHighlighted =
                  highlightId !== null && albumMsgs.some((m) => m.id === highlightId);
                const visibleTiles = albumMsgs.slice(0, 4);
                const overflowCount = albumMsgs.length > 4 ? albumMsgs.length - 4 : 0;

                return (
                  <div
                    key={`album:${albumMsgs[0].id}:${albumMsgs.length}`}
                    data-index={vItem.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translate3d(0, ${vItem.start}px, 0)`,
                      willChange: 'transform',
                    }}
                    className={isFirstInRun && !showDateDivider ? 'pt-1.5 pb-1' : 'pb-1'}
                  >
                    {showDateDivider && (
                      <div className="my-2 flex justify-center">
                        <span
                          className={`px-3 py-0.5 text-[11px] font-medium backdrop-blur-xs ${
                            isWa
                              ? 'rounded-lg bg-[#1f2223] text-[#b8c2c7] shadow-xs'
                              : 'rounded-full bg-[#1a222d]/85 text-[#d5e0eb]'
                          }`}
                        >
                          {formatDateDay(msg.ts)}
                        </span>
                      </div>
                    )}
                    <div className={`group flex ${msg.f ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`relative w-[280px] sm:w-[310px] p-[3px] shadow-sm ${
                          isWa ? 'rounded-[10px]' : 'rounded-2xl'
                        } ${
                          msg.f
                            ? isWa
                              ? `${isFirstInRun ? 'rounded-tr-[2px] wa-tail-out' : ''} bg-[var(--msg-out)]`
                              : 'rounded-br-sm bg-gradient-to-br from-[#376898] to-[#3f77ad]'
                            : isWa
                              ? `${isFirstInRun ? 'rounded-tl-[2px] wa-tail-in' : ''} bg-[var(--msg-in)]`
                              : 'rounded-bl-sm bg-[#1d252f]'
                        } ${albumHighlighted ? 'msg-pulse-jump' : ''}`}
                      >
                        {!msg.f && msg.s && (
                          <div className="px-2 pt-1 pb-0.5 text-xs font-semibold text-[#5fd07e]">
                            {msg.s}
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-[3px]">
                          {visibleTiles.map((am, ti) => {
                            const isTriHero = albumMsgs.length === 3 && ti === 0;
                            const isOverflowTile = ti === 3 && overflowCount > 0;
                            return (
                              <AlbumTile
                                key={am.id}
                                msg={am}
                                manifest={manifest}
                                source={source}
                                extraCount={isOverflowTile ? overflowCount : undefined}
                                className={
                                  isTriHero
                                    ? 'col-span-2 aspect-[16/10] w-full'
                                    : 'aspect-square w-full'
                                }
                                onClick={(tUri) =>
                                  openFullLightboxForItem(
                                    toLightboxItem(am, chat.name, source, tUri),
                                  )
                                }
                              />
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between gap-2 px-1.5 pt-1 pb-0.5">
                          <button
                            type="button"
                            onClick={() => handleSaveAlbumAll(albumMsgs)}
                            title={`Download all ${albumMsgs.length} media files in this album`}
                            className="inline-flex items-center gap-1 rounded-md bg-black/25 px-1.5 py-0.5 text-[10px] font-medium text-white/90 hover:bg-black/45"
                          >
                            <Download className="h-2.5 w-2.5" />
                            <span>Save all ({albumMsgs.length})</span>
                          </button>
                          <div className="flex items-center gap-1 text-[10px] text-[var(--msg-meta)]">
                            {albumMsgs.some((m) => m.imp) && (
                              <span className="rounded bg-indigo-500/25 px-1 text-[8.5px] text-indigo-200">
                                imported
                              </span>
                            )}
                            <span>{formatTime(albumMsgs[albumMsgs.length - 1].ts)}</span>
                            {msg.f && <CheckCheck className="h-3.5 w-3.5 text-[var(--tick-color)]" />}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              const isSystem = msg.t === 7 || msg.t === 99 || msg.t === 116;
              const isHighlighted = highlightId === msg.id;
              const isMsgPinned = pinnedIdsSet.has(msg.id);
              const isStickerMsg = msg.t === 20;
              const jumboEmojis =
                !msg.m && !msg.q && !msg.del && !isSystem
                  ? parseEmojiOnlyMessage(msg.txt || msg.cap || '')
                  : null;
              const isSingleJumboEmoji = Boolean(jumboEmojis && jumboEmojis.length === 1);
              const isBubbleless =
                !msg.del && !msg.q && (isStickerMsg || isSingleJumboEmoji);
              const isTightMedia =
                !isBubbleless &&
                !msg.del &&
                !msg.q &&
                (isVisualPhotoOrVideo(msg) || msg.t === 13);
              const isCaptionlessMedia = isTightMedia && !(msg.txt || msg.cap || '').trim();

              return (
                <div
                  key={msg.id}
                  data-index={vItem.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translate3d(0, ${vItem.start}px, 0)`,
                    willChange: 'transform',
                  }}
                  className={isFirstInRun && !showDateDivider ? 'pt-1.5 pb-1' : 'pb-1'}
                >
                  {showDateDivider && (
                    <div className="my-2 flex justify-center">
                      <span
                        className={`px-3 py-0.5 text-[11px] font-medium backdrop-blur-xs ${
                          isWa
                            ? 'rounded-lg bg-[#1f2223] text-[#b8c2c7] shadow-xs'
                            : 'rounded-full bg-[#1a222d]/85 text-[#d5e0eb]'
                        }`}
                      >
                        {formatDateDay(msg.ts)}
                      </span>
                    </div>
                  )}

                  {isSystem && !msg.del ? (
                    <div className="my-1 flex justify-center">
                      <span className="max-w-md rounded-full bg-[var(--surface-1)]/85 px-3 py-1 text-center text-[11px] text-[var(--text-dim)]">
                        {msg.txt || `System event (type ${msg.t})`}
                      </span>
                    </div>
                  ) : isBubbleless ? (
                    <div className={`group flex ${msg.f ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`relative flex flex-col ${
                          msg.f ? 'items-end' : 'items-start'
                        } ${isHighlighted ? 'rounded-2xl msg-pulse-jump p-1' : ''}`}
                      >
                        {!msg.f && msg.s && (
                          <div className="mb-0.5 rounded-full bg-black/50 px-2 py-0.5 text-[10.5px] font-semibold text-[#5fd07e] backdrop-blur-xs">
                            {msg.s}
                          </div>
                        )}
                        {isSingleJumboEmoji && jumboEmojis ? (
                          <div className="px-1 py-0.5">
                            <JumboEmoji
                              grapheme={jumboEmojis[0]}
                              sizePx={62}
                              animLevel={emojiAnimLevel}
                            />
                          </div>
                        ) : (
                          <MediaPlaceholder
                            msg={msg}
                            manifest={manifest}
                            source={source}
                            tightMedia
                            onOpenLightbox={openFullLightboxForItem}
                          />
                        )}
                        <div className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[9.5px] text-white/90 backdrop-blur-xs">
                          {msg.rx && msg.rx.length > 0 && (
                            <span className="mr-1">
                              {msg.rx.map((r) => `${r.e}${r.c > 1 ? r.c : ''}`).join(' ')}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleStarMsg(msg)}
                            title={
                              isEffectivelyStarred(chat.chatId, msg.id, msg.star)
                                ? 'Unstar message'
                                : 'Star message'
                            }
                            className={`transition-opacity ${
                              isEffectivelyStarred(chat.chatId, msg.id, msg.star)
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 group-hover:opacity-80 text-white/75 hover:opacity-100'
                            }`}
                          >
                            <Star
                              className={`h-2.5 w-2.5 ${
                                isEffectivelyStarred(chat.chatId, msg.id, msg.star)
                                  ? 'fill-amber-400'
                                  : ''
                              }`}
                            />
                          </button>
                          <span>{formatTime(msg.ts)}</span>
                          {msg.f && <CheckCheck className="h-3 w-3 text-[var(--tick-color)]" />}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`group flex ${msg.f ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`relative max-w-[85%] text-[13.5px] leading-relaxed shadow-sm md:max-w-[66%] ${
                          isTightMedia ? 'p-[3px]' : 'px-3 py-2'
                        } ${
                          isWa ? 'rounded-[10px]' : 'rounded-2xl'
                        } ${
                          msg.del
                            ? `border border-rose-500/45 bg-[#2a1721] ${isWa && isFirstInRun ? 'wa-tail-revoked' : ''}`
                            : msg.f
                              ? isWa
                                ? `${isFirstInRun ? 'rounded-tr-[2px] wa-tail-out' : ''} bg-[var(--msg-out)]`
                                : 'rounded-br-sm bg-gradient-to-br from-[#376898] to-[#3f77ad]'
                              : isWa
                                ? `${isFirstInRun ? 'rounded-tl-[2px] wa-tail-in' : ''} bg-[var(--msg-in)]`
                                : 'rounded-bl-sm bg-[#1d252f]'
                        } ${isHighlighted ? 'msg-pulse-jump' : ''}`}
                      >
                        {!msg.f && msg.s && (
                          <div className={`${isTightMedia ? 'px-2 pt-1 pb-0.5' : 'mb-0.5'} text-xs font-semibold text-[#5fd07e]`}>
                            {msg.s}
                          </div>
                        )}

                        {msg.del && (
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                              <Trash2 className="h-3 w-3" />
                              DELETED / REVOKED
                            </span>
                            {msg.delBy && (
                              <span className="text-[10px] text-rose-300">by {msg.delBy}</span>
                            )}
                            {msg.delAt && (
                              <span className="text-[10px] text-rose-300/80">
                                {formatDateDay(msg.delAt)} {formatTime(msg.delAt)}
                              </span>
                            )}
                          </div>
                        )}

                        {msg.q && (
                          <button
                            type="button"
                            onClick={() => handleJumpQuote(msg.q?.k, msg.ts)}
                            title="Click to scroll to original tagged message"
                            className={`mb-1.5 block w-full rounded-r-lg border-l-[3px] px-2.5 py-1 text-left text-xs transition-colors ${
                              msg.f
                                ? 'border-[var(--quote-out-bar)] bg-[var(--quote-out-bg)] hover:brightness-110'
                                : 'border-[var(--quote-in-bar)] bg-[var(--quote-in-bg)] hover:brightness-110'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`truncate font-semibold ${
                                  msg.f
                                    ? isWa
                                      ? 'text-[#5ee299]'
                                      : 'text-white'
                                    : isWa
                                      ? 'text-[#f08aa6]'
                                      : 'text-[#5fd07e]'
                                }`}
                              >
                                {msg.q.s}
                              </span>
                              <span className="shrink-0 text-[9.5px] text-[var(--text-dim)] opacity-0 transition-opacity group-hover:opacity-80">
                                Jump ↑
                              </span>
                            </div>
                            <div className="truncate text-[#dbe6f1]">
                              {msg.q.txt || '[Media / Attachment]'}
                            </div>
                          </button>
                        )}

                        <MediaPlaceholder
                          msg={msg}
                          manifest={manifest}
                          source={source}
                          tightMedia={isTightMedia}
                          onOpenLightbox={openFullLightboxForItem}
                        />

                        {msg.poll && (
                          <div className="my-1 space-y-1 rounded-xl bg-black/20 p-2.5">
                            {msg.poll.map((opt, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between text-xs text-[#d5e3f0]"
                              >
                                <span>• {opt.n}</span>
                                <span className="text-[11px] font-medium text-[#72b8ff]">
                                  {opt.v}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {msg.loc && (
                          <div className="my-1 flex items-center gap-1.5 text-xs text-[#72b8ff]">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {msg.loc.name || `${msg.loc.lat.toFixed(5)}, ${msg.loc.lon.toFixed(5)}`}
                            </span>
                          </div>
                        )}

                        {jumboEmojis && jumboEmojis.length >= 2 ? (
                          <div className="flex flex-wrap items-center gap-1 py-0.5">
                            {jumboEmojis.map((g, gi) => (
                              <JumboEmoji
                                key={`${gi}:${g}`}
                                grapheme={g}
                                sizePx={36}
                                animLevel={emojiAnimLevel}
                              />
                            ))}
                          </div>
                        ) : (
                          (msg.txt || msg.cap) && (
                            <div
                              className={`whitespace-pre-wrap break-words text-[#f5f5f5] ${
                                isTightMedia ? 'px-2 pt-1.5' : ''
                              }`}
                            >
                              {msg.txt || msg.cap}
                            </div>
                          )
                        )}

                        {msg.del && !msg.txt && !msg.cap && !msg.m && (
                          <div className="text-xs italic text-rose-200/75">
                            {msg.delKind === 'vanished'
                              ? 'This message was found deleted after updating backup.'
                              : 'This message was deleted later.'}
                          </div>
                        )}
                        {msg.del && (msg.txt || msg.cap || msg.m) && (
                          <div className="mt-1 text-[10.5px] italic text-rose-200/80">
                            {msg.delKind === 'vanished'
                              ? 'This message was found deleted after updating backup'
                              : 'This message was deleted later'}
                          </div>
                        )}

                        <div
                          className={`flex flex-wrap items-center justify-end gap-1.5 ${
                            isCaptionlessMedia
                              ? 'pointer-events-auto absolute right-2 bottom-2 rounded-full bg-black/58 px-1.5 py-0.5 backdrop-blur-xs'
                              : isTightMedia
                                ? 'px-2 pt-0.5 pb-1'
                                : 'mt-1'
                          }`}
                        >
                          {msg.rx && msg.rx.length > 0 && (
                            <div className="mr-auto flex flex-wrap gap-1">
                              {msg.rx.map((r, i) => (
                                <span
                                  key={i}
                                  className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                                    r.me ? 'bg-[#3e6b99]' : 'bg-black/30'
                                  }`}
                                >
                                  {r.e} {r.c > 1 ? r.c : ''}
                                </span>
                              ))}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => handleTogglePinMsg(msg)}
                            title={isMsgPinned ? 'Unpin message' : 'Pin message'}
                            className={`transition-opacity ${
                              isMsgPinned
                                ? 'opacity-100 text-[#9fd3ff]'
                                : 'opacity-0 group-hover:opacity-75 text-[#b5c7da] hover:opacity-100'
                            }`}
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStarMsg(msg)}
                            title={
                              isEffectivelyStarred(chat.chatId, msg.id, msg.star)
                                ? 'Unstar message (saved to vault)'
                                : 'Star message (saved to vault)'
                            }
                            className={`transition-opacity ${
                              isEffectivelyStarred(chat.chatId, msg.id, msg.star)
                                ? 'opacity-100 text-amber-400'
                                : 'opacity-0 group-hover:opacity-75 text-[#b5c7da] hover:opacity-100'
                            }`}
                          >
                            <Star
                              className={`h-3 w-3 ${
                                isEffectivelyStarred(chat.chatId, msg.id, msg.star)
                                  ? 'fill-amber-400'
                                  : ''
                              }`}
                            />
                          </button>
                          {msg.vo && (
                            <span className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-300">
                              ViewOnce
                            </span>
                          )}
                          {msg.imp && (
                            <span
                              title={
                                msg.impB !== undefined
                                  ? `Batch: ${resolveBatchMark(chat.chatId, msg.impB, msg.impMark, markOverrides)}`
                                  : 'Imported from .zip / .txt'
                              }
                              className="rounded bg-indigo-500/20 px-1 text-[9px] text-indigo-300"
                            >
                              {importBadgeMode === 'named'
                                ? resolveBatchMark(chat.chatId, msg.impB, msg.impMark, markOverrides)
                                : 'imported'}
                            </span>
                          )}
                          {msg.ed && (
                            msg.revs && msg.revs.length > 0 ? (
                              <span className="group/ed relative inline-flex">
                                <button
                                  type="button"
                                  title="Hover or click to view earlier version(s)"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const box = e.currentTarget.nextElementSibling as HTMLElement | null;
                                    box?.classList.toggle('hidden');
                                  }}
                                  className="cursor-pointer rounded bg-white/10 px-1 text-[10px] italic text-[#d5e7fa] underline decoration-dotted hover:bg-white/20"
                                >
                                  edited ({msg.revs.length})
                                </button>
                                <div className="hidden group-hover/ed:block absolute bottom-5 right-0 z-40 w-64 rounded-xl border border-[#2c425a] bg-[#0e1621] p-2.5 text-left text-[11px] text-[#e6f0fa] shadow-2xl">
                                  <div className="mb-1.5 font-semibold text-sky-300">Earlier version(s)</div>
                                  {msg.revs.map((rv, ri) => (
                                    <div key={ri} className="mb-1.5 border-l-2 border-sky-400/50 pl-2 last:mb-0">
                                      <div className="text-[10px] text-[#8fa4b8]">
                                        {formatDateDay(rv.ts)} {formatTime(rv.ts)}
                                      </div>
                                      <div className="whitespace-pre-wrap break-words">{rv.txt}</div>
                                    </div>
                                  ))}
                                </div>
                              </span>
                            ) : (
                              <span className="text-[10px] italic text-[#b5c7da]">edited</span>
                            )
                          )}
                          <span
                            className={`text-[10px] ${
                              isCaptionlessMedia ? 'text-white/95' : 'text-[var(--msg-meta)]'
                            }`}
                          >
                            {formatTime(msg.ts)}
                          </span>
                          {msg.f && <CheckCheck className="h-3.5 w-3.5 text-[var(--tick-color)]" />}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Jump Feedback Toast */}
      {jumpToast && (
        <div
          className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-1.5 text-[11.5px] font-semibold text-[var(--accent-fg)] shadow-2xl ${
            isWa ? 'bottom-14' : 'bottom-6'
          }`}
        >
          {jumpToast}
        </div>
      )}

      {/* Floating Scroll-to-Bottom Pill */}
      {showScrollBottom && visibleMessages.length > 0 && (
        <button
          onClick={handleJumpLatest}
          title="Jump to latest"
          className={`absolute right-5 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[var(--surface-1)]/95 text-[var(--text-main)] shadow-2xl backdrop-blur-md hover:bg-[var(--surface-2)] ${
            isWa ? 'bottom-14' : 'bottom-5 h-11 w-11'
          }`}
        >
          <ArrowDown className="h-5 w-5" />
        </button>
      )}

      {/* Smart Repurposed Bottom Control Bar (WhatsApp Mode) */}
      {isWa && (
        <div className="relative z-20 flex shrink-0 items-center px-3 py-2" ref={quickCtrlRef}>
          {quickCtrlOpen && (
            <div className="absolute bottom-[58px] left-3 z-40 w-72 space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/98 p-3.5 text-xs shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-main)]">Quick View Controls</span>
                <button
                  type="button"
                  onClick={() => setQuickCtrlOpen(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div>
                <div className="mb-1 text-[10px] text-[var(--text-dim)]">UI Theme</div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setSkin('whatsapp')}
                    className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--accent-fg)]"
                  >
                    WA Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkin('telegram')}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2 py-1 text-[10.5px] font-semibold text-[var(--text-dim)] hover:text-[var(--text-main)]"
                  >
                    TG Dark
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--text-main)]">Wallpaper</div>
                  <div className="text-[9.5px] text-[var(--text-muted)]">{wallLabel}</div>
                </div>
                <button
                  type="button"
                  onClick={onCycleWallpaper}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--accent-fg)] hover:border-[var(--accent)]"
                >
                  Cycle
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--text-main)]">Auto-Group Albums</div>
                  <div className="text-[9.5px] text-[var(--text-muted)]">2+ photos/videos ≤90s</div>
                </div>
                <button
                  type="button"
                  onClick={() => setAlbumGrouping(!albumGrouping)}
                  className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                    albumGrouping
                      ? 'bg-[var(--accent)] text-[var(--accent-btn-fg)]'
                      : 'border border-[var(--border-subtle)] bg-[var(--canvas-bg)] text-[var(--text-dim)]'
                  }`}
                >
                  {albumGrouping ? 'ON' : 'OFF'}
                </button>
              </div>

              <div>
                <div className="mb-1 text-[10px] text-[var(--text-dim)]">Emoji Pack</div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setEmojiPack('noto')}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold ${
                      emojiPack === 'noto'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-subtle)] bg-[var(--canvas-bg)] text-[var(--text-dim)]'
                    }`}
                  >
                    Noto Color
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmojiPack('system')}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold ${
                      emojiPack === 'system'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-subtle)] bg-[var(--canvas-bg)] text-[var(--text-dim)]'
                    }`}
                  >
                    System
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-dim)]">
                  <span>Emoji Animation</span>
                  <span className="font-semibold text-[var(--accent)]">
                    {emojiAnimLevel === 0 ? 'Off' : emojiAnimLevel === 1 ? 'Subtle' : 'Animated'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={1}
                  value={emojiAnimLevel}
                  onChange={(e) => setEmojiAnimLevel(Number(e.target.value) as EmojiAnimLevel)}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
                <div className="mt-1 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {['😭', '🔥', '✨'].map((em) => (
                      <JumboEmoji key={em} grapheme={em} sizePx={22} animLevel={emojiAnimLevel} />
                    ))}
                  </div>
                  <span className="text-[9px] text-[var(--text-muted)]">Noto · CC BY 4.0</span>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-dim)]">
                  <span>Filmstrip Auto-Fade</span>
                  <span className="font-semibold text-[var(--accent)]">
                    {lightboxFadeSec === 0 ? 'Always' : `${lightboxFadeSec}s`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={1}
                  value={lightboxFadeSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLightboxFadeSec(v === 1 ? 2 : v);
                  }}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-medium text-[var(--text-main)]">Loop Videos</div>
                  <div className="text-[9.5px] text-[var(--text-muted)]">Auto-repeat inline &amp; Lightbox</div>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoLoop(!videoLoop)}
                  className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                    videoLoop
                      ? 'bg-[var(--accent)] text-[var(--accent-btn-fg)]'
                      : 'border border-[var(--border-subtle)] bg-[var(--canvas-bg)] text-[var(--text-dim)]'
                  }`}
                >
                  {videoLoop ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          )}

          <div className="flex h-[46px] w-full items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2 shadow-sm">
            <button
              type="button"
              onClick={() => setQuickCtrlOpen((v) => !v)}
              title="Quick View Controls (Theme, Albums, Emoji Animation, Filmstrip Fade)"
              aria-label="Quick View Controls"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                quickCtrlOpen
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-dim)] hover:bg-[var(--surface-2)] hover:text-[var(--text-main)]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = quickSearch.trim();
                onSearchThisChat(q);
                setQuickSearch('');
              }}
              className="flex min-w-0 flex-1 items-center gap-1.5 px-1"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <input
                ref={quickSearchInputRef}
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.blur();
                    (document.querySelector('[data-app-root="true"]') as HTMLElement | null)?.focus({
                      preventScroll: true,
                    });
                  }
                }}
                placeholder="Search in this chat..."
                className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
              />
            </form>

            <button
              type="button"
              onClick={() => {
                setInfoOpen(false);
                setDockTab((cur) => (cur === 'starred' ? null : 'starred'));
              }}
              title="Toggle live Starred Messages side panel"
              aria-label="Starred Messages side panel"
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors ${
                dockTab === 'starred'
                  ? 'bg-amber-500 text-black'
                  : 'bg-[var(--surface-2)] text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${dockTab === 'starred' ? 'fill-black' : ''}`} />
              <span className="hidden xl:inline">Starred</span>
              {starredCount > 0 && (
                <span className="text-[10px] opacity-90">{starredCount.toLocaleString()}</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setInfoOpen(false);
                setDockTab((cur) => (cur === 'pinned' ? null : 'pinned'));
              }}
              title="Toggle live Pinned Messages side panel"
              aria-label="Pinned Messages side panel"
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors ${
                dockTab === 'pinned'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'bg-[var(--surface-2)] text-[var(--text-main)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-fg)]'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Pinned</span>
              {pinnedMsgs.length > 0 && (
                <span className="text-[10px] opacity-90">{pinnedMsgs.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openInfoTab('media')}
              title="Open Media, Voice & Files drawer"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--surface-2)] px-2 text-[11px] font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-fg)]"
            >
              <Images className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Media</span>
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setDatePopOpen((v) => !v)}
              title="Jump to Date"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--surface-2)] px-2 text-[11px] font-medium text-[var(--text-main)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-fg)]"
            >
              <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="hidden xl:inline">Date</span>
            </button>
          </div>
        </div>
      )}
      </section>

      {dockTab && (
        <ChatDockPanel
          tab={dockTab}
          onChangeTab={setDockTab}
          onClose={() => setDockTab(null)}
          chat={chat}
          manifest={manifest}
          source={source}
          pinnedMsgs={pinnedMsgs}
          visibleMessages={visibleMessages}
          onUnpinMsg={handleUnpinMsgById}
          onJumpToMsg={handleJumpTsAndId}
          onOpenMediaItem={openFullLightboxForItem}
        />
      )}

      <ChatInfoDrawer
        open={infoOpen}
        initialTab={infoTab}
        onClose={() => setInfoOpen(false)}
        chat={chat}
        manifest={manifest}
        source={source}
        loadedMessages={visibleMessages}
        isPinned={isPinned}
        onTogglePin={onTogglePin}
        onJumpFirst={handleJumpFirst}
        onFilterDeleted={() => openInfoTab('deleted')}
        onSearchChat={() => onSearchThisChat()}
        onJumpToMsg={handleJumpTsAndId}
      />

      <MediaLightbox
        items={lightboxItems}
        index={lightboxIndex}
        onChangeIndex={setLightboxIndex}
        onClose={() => {
          lightboxLoadSeqRef.current += 1;
          currentLightboxIdRef.current = null;
          setLightboxLoading(false);
          setLightboxIndex(-1);
          pauseAllMedia();
        }}
        manifest={manifest}
        source={source}
        loadingGallery={lightboxLoading}
        onJumpToChat={handleJumpTsAndId}
      />

      <ExportChatModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        chat={chat}
        source={source}
        loadedMessages={visibleMessages}
      />
    </div>
  );
});
