import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CallsModal } from './components/CallsModal';
import { ChatSidebar, type ChatSidebarHandle } from './components/ChatSidebar';
import { MessageView, type MessageViewHandle } from './components/MessageView';
import { OnThisDayModal } from './components/OnThisDayModal';
import { SearchModal } from './components/SearchModal';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { StatsModal } from './components/StatsModal';
import { WhatsAppRail } from './components/WhatsAppRail';
import {
  db,
  detectLocalDevSource,
  getPinnedChatIds,
  getWallpaperTheme,
  hydrateThumbsFromIndexedDB,
  loadThumbIndex,
  requestPersistentStorage,
  setPinnedChatIds,
  setWallpaperTheme,
  syncAllThumbPacks,
  syncCatalogToIndexedDB,
  type DataSource,
  type WallpaperTheme,
} from './db';
import { isEditableTarget } from './shortcuts';
import type { ChatFilterTab, ChatSummary, Manifest } from './types';
import { pauseAllMedia } from './mediaPlayback';
import { useUiTheme } from './uiTheme';
import {
  initViewerState,
  savePinnedChatsPermanent,
  saveWallpaperPermanent,
} from './viewerState';

export default function App() {
  const { skin, toggleSkin } = useUiTheme();
  const [source, setSource] = useState<DataSource | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [pinnedChatIds, setPinnedIdsState] = useState<number[]>([]);
  const [selectedChat, setSelectedChat] = useState<ChatSummary | null>(null);
  const [jumpTarget, setJumpTarget] = useState<{ ts: number; msgId: number } | null>(null);
  const [statusMsg, setStatusMsg] = useState('Initializing WhatsApp Vault...');
  const [searchOpen, setSearchOpen] = useState(false);
  const [callsOpen, setCallsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [onThisDayOpen, setOnThisDayOpen] = useState(false);
  const [searchScopedChatId, setSearchScopedChatId] = useState<number | null>(null);
  const [searchInitialDeleted, setSearchInitialDeleted] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutToast, setShortcutToast] = useState<string | null>(null);
  const [persistentGranted, setPersistentGranted] = useState<boolean | null>(null);
  const [wallpaper, setWallpaper] = useState<WallpaperTheme>('pattern');
  const folderInputRef = useRef<HTMLInputElement>(null);
  const appRootRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<ChatSidebarHandle>(null);
  const messageViewRef = useRef<MessageViewHandle>(null);
  const shortcutToastTimerRef = useRef<number | null>(null);

  const focusAppRoot = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    appRootRef.current?.focus({ preventScroll: true });
  }, []);

  const flashShortcut = useCallback((label: string) => {
    setShortcutToast(label);
    if (shortcutToastTimerRef.current) window.clearTimeout(shortcutToastTimerRef.current);
    shortcutToastTimerRef.current = window.setTimeout(() => setShortcutToast(null), 1350);
  }, []);

  useEffect(() => {
    return () => {
      if (shortcutToastTimerRef.current) window.clearTimeout(shortcutToastTimerRef.current);
    };
  }, []);

  const chatsById = useMemo(() => {
    const map = new Map<number, ChatSummary>();
    for (const c of chats) map.set(c.chatId, c);
    return map;
  }, [chats]);

  const loadFromSource = useCallback(async (src: DataSource) => {
    setSource(src);
    const res = await syncCatalogToIndexedDB(src, setStatusMsg);
    setManifest(res.manifest);
    setChats(res.chats);
    setStatusMsg('');
    initViewerState(res.manifest, src)
      .then((vs) => {
        if (vs.pinnedChats) setPinnedIdsState(vs.pinnedChats);
        if (vs.uiPrefs?.wallpaper) setWallpaper(vs.uiPrefs.wallpaper);
      })
      .catch(() => {});
    loadThumbIndex(res.manifest, src).catch(() => {});
    if (res.manifest.thumbPacks && res.manifest.thumbPacks.length > 0) {
      syncAllThumbPacks(res.manifest, src, { maxPacks: 8 }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    requestPersistentStorage().then(setPersistentGranted);
    getPinnedChatIds().then(setPinnedIdsState);
    getWallpaperTheme().then(setWallpaper);
    hydrateThumbsFromIndexedDB().catch(() => {});

    (async () => {
      const localSrc = await detectLocalDevSource();
      if (localSrc) {
        try {
          await loadFromSource(localSrc);
          return;
        } catch (err) {
          console.error(err);
        }
      }
      const cachedManifest = (await db.meta.get('manifest'))?.value as Manifest | undefined;
      const cachedChats = await db.chats.orderBy('sortTs').reverse().toArray();
      if (cachedManifest && cachedChats.length > 0) {
        setManifest(cachedManifest);
        setChats(cachedChats);
        setStatusMsg('');
      } else {
        setStatusMsg('Ready — click the Folder button to load your pwa_index directory.');
      }
    })();
  }, [loadFromSource]);

  useEffect(() => {
    const syncState = () => {
      getPinnedChatIds().then(setPinnedIdsState);
      getWallpaperTheme().then(setWallpaper);
    };
    window.addEventListener('wa-viewer-state-changed', syncState);
    return () => window.removeEventListener('wa-viewer-state-changed', syncState);
  }, []);

  const handleTogglePin = useCallback(
    async (chatId: number) => {
      const next = pinnedChatIds.includes(chatId)
        ? pinnedChatIds.filter((id) => id !== chatId)
        : [chatId, ...pinnedChatIds];
      setPinnedIdsState(next);
      await setPinnedChatIds(next);
      savePinnedChatsPermanent(next);
    },
    [pinnedChatIds],
  );

  const handleCycleWallpaper = useCallback(async () => {
    const order: WallpaperTheme[] = ['pattern', 'midnight', 'amoled'];
    const next = order[(order.indexOf(wallpaper) + 1) % order.length];
    setWallpaper(next);
    await setWallpaperTheme(next);
    saveWallpaperPermanent(next);
  }, [wallpaper]);

  const handleFolderPicked = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = new Map<string, File>();
    for (const f of Array.from(fileList)) {
      const rel = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
      const idx = rel.indexOf('/');
      const stripped = idx >= 0 ? rel.slice(idx + 1) : rel;
      files.set(stripped, f);
    }
    const indexPrefix = files.has('manifest.json')
      ? ''
      : files.has('pwa_index/manifest.json')
        ? 'pwa_index/'
        : null;
    if (indexPrefix === null) {
      setStatusMsg(
        'Could not find manifest.json in the selected folder. Pick either your Vault folder (containing pwa_index/ and Media/) or the pwa_index/ folder directly.',
      );
      return;
    }
    try {
      await loadFromSource({ kind: 'directory', files, indexPrefix });
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickFolder = () => {
    folderInputRef.current?.click();
  };

  const handleReloadLocal = async () => {
    const localSrc = await detectLocalDevSource();
    if (localSrc) {
      await loadFromSource(localSrc);
      setSettingsOpen(false);
    }
  };

  const openGlobalSearch = () => {
    setSearchScopedChatId(null);
    setSearchInitialDeleted(false);
    setSearchInitialQuery('');
    setSearchOpen(true);
  };

  const openGlobalDeleted = useCallback(() => {
    setSearchScopedChatId(null);
    setSearchInitialDeleted(true);
    setSearchInitialQuery('');
    setSearchOpen(true);
  }, []);

  // Master Keyboard Shortcut Engine (WA Web + Telegram Desktop + Vault Power Keys)
  useEffect(() => {
    const FOLDERS: ChatFilterTab[] = ['all', 'personal', 'groups', 'archived', 'hidden', 'imported'];
    const FOLDER_LABELS = ['All', 'Personal', 'Groups', 'Archived', 'Hidden', 'Imported'];

    const onKeyDown = (e: KeyboardEvent) => {
      // Media Lightbox owns all keyboard events while open
      if (messageViewRef.current?.isLightboxOpen()) return;

      const key = e.key;
      const lower = key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const alt = e.altKey;
      const shift = e.shiftKey;
      const editable = isEditableTarget(e.target);
      const anyModalOpen =
        shortcutsOpen || searchOpen || settingsOpen || callsOpen || statsOpen || onThisDayOpen;

      // 1. Layered Escape peel-back
      if (key === 'Escape') {
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (searchOpen) {
          e.preventDefault();
          setSearchOpen(false);
          return;
        }
        if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
          return;
        }
        if (callsOpen) {
          e.preventDefault();
          setCallsOpen(false);
          return;
        }
        if (statsOpen) {
          e.preventDefault();
          setStatsOpen(false);
          return;
        }
        if (onThisDayOpen) {
          e.preventDefault();
          setOnThisDayOpen(false);
          return;
        }
        if (messageViewRef.current?.handleEscape()) {
          e.preventDefault();
          return;
        }
        if (editable && e.target instanceof HTMLElement) {
          e.preventDefault();
          focusAppRoot();
          return;
        }
        if (selectedChat) {
          e.preventDefault();
          setSelectedChat(null);
        }
        return;
      }

      // 2. Modifier shortcuts (work even when typing in an input)
      if (ctrl && key === '/') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (ctrl && key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
        return;
      }
      if ((ctrl && lower === 'k') || (alt && !ctrl && lower === 'k')) {
        e.preventDefault();
        setSearchScopedChatId(null);
        setSearchInitialDeleted(false);
        setSearchInitialQuery('');
        setSearchOpen(true);
        return;
      }
      if ((ctrl && !alt && !shift && lower === 'f') || (ctrl && alt && shift && lower === 'f')) {
        e.preventDefault();
        if (selectedChat && messageViewRef.current) {
          messageViewRef.current.focusInChatSearch();
        } else {
          setSearchScopedChatId(null);
          setSearchInitialDeleted(false);
          setSearchInitialQuery('');
          setSearchOpen(true);
        }
        return;
      }
      if (ctrl && alt && !shift && lower === 'p') {
        if (selectedChat) {
          e.preventDefault();
          messageViewRef.current?.openInfo('media');
        }
        return;
      }
      if (ctrl && alt && shift && lower === 'p') {
        if (selectedChat) {
          e.preventDefault();
          const wasPinned = pinnedChatIds.includes(selectedChat.chatId);
          handleTogglePin(selectedChat.chatId);
          flashShortcut(wasPinned ? 'Chat unpinned' : 'Chat pinned');
        }
        return;
      }
      if (alt && !ctrl && !shift && key === 'ArrowDown') {
        e.preventDefault();
        sidebarRef.current?.stepChat(1);
        return;
      }
      if (alt && !ctrl && !shift && key === 'ArrowUp') {
        e.preventDefault();
        sidebarRef.current?.stepChat(-1);
        return;
      }
      if ((ctrl || alt) && shift && key === 'ArrowDown') {
        e.preventDefault();
        sidebarRef.current?.stepFolder(1);
        return;
      }
      if ((ctrl || alt) && shift && key === 'ArrowUp') {
        e.preventDefault();
        sidebarRef.current?.stepFolder(-1);
        return;
      }
      if ((alt || ctrl) && !shift && /^[1-6]$/.test(key)) {
        e.preventDefault();
        const idx = Number(key) - 1;
        sidebarRef.current?.setFolder(FOLDERS[idx]);
        flashShortcut(`Folder: ${FOLDER_LABELS[idx]}`);
        return;
      }
      if ((alt || ctrl) && !shift && key === '9') {
        e.preventDefault();
        sidebarRef.current?.setFolder('archived');
        flashShortcut('Folder: Archived');
        return;
      }
      if (alt && !ctrl && !shift && lower === 's' && selectedChat) {
        e.preventDefault();
        messageViewRef.current?.toggleDock('starred');
        return;
      }
      if (alt && !ctrl && !shift && lower === 'p' && selectedChat) {
        e.preventDefault();
        messageViewRef.current?.toggleDock('pinned');
        return;
      }

      // 3. Single-key instant shortcuts (never fire while typing or inside modals)
      if (editable || anyModalOpen || ctrl || alt) return;

      if (key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (key === '/') {
        e.preventDefault();
        e.stopPropagation();
        window.setTimeout(() => sidebarRef.current?.focusSearch(true), 35);
        return;
      }
      if (key === ']') {
        e.preventDefault();
        sidebarRef.current?.stepChat(1);
        return;
      }
      if (key === '[') {
        e.preventDefault();
        sidebarRef.current?.stepChat(-1);
        return;
      }
      if (/^[1-6]$/.test(key)) {
        e.preventDefault();
        const idx = Number(key) - 1;
        sidebarRef.current?.setFolder(FOLDERS[idx]);
        flashShortcut(`Folder: ${FOLDER_LABELS[idx]}`);
        return;
      }
      if (shift && lower === 'd') {
        e.preventDefault();
        openGlobalDeleted();
        return;
      }
      if (shift && lower === 'p' && selectedChat) {
        e.preventDefault();
        const wasPinned = pinnedChatIds.includes(selectedChat.chatId);
        handleTogglePin(selectedChat.chatId);
        flashShortcut(wasPinned ? 'Chat unpinned' : 'Chat pinned');
        return;
      }
      if (!shift && lower === 't') {
        e.preventDefault();
        toggleSkin();
        flashShortcut(skin === 'whatsapp' ? 'Theme: Telegram Dark' : 'Theme: WhatsApp Dark');
        return;
      }
      if (!shift && lower === 'w') {
        e.preventDefault();
        handleCycleWallpaper();
        flashShortcut('Wallpaper switched');
        return;
      }
      if (!shift && lower === 'c') {
        e.preventDefault();
        setCallsOpen(true);
        return;
      }
      if (!shift && lower === 'o') {
        e.preventDefault();
        setOnThisDayOpen(true);
        return;
      }
      if (!shift && lower === 'v') {
        e.preventDefault();
        setStatsOpen(true);
        return;
      }

      if (!selectedChat) return;

      if (!shift && lower === 's') {
        e.preventDefault();
        messageViewRef.current?.toggleDock('starred');
      } else if (!shift && lower === 'p') {
        e.preventDefault();
        messageViewRef.current?.toggleDock('pinned');
      } else if (!shift && lower === 'i') {
        e.preventDefault();
        messageViewRef.current?.openInfo('media');
      } else if (!shift && lower === 'm') {
        e.preventDefault();
        messageViewRef.current?.openInfo('media');
      } else if (!shift && lower === 'd') {
        e.preventDefault();
        messageViewRef.current?.openInfo('deleted');
      } else if (!shift && lower === 'g') {
        e.preventDefault();
        messageViewRef.current?.toggleDatePop();
      } else if (!shift && lower === 'x') {
        e.preventDefault();
        messageViewRef.current?.openExport();
      } else if (key === 'Home') {
        e.preventDefault();
        messageViewRef.current?.jumpFirst();
      } else if (key === 'End') {
        e.preventDefault();
        messageViewRef.current?.jumpLatest();
      } else if (key === 'PageUp') {
        e.preventDefault();
        messageViewRef.current?.scrollPage(-1);
      } else if (key === 'PageDown') {
        e.preventDefault();
        messageViewRef.current?.scrollPage(1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsOpen,
    searchOpen,
    settingsOpen,
    callsOpen,
    statsOpen,
    onThisDayOpen,
    selectedChat,
    pinnedChatIds,
    handleTogglePin,
    openGlobalDeleted,
    toggleSkin,
    skin,
    handleCycleWallpaper,
    flashShortcut,
    focusAppRoot,
  ]);

  return (
    <div
      ref={appRootRef}
      tabIndex={-1}
      data-app-root="true"
      className="flex h-full w-full overflow-hidden bg-[var(--canvas-bg)] text-[var(--text-main)] outline-none"
    >
      <input
        ref={folderInputRef}
        type="file"
        className="hidden"
        // @ts-expect-error webkitdirectory is supported in Chromium/Safari for folder imports
        webkitdirectory=""
        multiple
        onChange={(e) => handleFolderPicked(e.target.files)}
      />

      {skin === 'whatsapp' && (
        <WhatsAppRail
          totalChats={manifest?.totalChats ?? chats.length}
          totalDeleted={manifest?.totalDeleted ?? 0}
          wallpaper={wallpaper}
          onFocusChats={() => setSelectedChat(null)}
          onOpenCalls={() => setCallsOpen(true)}
          onOpenOnThisDay={() => setOnThisDayOpen(true)}
          onOpenDeletedGlobal={openGlobalDeleted}
          onOpenStats={() => setStatsOpen(true)}
          onCycleWallpaper={handleCycleWallpaper}
          onPickFolder={handlePickFolder}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onSwitchToTelegram={toggleSkin}
        />
      )}

      <div className={`${selectedChat ? 'hidden md:flex' : 'flex'} h-full w-full md:w-auto`}>
        <ChatSidebar
          ref={sidebarRef}
          chats={chats}
          pinnedChatIds={pinnedChatIds}
          selectedChatId={selectedChat?.chatId ?? null}
          onSelectChat={(c) => {
            pauseAllMedia();
            setJumpTarget(null);
            setSelectedChat(c);
          }}
          onOpenSearch={openGlobalSearch}
          onOpenCalls={() => setCallsOpen(true)}
          onOpenStats={() => setStatsOpen(true)}
          onOpenOnThisDay={() => setOnThisDayOpen(true)}
          onOpenDeletedGlobal={openGlobalDeleted}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onPickFolder={handlePickFolder}
          manifest={manifest}
        />
      </div>

      <main className={`${selectedChat ? 'flex' : 'hidden md:flex'} h-full flex-1 min-w-0`}>
        {selectedChat ? (
          <MessageView
            ref={messageViewRef}
            chat={selectedChat}
            manifest={manifest}
            source={source}
            isPinned={pinnedChatIds.includes(selectedChat.chatId)}
            onTogglePin={() => handleTogglePin(selectedChat.chatId)}
            wallpaper={wallpaper}
            onCycleWallpaper={handleCycleWallpaper}
            jumpTargetTs={jumpTarget?.ts ?? null}
            jumpTargetMsgId={jumpTarget?.msgId ?? null}
            onBackMobile={() => setSelectedChat(null)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            onSearchThisChat={(initialQuery?: string) => {
              setSearchScopedChatId(selectedChat.chatId);
              setSearchInitialDeleted(false);
              setSearchInitialQuery(initialQuery || '');
              setSearchOpen(true);
            }}
          />
        ) : (
          <div
            className={`flex flex-1 flex-col items-center justify-center p-6 text-center ${
              skin === 'whatsapp' ? 'wa-wallpaper-doodle' : 'tg-wallpaper-pattern'
            }`}
          >
            <div className="max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-6 shadow-xl">
              <h2 className="text-base font-semibold text-[var(--text-main)]">
                WhatsApp Archive Vault
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-dim)]">
                {statusMsg ||
                  (manifest
                    ? `Loaded ${manifest.totalMessages.toLocaleString()} messages across ${manifest.totalChats.toLocaleString()} chats (including ${manifest.totalDeleted.toLocaleString()} deleted/revoked messages). Select any chat on the left to browse at 120Hz.`
                    : 'Select a chat on the left to start.')}
              </p>
              {!manifest && (
                <button
                  onClick={handlePickFolder}
                  className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-btn-fg)] hover:bg-[var(--accent-hover)]"
                >
                  Select Vault / pwa_index Folder
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        manifest={manifest}
        source={source}
        chatsById={chatsById}
        scopedChatId={searchScopedChatId}
        initialOnlyDeleted={searchInitialDeleted}
        initialQuery={searchInitialQuery}
        onSelectResult={(chatId, ts, msgId) => {
          const target = chatsById.get(chatId);
          if (target) {
            setJumpTarget({ ts, msgId });
            setSelectedChat(target);
          }
        }}
      />

      <CallsModal
        open={callsOpen}
        onClose={() => setCallsOpen(false)}
        manifest={manifest}
        source={source}
        onOpenChat={(chatId, ts) => {
          const target = chatsById.get(chatId);
          if (target) {
            setJumpTarget(ts ? { ts, msgId: -1 } : null);
            setSelectedChat(target);
          }
        }}
      />

      <StatsModal
        open={statsOpen}
        onClose={() => setStatsOpen(false)}
        manifest={manifest}
        source={source}
        onOpenChat={(chatId) => {
          const target = chatsById.get(chatId);
          if (target) {
            setJumpTarget(null);
            setSelectedChat(target);
          }
        }}
      />

      <OnThisDayModal
        open={onThisDayOpen}
        onClose={() => setOnThisDayOpen(false)}
        manifest={manifest}
        source={source}
        chatsById={chatsById}
        onSelectResult={(chatId, ts, msgId) => {
          const target = chatsById.get(chatId);
          if (target) {
            setJumpTarget({ ts, msgId });
            setSelectedChat(target);
          }
        }}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        manifest={manifest}
        persistentGranted={persistentGranted}
        onPickFolder={handlePickFolder}
        onReloadLocal={handleReloadLocal}
        onCacheAllThumbs={async (onProgress) => {
          if (!manifest || !source) return;
          await syncAllThumbPacks(manifest, source, { maxPacks: Infinity, onProgress });
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {shortcutToast && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-[65] -translate-x-1/2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-1)]/95 px-3.5 py-1.5 text-xs font-semibold text-[var(--text-main)] shadow-2xl backdrop-blur-md">
          {shortcutToast}
        </div>
      )}
    </div>
  );
}
