import { useCallback, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  LocateFixed,
  PictureInPicture2,
  Play,
  Repeat,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DataSource } from '../db';
import { useThumbUrl } from '../hooks/useThumbUrl';
import { openFileInNewTab, triggerFileDownload } from '../mediaGallery';
import { pauseAllMedia } from '../mediaPlayback';
import { isEditableTarget } from '../shortcuts';
import type { Manifest, MediaMeta } from '../types';
import { useUiTheme } from '../uiTheme';

export interface LightboxItem {
  id: number;
  ts: number;
  sender?: string;
  fromMe?: boolean;
  media?: MediaMeta;
  caption?: string;
  isGif?: boolean;
  isVideo?: boolean;
  thumbUri?: string;
  directUrl: string | null;
  startTime?: number;
}

interface Props {
  items: LightboxItem[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
  onJumpToChat?: (msgId: number, ts: number) => void;
  manifest?: Manifest | null;
  source?: DataSource | null;
  loadingGallery?: boolean;
}

const SPEEDS = [0.5, 1, 1.25, 1.5, 2] as const;

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(secs: number): string {
  if (!secs) return '';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function FilmstripTile({
  item,
  isActive,
  manifest,
  source,
  onClick,
}: {
  item: LightboxItem;
  isActive: boolean;
  manifest: Manifest | null;
  source: DataSource | null;
  onClick: () => void;
}) {
  const thumbUri = useThumbUrl(item.media?.path, manifest, source);
  const [imgErr, setImgErr] = useState(false);
  const src = thumbUri || item.thumbUri || (!item.isVideo && !item.isGif ? item.directUrl : null);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLButtonElement).blur();
        onClick();
      }}
      aria-current={isActive ? 'true' : undefined}
      title={`${new Date(item.ts).toLocaleDateString()}${item.media?.name ? ` · ${item.media.name}` : ''}`}
      className={`relative h-[54px] w-[54px] overflow-hidden rounded-lg bg-[#1d2022] transition-all duration-150 ${
        isActive
          ? 'z-10 scale-[1.06] opacity-100 ring-[3px] ring-[var(--accent)] ring-offset-2 ring-offset-[#141617] shadow-[0_0_16px_var(--pulse-glow)]'
          : 'opacity-55 hover:opacity-95'
      }`}
    >
      {src && !imgErr ? (
        <img
          src={src}
          alt={item.media?.name || 'Media'}
          loading="lazy"
          onError={() => setImgErr(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#232628] text-white/60">
          {item.isVideo || item.isGif ? (
            <Film className="h-4 w-4" />
          ) : (
            <ImageIcon className="h-4 w-4" />
          )}
        </div>
      )}
      {(item.isVideo || item.isGif) && (
        <div className="absolute bottom-0.5 left-0.5 flex items-center gap-0.5 rounded bg-black/75 px-1 py-px text-[8.5px] font-semibold leading-none text-white">
          <Play className="h-2 w-2 fill-current" />
          <span>{item.isGif ? 'GIF' : formatDuration(item.media?.dur || 0) || 'Vid'}</span>
        </div>
      )}
      {isActive && (
        <div className="pointer-events-none absolute inset-x-1 bottom-0.5 h-[3px] rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" />
      )}
    </button>
  );
}

export function MediaLightbox({
  items,
  index,
  onChangeIndex,
  onClose,
  onJumpToChat,
  manifest = null,
  source = null,
  loadingGallery = false,
}: Props) {
  const item = items[index];
  const { lightboxFadeSec, videoLoop, setVideoLoop } = useUiTheme();
  const appliedStartTimeRef = useRef<number | null>(null);

  const [uiVisible, setUiVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [playbackRate, setPlaybackRate] = useState<(typeof SPEEDS)[number]>(1);
  const [hudMsg, setHudMsg] = useState<string | null>(null);
  const hoveringChromeRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; px: number; py: number }>({
    active: false,
    sx: 0,
    sy: 0,
    px: 0,
    py: 0,
  });
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const showHud = useCallback((text: string) => {
    setHudMsg(text);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudMsg(null), 1100);
  }, []);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, []);

  const stripVirtualizer = useVirtualizer({
    horizontal: true,
    count: items.length,
    getScrollElement: () => stripRef.current,
    estimateSize: () => 62,
    overscan: 16,
  });

  const canPip =
    typeof document !== 'undefined' &&
    Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);

  const wakeUi = useCallback(() => {
    setUiVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (lightboxFadeSec > 0 && !hoveringChromeRef.current) {
      hideTimerRef.current = window.setTimeout(() => {
        if (!hoveringChromeRef.current) setUiVisible(false);
      }, lightboxFadeSec * 1000);
    }
  }, [lightboxFadeSec]);

  useEffect(() => {
    if (!item) return;
    wakeUi();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [item?.id, index, wakeUi]);

  // Pause any background chat media whenever lightbox opens or switches item; stop cleanly on close/unmount
  useEffect(() => {
    if (!item) {
      pauseAllMedia();
      return;
    }
    pauseAllMedia(videoRef.current);
    appliedStartTimeRef.current = null;
    return () => {
      videoRef.current?.pause();
    };
  }, [item?.id]);

  // Reset zoom/pan when switching items (keep playbackRate user choice)
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragRef.current.active = false;
  }, [item?.id]);

  // Smoothly center the currently viewed media tile in the virtualized filmstrip
  useEffect(() => {
    if (!item || items.length === 0) return;
    const raf = window.requestAnimationFrame(() => {
      try {
        stripVirtualizer.scrollToIndex(index, { align: 'center', behavior: 'smooth' });
      } catch {
        if (stripRef.current) {
          const targetLeft = Math.max(0, index * 62 - stripRef.current.clientWidth / 2 + 31);
          stripRef.current.scrollTo({ left: targetLeft, behavior: 'smooth' });
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [index, items.length, item?.id, stripVirtualizer]);

  // Auto-focus Lightbox stage on open and every media switch so Spacebar & arrows ALWAYS work without mouse clicks!
  useEffect(() => {
    if (!item) return;
    stageRef.current?.focus({ preventScroll: true });
  }, [item?.id]);

  // Capture-phase keyboard engine: owns Space, arrows, video & zoom keys immediately after filmstrip clicks!
  useEffect(() => {
    if (!item) return;
    const isPlayable = Boolean(item.isVideo || item.isGif);

    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const key = e.key;
      const lower = key.toLowerCase();
      const vid = videoRef.current;

      const claim = () => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        wakeUi();
      };

      if (key === 'Escape') {
        claim();
        onClose();
        return;
      }

      if (e.code === 'Space' || key === ' ' || lower === 'k') {
        if (isPlayable && vid) {
          claim();
          if (vid.paused || vid.ended) {
            vid.play().then(() => showHud('Playing ▶')).catch(() => showHud('Press Play'));
          } else {
            vid.pause();
            showHud('Paused ⏸');
          }
        }
        return;
      }

      if (key === 'ArrowLeft') {
        if (e.shiftKey && isPlayable && vid) {
          claim();
          vid.currentTime = Math.max(0, vid.currentTime - 5);
          showHud('-5s');
        } else if (index > 0) {
          claim();
          onChangeIndex(index - 1);
        }
        return;
      }

      if (key === 'ArrowRight') {
        if (e.shiftKey && isPlayable && vid) {
          claim();
          const maxT = Number.isFinite(vid.duration) ? vid.duration : vid.currentTime + 5;
          vid.currentTime = Math.min(maxT, vid.currentTime + 5);
          showHud('+5s');
        } else if (index < items.length - 1) {
          claim();
          onChangeIndex(index + 1);
        }
        return;
      }

      if (lower === 'j' && isPlayable && vid) {
        claim();
        vid.currentTime = Math.max(0, vid.currentTime - 5);
        showHud('-5s');
        return;
      }
      if (lower === 'l' && isPlayable && vid) {
        claim();
        const maxT = Number.isFinite(vid.duration) ? vid.duration : vid.currentTime + 5;
        vid.currentTime = Math.min(maxT, vid.currentTime + 5);
        showHud('+5s');
        return;
      }
      if (lower === 'r' && isPlayable) {
        claim();
        const next = !videoLoop;
        setVideoLoop(next);
        showHud(next ? 'Loop ON' : 'Loop OFF');
        return;
      }
      if (lower === 'm' && isPlayable && vid) {
        claim();
        vid.muted = !vid.muted;
        showHud(vid.muted ? 'Muted' : 'Unmuted');
        return;
      }
      if (lower === 's' && isPlayable) {
        claim();
        const next = SPEEDS[(SPEEDS.indexOf(playbackRate) + 1) % SPEEDS.length];
        setPlaybackRate(next);
        if (vid) vid.playbackRate = next;
        showHud(`Speed ${next}×`);
        return;
      }
      if (lower === 'f') {
        claim();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          stageRef.current?.requestFullscreen?.().catch(() => {});
        }
        return;
      }
      if (lower === 'g' && onJumpToChat) {
        claim();
        onJumpToChat(item.id, item.ts);
        onClose();
        return;
      }
      if (lower === 'd' && item.directUrl) {
        claim();
        triggerFileDownload(item.directUrl, item.media?.name);
        showHud('Downloading...');
        return;
      }
      if (key === '+' || key === '=') {
        claim();
        setZoom((z) => {
          const next = Math.min(4, Number((z + 0.4).toFixed(2)));
          showHud(`Zoom ${Math.round(next * 100)}%`);
          return next;
        });
        return;
      }
      if (key === '-') {
        claim();
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.4).toFixed(2)));
          if (next === 1) setPan({ x: 0, y: 0 });
          showHud(`Zoom ${Math.round(next * 100)}%`);
          return next;
        });
        return;
      }
      if (key === '0') {
        claim();
        setZoom(1);
        setPan({ x: 0, y: 0 });
        showHud('Zoom 100%');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [item, index, items.length, onChangeIndex, onClose, onJumpToChat, wakeUi, videoLoop, setVideoLoop, playbackRate, showHud]);

  if (!item) return null;

  const hasPrev = index > 0;
  const hasNext = index < items.length - 1;
  const visualUrl = item.directUrl || item.thumbUri || '';
  const senderLabel = item.fromMe ? 'You' : item.sender || 'Shared Media';
  const isPlayableVideo = Boolean(item.isVideo || item.isGif);

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(playbackRate) + 1) % SPEEDS.length];
    setPlaybackRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const handleTogglePip = async () => {
    try {
      const doc = document as Document & {
        pictureInPictureElement?: Element | null;
        exitPictureInPicture?: () => Promise<void>;
      };
      if (doc.pictureInPictureElement && doc.exitPictureInPicture) {
        await doc.exitPictureInPicture();
      } else if (
        videoRef.current &&
        typeof videoRef.current.requestPictureInPicture === 'function'
      ) {
        await videoRef.current.requestPictureInPicture();
      }
    } catch {
      // ignore PiP denial
    }
  };

  const chromeFadeClass = uiVisible
    ? 'opacity-100 transition-opacity duration-200'
    : 'opacity-0 pointer-events-none transition-opacity duration-300';

  const onChromeEnter = () => {
    hoveringChromeRef.current = true;
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setUiVisible(true);
  };

  const onChromeLeave = () => {
    hoveringChromeRef.current = false;
    wakeUi();
  };

  return (
    <div
      ref={stageRef}
      tabIndex={-1}
      data-lightbox-open="true"
      className="fixed inset-0 z-[70] flex flex-col bg-[#0e0f10]/96 outline-none backdrop-blur-sm select-none"
      onClick={onClose}
      onMouseMove={wakeUi}
      onPointerDown={wakeUi}
      onTouchStart={wakeUi}
    >
      {hudMsg && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-[80] -translate-x-1/2 rounded-full border border-white/15 bg-black/80 px-3.5 py-1 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
          {hudMsg}
        </div>
      )}
      {/* Top Media Header (Auto-fading) */}
      <div
        className={`relative z-20 flex items-center justify-between gap-2 border-b border-white/10 bg-[#141617]/88 px-3.5 py-2.5 text-white backdrop-blur-md ${chromeFadeClass}`}
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={onChromeEnter}
        onMouseLeave={onChromeLeave}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-fg)]">
            {senderLabel.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{senderLabel}</div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9aa0a6]">
              <span>{new Date(item.ts).toLocaleString()}</span>
              {item.media?.size ? <span>· {formatBytes(item.media.size)}</span> : null}
              {item.media?.name ? (
                <span className="hidden sm:inline truncate max-w-[240px]">· {item.media.name}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isPlayableVideo && visualUrl && (
            <div className="hidden sm:flex items-center gap-0.5 rounded-full bg-white/10 px-1 py-0.5">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(1, Number((zoom - 0.5).toFixed(2)));
                  setZoom(next);
                  if (next === 1) setPan({ x: 0, y: 0 });
                }}
                title="Zoom out (-)"
                className="rounded-full p-1 text-white hover:bg-white/15"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title="Reset zoom (0)"
                className="min-w-[40px] px-1 text-[10.5px] font-semibold text-white/90"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
                title="Zoom in (+)"
                className="rounded-full p-1 text-white hover:bg-white/15"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isPlayableVideo && item.directUrl && (
            <>
              <button
                type="button"
                onClick={() => setVideoLoop(!videoLoop)}
                title={videoLoop ? 'Video loop ON (click to turn off)' : 'Video loop OFF (click to loop)'}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  videoLoop || item.isGif
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)] ring-1 ring-[var(--accent)]/60'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{videoLoop || item.isGif ? 'Loop ON' : 'Loop'}</span>
              </button>
              <button
                type="button"
                onClick={cycleSpeed}
                title="Playback speed"
                className="rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                {playbackRate}×
              </button>
              {canPip && (
                <button
                  type="button"
                  onClick={handleTogglePip}
                  title="Picture in Picture"
                  className="hidden sm:flex rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
              )}
            </>
          )}

          {onJumpToChat && (
            <button
              type="button"
              onClick={() => {
                onJumpToChat(item.id, item.ts);
                onClose();
              }}
              title="Jump to this message in chat"
              className="flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:brightness-110"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Show in chat</span>
            </button>
          )}
          {item.directUrl && (
            <>
              <button
                type="button"
                onClick={() => openFileInNewTab(item.directUrl!)}
                title="Open file in new tab"
                className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              >
                <ExternalLink className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => triggerFileDownload(item.directUrl!, item.media?.name)}
                title="Download to Downloads folder"
                className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
              </button>
            </>
          )}
          {item.media?.driveId && (
            <a
              href={`https://drive.google.com/file/d/${encodeURIComponent(item.media.driveId)}/preview`}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in Drive Player"
              className="rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-[#9fd3ff] hover:bg-white/20"
            >
              Drive
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Media Viewport */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden p-3"
        onClick={onClose}
        onWheel={(e) => {
          if (isPlayableVideo || !visualUrl) return;
          if (e.ctrlKey) e.preventDefault();
          e.stopPropagation();
          wakeUi();
          const delta = e.deltaY < 0 ? 0.25 : -0.25;
          setZoom((prev) => {
            const next = Math.max(1, Math.min(4, Number((prev + delta).toFixed(2))));
            if (next === 1) setPan({ x: 0, y: 0 });
            return next;
          });
        }}
      >
        {hasPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLButtonElement).blur();
              onChangeIndex(index - 1);
            }}
            aria-label="Previous media"
            className={`absolute left-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/15 hover:bg-black/85 ${chromeFadeClass}`}
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <div
          className="flex max-h-full max-w-full flex-col items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {isPlayableVideo ? (
            item.directUrl ? (
              <video
                key={item.id}
                ref={videoRef}
                src={item.directUrl}
                poster={item.thumbUri}
                controls
                autoPlay
                loop={Boolean(item.isGif || videoLoop)}
                playsInline
                onLoadedMetadata={() => {
                  const vid = videoRef.current;
                  if (!vid) return;
                  vid.playbackRate = playbackRate;
                  if (
                    item.startTime &&
                    item.startTime > 0 &&
                    appliedStartTimeRef.current !== item.id
                  ) {
                    appliedStartTimeRef.current = item.id;
                    try {
                      vid.currentTime = item.startTime;
                    } catch {
                      // ignore seek before ready
                    }
                  }
                  if (vid.paused) {
                    vid.play().catch(() => {});
                  }
                }}
                onPlay={() => {
                  if (videoRef.current) {
                    videoRef.current.playbackRate = playbackRate;
                    pauseAllMedia(videoRef.current);
                  }
                }}
                className="max-h-[70vh] max-w-[92vw] rounded-lg bg-black shadow-2xl"
              />
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#1a1d1f] px-8 py-10 text-center text-sm text-[#9aa0a6]">
                Original video file is not present on disk (View Once or purged in backup).
              </div>
            )
          ) : visualUrl ? (
            <img
              key={item.id}
              src={visualUrl}
              alt={item.media?.name || 'Media preview'}
              draggable={false}
              onDoubleClick={() => {
                if (zoom > 1) {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                } else {
                  setZoom(2.2);
                }
              }}
              onPointerDown={(e) => {
                if (zoom <= 1) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = {
                  active: true,
                  sx: e.clientX,
                  sy: e.clientY,
                  px: pan.x,
                  py: pan.y,
                };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                setPan({
                  x: dragRef.current.px + (e.clientX - dragRef.current.sx),
                  y: dragRef.current.py + (e.clientY - dragRef.current.sy),
                });
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
              }}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                cursor: zoom > 1 ? 'grab' : 'zoom-in',
              }}
              className="max-h-[70vh] max-w-[92vw] rounded-lg object-contain shadow-2xl transition-transform duration-100"
            />
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#1a1d1f] px-8 py-10 text-center text-sm text-[#9aa0a6]">
              Original photo file is not present on disk (View Once or purged in backup).
            </div>
          )}

          {item.caption && (
            <p className="mt-2.5 max-w-2xl rounded-xl bg-black/65 px-4 py-1.5 text-center text-xs text-[#e9edef] backdrop-blur-xs">
              {item.caption}
            </p>
          )}
        </div>

        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLButtonElement).blur();
              onChangeIndex(index + 1);
            }}
            aria-label="Next media"
            className={`absolute right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/15 hover:bg-black/85 ${chromeFadeClass}`}
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Bottom Auto-Fading Virtualized Full-History Filmstrip */}
      <div
        className={`relative z-20 flex flex-col items-center gap-1.5 border-t border-white/10 bg-[#141617]/90 px-3 pt-2 pb-2.5 backdrop-blur-md ${chromeFadeClass}`}
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={onChromeEnter}
        onMouseLeave={onChromeLeave}
      >
        <div
          ref={stripRef}
          onWheel={(e) => {
            if (!stripRef.current) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.preventDefault();
              stripRef.current.scrollLeft += e.deltaY * 1.4;
            }
          }}
          className="w-full overflow-x-auto px-2 py-1.5 no-scrollbar"
        >
          <div
            style={{
              width: `${stripVirtualizer.getTotalSize()}px`,
              height: '58px',
              position: 'relative',
              margin: '0 auto',
            }}
          >
            {stripVirtualizer.getVirtualItems().map((vCol) => {
              const fi = items[vCol.index];
              if (!fi) return null;
              return (
                <div
                  key={fi.id}
                  style={{
                    position: 'absolute',
                    top: '2px',
                    left: 0,
                    width: '62px',
                    display: 'flex',
                    justifyContent: 'center',
                    transform: `translate3d(${vCol.start}px, 0, 0)`,
                  }}
                >
                  <FilmstripTile
                    item={fi}
                    isActive={vCol.index === index}
                    manifest={manifest}
                    source={source}
                    onClick={() => onChangeIndex(vCol.index)}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[10.5px] font-medium text-[#9aa0a6]">
          <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-fg)]">
            {(index + 1).toLocaleString()} / {items.length.toLocaleString()}
          </span>
          {loadingGallery && (
            <span className="inline-flex items-center gap-1 text-[var(--accent-fg)]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading full chat gallery...
            </span>
          )}
          {!loadingGallery && lightboxFadeSec > 0 && (
            <span className="hidden sm:inline text-[10px] text-[#7b8186]">
              Auto-hides after {lightboxFadeSec}s · Scroll wheel glides filmstrip
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
