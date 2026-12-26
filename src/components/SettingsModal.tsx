import { useEffect, useRef, useState } from 'react';
import { Bug, Cloud, Download, FolderOpen, HardDrive, ImageDown, Keyboard, RotateCcw, ShieldCheck, Trash, Upload, X } from 'lucide-react';
import { SHORTCUT_DEFS } from '../shortcuts';
import { ShortcutsPanel } from './ShortcutsModal';
import { db, getStorageQuotaInfo, getSyncedThumbPackCount } from '../db';
import { buildViewerDebugReport } from '../diagnostics';
import { readImportBadgeMode, writeImportBadgeMode } from '../importPrefs';
import type { ImportBadgeMode, Manifest } from '../types';
import { useUiTheme, type EmojiAnimLevel } from '../uiTheme';
import {
  exportManualOverridesJson,
  getManualOverrideStats,
  importManualOverridesJson,
  resetManualOverrides,
  useViewerState,
} from '../viewerState';

interface Props {
  open: boolean;
  initialTab?: 'general' | 'shortcuts';
  onClose: () => void;
  manifest: Manifest | null;
  persistentGranted: boolean | null;
  onPickFolder: () => void;
  onReloadLocal: () => void;
  onCacheAllThumbs: (onProgress: (done: number, total: number) => void) => Promise<void>;
}

export function SettingsModal({
  open,
  initialTab = 'general',
  onClose,
  manifest,
  persistentGranted,
  onPickFolder,
  onReloadLocal,
  onCacheAllThumbs,
}: Props) {
  const {
    skin,
    emojiPack,
    albumGrouping,
    emojiAnimLevel,
    lightboxFadeSec,
    videoLoop,
    setSkin,
    setEmojiPack,
    setAlbumGrouping,
    setEmojiAnimLevel,
    setLightboxFadeSec,
    setVideoLoop,
  } = useUiTheme();
  const { state: viewerState, diskStatus } = useViewerState();
  const stateStats = getManualOverrideStats(viewerState);
  const [stateMsg, setStateMsg] = useState('');
  const importStateRef = useRef<HTMLInputElement>(null);
  const [quota, setQuota] = useState<{ usedMb: number; quotaMb: number } | null>(null);
  const [syncedPacks, setSyncedPacks] = useState<number>(0);
  const [cachingThumbs, setCachingThumbs] = useState(false);
  const [thumbStatus, setThumbStatus] = useState('');
  const [zipPath, setZipPath] = useState('');
  const [zipChat, setZipChat] = useState('');
  const [zipMyPhone, setZipMyPhone] = useState('');
  const [zipMe, setZipMe] = useState('You');
  const [zipBusy, setZipBusy] = useState(false);
  const [zipStatus, setZipStatus] = useState('');
  const [importBadgeMode, setImportBadgeMode] = useState<ImportBadgeMode>(() => readImportBadgeMode());
  const [activeTab, setActiveTab] = useState<'general' | 'shortcuts'>(initialTab);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setImportBadgeMode(readImportBadgeMode());
    getStorageQuotaInfo().then(setQuota);
    getSyncedThumbPackCount().then(setSyncedPacks);
  }, [open, initialTab]);

  if (!open) return null;

  const totalPacks = manifest?.thumbPacks?.length ?? 0;

  const handleClearCache = async () => {
    await db.shards.clear();
    await db.searchItems.clear();
    await db.thumbs.clear();
    await db.meta.clear();
    await db.chats.clear();
    window.location.reload();
  };

  const handleDownloadDebug = async () => {
    const json = await buildViewerDebugReport(manifest);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vault_viewer_debug_report_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCacheAll = async () => {
    setCachingThumbs(true);
    setThumbStatus('Starting...');
    try {
      await onCacheAllThumbs((done, total) => {
        setThumbStatus(`${done}/${total} packs cached`);
        setSyncedPacks(done);
      });
      getStorageQuotaInfo().then(setQuota);
      setThumbStatus('All thumbnail packs cached!');
    } catch (err) {
      setThumbStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setCachingThumbs(false);
    }
  };

  const handleImportZipLocal = async () => {
    if (!zipPath.trim()) {
      setZipStatus('Enter path to a .zip or _chat.txt export file.');
      return;
    }
    setZipBusy(true);
    setZipStatus('Importing into _extras/zip_imports/ and rebuilding index...');
    try {
      const res = await fetch('./local-import-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: zipPath.trim(),
          chat: zipChat.trim(),
          myPhone: zipMyPhone.trim(),
          me: zipMe.trim() || 'You',
          rebuildIndex: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; output?: string };
      if (!res.ok || !data.ok) {
        setZipStatus(data.error || data.output || `Import failed (${res.status})`);
        return;
      }
      setZipStatus('Imported OK! Click "Sync Local Index" below to reload chats.');
      setZipPath('');
    } catch (err) {
      setZipStatus(err instanceof Error ? `PC bridge unavailable: ${err.message}` : String(err));
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Archive Vault and Settings"
    >
      <div
        className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--panel-bg)] p-5 shadow-2xl ${
          activeTab === 'shortcuts' ? 'h-[84vh] max-w-3xl' : 'max-w-lg'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--text-main)]">Archive Vault &amp; Settings</h3>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1 text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-3 grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-[var(--canvas-bg)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`rounded-lg py-1.5 font-semibold transition-colors ${
              activeTab === 'general'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
            }`}
          >
            Settings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shortcuts')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition-colors ${
              activeTab === 'shortcuts'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>Shortcuts ({SHORTCUT_DEFS.length})</span>
          </button>
        </div>

        {activeTab === 'shortcuts' ? (
          <ShortcutsPanel />
        ) : (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5 text-xs">
          {/* Appearance: UI Theme (WA Dark Default <-> TG Dark) + Emoji Pack */}
          <div className="space-y-2.5 rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3">
            <div className="font-semibold text-[var(--accent-fg)]">Appearance (Theme &amp; Emoji Pack)</div>
            <div>
              <div className="mb-1 text-[10.5px] text-[var(--text-dim)]">UI Theme (remembers your last click)</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSkin('whatsapp')}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    skin === 'whatsapp'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  WhatsApp Dark (Default)
                </button>
                <button
                  type="button"
                  onClick={() => setSkin('telegram')}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    skin === 'telegram'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  Telegram Dark
                </button>
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--text-dim)]">
                <span>Emoji Pack</span>
                <span className="text-[var(--accent)]">
                  {emojiPack === 'noto' ? 'OFL 1.1 / Legal' : 'OS Native'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEmojiPack('noto')}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    emojiPack === 'noto'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  Noto Color 😀
                </button>
                <button
                  type="button"
                  onClick={() => setEmojiPack('system')}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    emojiPack === 'system'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  System Native 😀
                </button>
              </div>
              <p className="mt-1.5 text-[10.5px] text-[var(--text-muted)]">
                Preview:{' '}
                <span className={emojiAnimLevel === 1 ? 'emoji-subtle-anim' : ''}>
                  😂 ❤️ 🔥 ✨ 🙏 🎉 🥺 👍
                </span>{' '}
                — Static: Noto Color Emoji (OFL 1.1). Animated: Google Noto Emoji (CC BY 4.0).
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--text-dim)]">
                  <span>Auto-Group Media Albums</span>
                  <span className="text-[var(--accent)]">{albumGrouping ? 'ON' : 'OFF'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setAlbumGrouping(true)}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                      albumGrouping
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    Group (ON)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlbumGrouping(false)}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                      !albumGrouping
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    Separate (OFF)
                  </button>
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--text-dim)]">
                  <span>Emoji Animation</span>
                  <span className="text-[var(--accent)]">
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
                <div className="flex justify-between text-[9.5px] text-[var(--text-muted)]">
                  <span>Off</span>
                  <span>Subtle</span>
                  <span>Animated</span>
                </div>
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--text-dim)]">
                <span>Lightbox Filmstrip Auto-Fade</span>
                <span className="text-[var(--accent)]">
                  {lightboxFadeSec === 0 ? 'Always visible' : `${lightboxFadeSec}s idle`}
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
              <div className="flex justify-between text-[9.5px] text-[var(--text-muted)]">
                <span>Always</span>
                <span>2s</span>
                <span>5s</span>
                <span>8s</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                <div className="text-[10.5px] font-medium text-[var(--text-main)]">Loop Videos</div>
                <div className="text-[9.5px] text-[var(--text-muted)]">Auto-repeat videos inline &amp; in Lightbox</div>
              </div>
              <button
                type="button"
                onClick={() => setVideoLoop(!videoLoop)}
                className={`rounded-lg px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                  videoLoop
                    ? 'bg-[var(--accent)] text-[var(--accent-btn-fg)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)]'
                }`}
              >
                {videoLoop ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* Manifest Stats */}
          <div className="rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-[var(--accent-fg)]">
              <HardDrive className="h-4 w-4" />
              <span>Offline Vault Summary</span>
            </div>
            {manifest ? (
              <div className="grid grid-cols-2 gap-1.5 text-[var(--text-main)]">
                <div>Chats: {manifest.totalChats.toLocaleString()}</div>
                <div>Messages: {manifest.totalMessages.toLocaleString()}</div>
                <div>Deleted / Revoked: {manifest.totalDeleted.toLocaleString()}</div>
                <div>Edited: {manifest.totalEdited.toLocaleString()}</div>
                <div>Media Tracked: {manifest.totalMedia.toLocaleString()}</div>
                <div>Call Logs: {(manifest.totalCalls ?? 0).toLocaleString()}</div>
                <div>Small Bundles: {(manifest.smallChatBundles?.length ?? 0).toLocaleString()}</div>
                <div>
                  Thumb Packs: {syncedPacks}/{totalPacks}
                </div>
              </div>
            ) : (
              <p className="text-[var(--text-muted)]">No archive loaded yet.</p>
            )}
          </div>

          {/* Stage 3 Cloud Placeholder (Dummy while Offline Focus) */}
          <div className="rounded-xl bg-[var(--canvas-bg)] p-3 space-y-2 border border-white/5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-dim)]">
                <Cloud className="h-4 w-4 text-sky-400/70" />
                <span>Google Drive Cloud Streaming</span>
              </div>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                Stage 3 — Later (Dummy)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--text-muted)]">
                Running in <strong className="text-emerald-300">100% Offline Mode</strong> via local streaming &amp; IndexedDB. Cloud sync stays paused until Stage 3.
              </p>
              <button
                type="button"
                disabled
                title="Cloud mode is disabled while focused on Offline Vault"
                className="shrink-0 cursor-not-allowed rounded-lg border border-white/10 bg-[var(--panel-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)] opacity-70"
              >
                Connect Drive (Soon)
              </button>
            </div>
          </div>

          {/* Browser Persistence & Quota Meter */}
          <div className="space-y-1.5 rounded-xl bg-[var(--canvas-bg)] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-sky-400" />
                <span className="text-[var(--text-main)]">Persistent Browser Storage</span>
              </div>
              <span className={persistentGranted ? 'text-emerald-400' : 'text-amber-300'}>
                {persistentGranted ? 'Granted' : 'Best-effort (Install PWA for lock)'}
              </span>
            </div>
            {quota && (
              <div className="flex items-center justify-between text-[11px] text-[var(--text-dim)]">
                <span>Browser Origin Usage</span>
                <span>
                  {quota.usedMb.toLocaleString()} MB used / {quota.quotaMb.toLocaleString()} MB quota
                </span>
              </div>
            )}
            {totalPacks > 8 && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[var(--text-dim)]">
                  {thumbStatus || `Auto-synced recent 8/${totalPacks} packs to protect space`}
                </span>
                <button
                  onClick={handleCacheAll}
                  disabled={cachingThumbs || syncedPacks >= totalPacks}
                  className="flex items-center gap-1 rounded-lg bg-[var(--surface-1)] px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-[var(--surface-2)] disabled:opacity-50"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  {syncedPacks >= totalPacks ? 'All Cached' : 'Cache All Thumbs'}
                </button>
              </div>
            )}
          </div>

          {/* Import WhatsApp .zip Export (PC Local Bridge) */}
          <div className="space-y-2 rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--accent-fg)]">
                <FolderOpen className="h-4 w-4" />
                <span>Import WhatsApp .zip Chat</span>
              </div>
              <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                _extras/zip_imports/
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              On PC, merges into an existing chat (auto-matches phone digits) or creates a new chat without touching pure phone <code>Media/</code>. On mobile/web, use WTSB Builder on PC.
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <input
                type="text"
                value={zipPath}
                onChange={(e) => setZipPath(e.target.value)}
                placeholder="Path to .zip or _chat.txt"
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400"
              />
              <input
                type="text"
                value={zipChat}
                onChange={(e) => setZipChat(e.target.value)}
                placeholder="Target chat (optional — auto-detect)"
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={zipMyPhone}
                onChange={(e) => setZipMyPhone(e.target.value)}
                placeholder="Your phone # (blank = saved)"
                className="w-44 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2 py-1 text-[11px] text-white outline-none focus:border-sky-400"
              />
              <input
                type="text"
                value={zipMe}
                onChange={(e) => setZipMe(e.target.value)}
                placeholder="Your name(s) (You)"
                className="w-32 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-2 py-1 text-[11px] text-white outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={handleImportZipLocal}
                disabled={zipBusy}
                className="rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[var(--surface-2)] disabled:opacity-50"
              >
                {zipBusy ? 'Importing...' : 'Import .zip'}
              </button>
            </div>
            {zipStatus && <div className="text-[11px] text-sky-300">{zipStatus}</div>}
          </div>

          {/* Imported Message Badge Style */}
          <div className="space-y-1.5 rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3">
            <div className="font-semibold text-[var(--accent-fg)]">Imported Message Badge Style</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  writeImportBadgeMode('simple');
                  setImportBadgeMode('simple');
                }}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  importBadgeMode === 'simple'
                    ? 'bg-[var(--accent-soft)] text-white'
                    : 'bg-[var(--canvas-bg)] text-[var(--text-dim)] hover:text-white'
                }`}
              >
                Simple ("imported") — Default
              </button>
              <button
                type="button"
                onClick={() => {
                  writeImportBadgeMode('named');
                  setImportBadgeMode('named');
                }}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  importBadgeMode === 'named'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[var(--canvas-bg)] text-[var(--text-dim)] hover:text-white'
                }`}
              >
                Named Marks ("Mark 1", "Mark 2")
              </button>
            </div>
            <p className="text-[10.5px] text-[var(--text-muted)]">
              You can rename each batch&apos;s mark anytime inside Chat Profile → Imports.
            </p>
          </div>

          {/* Permanent Vault Edits (_extras/viewer_state/) */}
          <div className="space-y-2 rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[var(--accent-fg)]">
                Permanent Vault Edits
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  diskStatus.available
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {diskStatus.available ? 'Synced to PC disk' : 'Browser local only'}
              </span>
            </div>
            <p className="text-[10.5px] leading-relaxed text-[var(--text-dim)]">
              Saved inside <code>_extras/viewer_state/</code> using <strong>2 separate files</strong>:
              read-only <code>default_snapshot.json</code> (original vault baseline) and{' '}
              <code>manual_overrides.json</code> (only your pins, starred edits, marks &amp; theme choices).
              Works automatically per vault folder!
            </p>
            {diskStatus.dir && (
              <div className="truncate rounded-md bg-[var(--surface-1)] px-2 py-1 font-mono text-[9.5px] text-[var(--text-dim)]" title={diskStatus.dir}>
                Folder: {diskStatus.dir}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5 text-[10.5px] text-[var(--text-main)]">
              <div>Pinned chats: {stateStats.pinnedChats}</div>
              <div>Pinned msgs: {stateStats.pinnedMsgs}</div>
              <div>Starred edits: {stateStats.starredChanges}</div>
              <div>Custom marks: {stateStats.importMarks}</div>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([exportManualOverridesJson()], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `manual_overrides_${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setStateMsg('Exported manual_overrides.json');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-1)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--text-main)] hover:bg-[var(--surface-2)]"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => importStateRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-1)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--text-main)] hover:bg-[var(--surface-2)]"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
              <input
                ref={importStateRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    await importManualOverridesJson(await f.text());
                    setStateMsg('Imported manual edits and synced to vault!');
                  } catch (err) {
                    setStateMsg(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm('Reset all manual pins, star edits, marks, and overrides? Original default_snapshot.json stays untouched.')) return;
                  await resetManualOverrides();
                  setStateMsg('Manual edits reset to defaults.');
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-rose-950/60 px-2.5 py-1 text-[10.5px] font-medium text-rose-200 hover:bg-rose-900/70"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Edits
              </button>
            </div>
            {(stateMsg || diskStatus.lastSavedAt) && (
              <div className="text-[10px] text-[var(--text-muted)]">
                {stateMsg || `Last saved: ${new Date(diskStatus.lastSavedAt).toLocaleString()}`}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              onClick={onReloadLocal}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-3 py-2 font-medium text-white hover:bg-[var(--surface-2)]"
            >
              Sync Local Index
            </button>
            <button
              onClick={onPickFolder}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--surface-1)] px-3 py-2 font-medium text-[var(--text-main)] hover:bg-[var(--surface-2)]"
            >
              <FolderOpen className="h-4 w-4" />
              Import pwa_index
            </button>
            <button
              onClick={handleDownloadDebug}
              title="Download diagnostic JSON report to troubleshoot any issue"
              className="flex items-center gap-1.5 rounded-lg bg-[var(--surface-1)] px-3 py-2 font-medium text-amber-200 hover:bg-[var(--surface-2)]"
            >
              <Bug className="h-4 w-4" />
              Debug Report
            </button>
            <button
              onClick={handleClearCache}
              className="ml-auto flex items-center gap-1.5 rounded-lg bg-rose-900/50 px-3 py-2 font-medium text-rose-200 hover:bg-rose-800/60"
            >
              <Trash className="h-4 w-4" />
              Reset Cache
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
