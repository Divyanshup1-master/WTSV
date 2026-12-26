import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Archive,
  BarChart3,
  Bookmark,
  CalendarHeart,
  CheckCheck,
  EyeOff,
  FolderOpen,
  Keyboard,
  MessageCircle,
  Phone,
  Pin,
  Plus,
  Search,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import { getChatImportKind } from '../importPrefs';
import type { ChatFilterTab, ChatSummary, Manifest } from '../types';
import { useUiTheme } from '../uiTheme';

export interface ChatSidebarHandle {
  focusSearch: (clearLoneSlash?: boolean) => void;
  stepChat: (delta: -1 | 1) => void;
  setFolder: (nextTab: ChatFilterTab) => void;
  stepFolder: (delta: -1 | 1) => void;
}

const FOLDER_ORDER: ChatFilterTab[] = ['all', 'personal', 'groups', 'archived', 'hidden', 'imported'];

interface Props {
  chats: ChatSummary[];
  pinnedChatIds: number[];
  selectedChatId: number | null;
  onSelectChat: (chat: ChatSummary) => void;
  onOpenSearch: () => void;
  onOpenCalls: () => void;
  onOpenStats: () => void;
  onOpenOnThisDay: () => void;
  onOpenDeletedGlobal: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
  onPickFolder: () => void;
  manifest: Manifest | null;
}

function formatShortDate(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: '2-digit' });
}

function avatarColor(id: number): string {
  const colors = [
    'bg-[#3f8ae0]',
    'bg-[#e15b5b]',
    'bg-[#e678a7]',
    'bg-[#eb9b3c]',
    'bg-[#48b86c]',
    'bg-[#8a6be8]',
    'bg-[#3aaeb8]',
  ];
  return colors[Math.abs(id) % colors.length];
}

export const ChatSidebar = forwardRef<ChatSidebarHandle, Props>(function ChatSidebar(
  {
    chats,
    pinnedChatIds,
    selectedChatId,
    onSelectChat,
    onOpenSearch,
    onOpenCalls,
    onOpenStats,
    onOpenOnThisDay,
    onOpenDeletedGlobal,
    onOpenShortcuts,
    onOpenSettings,
    onPickFolder,
    manifest,
  },
  ref,
) {
  const { skin, toggleSkin } = useUiTheme();
  const isWa = skin === 'whatsapp';
  const [tab, setTab] = useState<ChatFilterTab>('personal');
  const [importSubFilter, setImportSubFilter] = useState<'all' | 'hybrid' | 'pure'>('all');
  const [filterText, setFilterText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const pinnedSet = useMemo(() => new Set(pinnedChatIds), [pinnedChatIds]);

  const counts = useMemo(() => {
    let personal = 0;
    let groups = 0;
    let archived = 0;
    let hidden = 0;
    let imported = 0;
    for (const c of chats) {
      if ((c.importedCount ?? 0) > 0) imported++;
      if (c.isHidden) {
        hidden++;
      } else if (c.isArchived) {
        archived++;
      } else if (c.isGroup) {
        groups++;
      } else {
        personal++;
      }
    }
    return { personal, groups, archived, hidden, imported, all: chats.length };
  }, [chats]);

  const filteredChats = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const matched = chats.filter((c) => {
      if (tab === 'personal' && (c.isHidden || c.isArchived || c.isGroup)) return false;
      if (tab === 'groups' && (!c.isGroup || c.isHidden || c.isArchived)) return false;
      if (tab === 'archived' && (!c.isArchived || c.isHidden)) return false;
      if (tab === 'hidden' && !c.isHidden) return false;
      if (tab === 'imported') {
        const ik = getChatImportKind(c.importedCount, c.phoneCount);
        if (ik === 'none') return false;
        if (importSubFilter === 'hybrid' && ik !== 'hybrid') return false;
        if (importSubFilter === 'pure' && ik !== 'imported') return false;
      }
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.jid.toLowerCase().includes(q);
    });
    if (pinnedSet.size === 0) return matched;
    const pinned: ChatSummary[] = [];
    const rest: ChatSummary[] = [];
    for (const c of matched) {
      if (pinnedSet.has(c.chatId)) pinned.push(c);
      else rest.push(c);
    }
    return [...pinned, ...rest];
  }, [chats, tab, importSubFilter, filterText, pinnedSet]);

  const virtualizer = useVirtualizer({
    count: filteredChats.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => 70,
    overscan: 12,
  });

  useImperativeHandle(
    ref,
    () => ({
      focusSearch: (clearLoneSlash = false) => {
        if (clearLoneSlash && searchInputRef.current?.value === '/') {
          setFilterText('');
        }
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      },
      stepChat: (delta: -1 | 1) => {
        if (filteredChats.length === 0) return;
        const curIdx = filteredChats.findIndex((c) => c.chatId === selectedChatId);
        let nextIdx = curIdx < 0 ? (delta > 0 ? 0 : filteredChats.length - 1) : curIdx + delta;
        if (nextIdx < 0) nextIdx = 0;
        if (nextIdx >= filteredChats.length) nextIdx = filteredChats.length - 1;
        const target = filteredChats[nextIdx];
        if (target) {
          onSelectChat(target);
          virtualizer.scrollToIndex(nextIdx, { align: 'auto' });
        }
      },
      setFolder: (nextTab: ChatFilterTab) => {
        setTab(nextTab);
        listRef.current?.scrollTo({ top: 0 });
      },
      stepFolder: (delta: -1 | 1) => {
        setTab((cur) => {
          const i = FOLDER_ORDER.indexOf(cur);
          const next = (i + delta + FOLDER_ORDER.length) % FOLDER_ORDER.length;
          return FOLDER_ORDER[next];
        });
        listRef.current?.scrollTo({ top: 0 });
      },
    }),
    [filteredChats, selectedChatId, onSelectChat, virtualizer],
  );

  const tabs: { id: ChatFilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'personal', label: 'Personal', count: counts.personal },
    { id: 'groups', label: 'Groups', count: counts.groups },
    { id: 'archived', label: 'Archived', count: counts.archived },
    { id: 'hidden', label: 'Hidden', count: counts.hidden },
    { id: 'imported', label: 'Imported', count: counts.imported },
  ];

  return (
    <aside className="relative flex h-full w-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--sidebar-bg)] md:w-[300px] lg:w-[344px]">
      {/* Dual-Theme Sidebar Header */}
      {isWa ? (
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5">
          <div className="min-w-0">
            <h1 className="text-[21px] font-bold tracking-tight text-[var(--text-main)] leading-tight">
              Chats
            </h1>
            {manifest && (
              <p className="truncate text-[10.5px] text-[var(--text-muted)]">
                {manifest.totalMessages.toLocaleString()} msgs · {manifest.totalChats.toLocaleString()} chats
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSkin}
              title="Switch to Telegram Dark UI"
              className="flex md:hidden h-8 items-center rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 text-[10.5px] font-bold text-[var(--accent-fg)]"
            >
              TG
            </button>
            <button
              onClick={onPickFolder}
              title="Open Vault / pwa_index folder"
              className="rounded-full p-2 text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)] transition-colors"
            >
              <FolderOpen className="h-[17px] w-[17px]" />
            </button>
            <button
              onClick={onOpenShortcuts}
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
              className="rounded-full p-2 text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)] transition-colors md:hidden"
            >
              <Keyboard className="h-[17px] w-[17px]" />
            </button>
            <button
              onClick={onOpenSettings}
              title="Settings, Theme & Emoji Pack (Ctrl+,)"
              className="rounded-full p-2 text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)] transition-colors"
            >
              <Settings className="h-[17px] w-[17px]" />
            </button>
            <button
              onClick={onOpenSearch}
              title="Global Search & Deleted Vault"
              className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-[var(--accent)] text-[var(--accent-btn-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Plus className="h-5 w-5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#3f8ae0] to-[#63c3ff] text-xs font-bold text-white ring-2 ring-[#3f8ae0]/40">
              WA
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold text-white">WhatsApp Vault</h1>
              <p className="truncate text-[11px] text-[#7f91a4]">
                {manifest
                  ? `${manifest.totalMessages.toLocaleString()} msgs · ${manifest.totalChats.toLocaleString()} chats`
                  : 'Ready to load'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleSkin}
              title="1-Click Switch to WhatsApp Dark UI"
              className="rounded-full border border-white/10 bg-[#2a3b4f] px-2.5 py-1 text-[10.5px] font-bold text-[#72b8ff] hover:border-[#3f8ae0] hover:text-white transition-colors"
            >
              WA
            </button>
            <button
              onClick={onOpenCalls}
              title="Call Logs"
              className="rounded-full p-2 text-[#8f9eab] hover:bg-[#202b36] hover:text-white transition-colors"
            >
              <Phone className="h-4 w-4" />
            </button>
            <button
              onClick={onPickFolder}
              title="Import pwa_index folder"
              className="rounded-full p-2 text-[#8f9eab] hover:bg-[#202b36] hover:text-white transition-colors"
            >
              <FolderOpen className="h-4 w-4" />
            </button>
            <button
              onClick={onOpenShortcuts}
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
              className="rounded-full p-2 text-[#8f9eab] hover:bg-[#202b36] hover:text-white transition-colors"
            >
              <Keyboard className="h-4 w-4" />
            </button>
            <button
              onClick={onOpenSettings}
              title="Vault Status & Drive Config (Ctrl+,)"
              className="rounded-full p-2 text-[#8f9eab] hover:bg-[#202b36] hover:text-white transition-colors"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="px-3.5 pb-2.5">
        <div className="flex items-center gap-2.5 rounded-full bg-[var(--surface-1)] px-3.5 py-2">
          <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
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
            placeholder={isWa ? 'Search chats (/)' : 'Search Chats (/)'}
            className="w-full bg-transparent text-[13px] text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
          />
          {filterText && (
            <button
              onClick={() => setFilterText('')}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Quick Explore Pill Dock (Telegram mode; WhatsApp mode uses left icon rail on desktop + mobile row) */}
      <div
        className={`mx-3.5 mb-2 items-center gap-1 overflow-x-auto pb-0.5 text-[10.5px] no-scrollbar ${
          isWa ? 'flex md:hidden' : 'flex'
        }`}
      >
        <button
          onClick={onOpenStats}
          title="Archive Stats Dashboard"
          className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2.5 py-1 font-medium text-[var(--accent-fg)] hover:brightness-110 transition-colors"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          <span>Stats</span>
        </button>
        <button
          onClick={onOpenOnThisDay}
          title="Memories on this date across all years"
          className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-[#1b2b2b] px-2.5 py-1 font-medium text-emerald-300 hover:bg-[#223836] hover:text-white transition-colors"
        >
          <CalendarHeart className="h-3.5 w-3.5" />
          <span>On This Day</span>
        </button>
        <button
          onClick={onOpenCalls}
          title="Call Logs (jump to chat timestamp)"
          className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2.5 py-1 font-medium text-[var(--text-dim)] hover:text-[var(--text-main)] transition-colors"
        >
          <Phone className="h-3.5 w-3.5" />
          <span>Calls</span>
        </button>
        <button
          onClick={onOpenDeletedGlobal}
          title="Deleted & Revoked Messages Vault"
          className="flex shrink-0 items-center gap-1 rounded-full border border-rose-500/20 bg-[#2a1f27] px-2.5 py-1 font-medium text-rose-300 hover:bg-[#382732] hover:text-white transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Deleted</span>
        </button>
      </div>

      {/* Folder Tabs */}
      <div
        className={`mx-3.5 mb-2 flex flex-wrap items-center gap-1.5 text-[11px] ${
          isWa ? '' : 'rounded-2xl bg-[#1c2633] p-1 text-[10.5px]'
        }`}
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1 whitespace-nowrap rounded-full font-semibold transition-colors ${
                isWa ? 'px-2.5 py-1' : 'px-2 py-1 font-medium'
              } ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : isWa
                    ? 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                    : 'text-[#8f9eab] hover:text-white'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`rounded-full px-1.5 text-[9.5px] font-semibold ${
                  active
                    ? isWa
                      ? 'bg-[var(--accent)]/20 text-[var(--accent-fg)]'
                      : 'bg-[#3f8ae0] text-white'
                    : isWa
                      ? 'opacity-70'
                      : 'bg-[#293545] text-[#9bb0c4]'
                }`}
              >
                {t.count.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sub-filter inside Imported tab (All / Hybrid / Pure ZIP) */}
      {tab === 'imported' && (
        <div className="mx-3.5 mb-2 flex items-center gap-1 text-[10px]">
          {([
            ['all', 'All Imported'],
            ['hybrid', 'Hybrid (Phone+ZIP)'],
            ['pure', 'Pure (ZIP only)'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setImportSubFilter(id)}
              className={`rounded-full px-2 py-0.5 font-medium transition-colors ${
                importSubFilter === id
                  ? 'bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/40'
                  : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Virtualized 120Hz Chat List */}
      <div ref={listRef} className="gpu-scroll min-h-0 flex-1 pb-20 md:pb-2">
        {/* Pinned Saved / Global Search Quick Row */}
        {!filterText && chats.length > 0 && (
          <button
            onClick={onOpenSearch}
            className={`flex items-center gap-3 text-left transition-colors ${
              isWa
                ? 'mx-2 mb-0.5 w-[calc(100%-16px)] rounded-xl px-2.5 py-2 hover:bg-[var(--surface-hover)]'
                : 'w-full px-3.5 py-2.5 hover:bg-[#1e2936]'
            }`}
          >
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                isWa
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'h-12 w-12 bg-[#4aa3e8] text-white'
              }`}
            >
              <Bookmark className={`h-5 w-5 ${isWa ? 'fill-current/20' : 'fill-white'}`} />
            </div>
            <div className={`min-w-0 flex-1 ${isWa ? '' : 'border-b border-[#0e1621]/60 pb-2'}`}>
              <div className="flex items-center justify-between">
                <span className="truncate text-[13.8px] font-semibold text-[var(--text-main)]">
                  Global Search & Deleted Vault
                </span>
                <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              </div>
              <p className="truncate text-xs text-[var(--accent-fg)] opacity-85">
                Search across {manifest?.totalMessages.toLocaleString() ?? 'all'} messages
              </p>
            </div>
          </button>
        )}

        {filteredChats.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--text-muted)]">
            {chats.length === 0
              ? 'Click the Folder icon above to load your pwa_index directory.'
              : 'No chats match this filter.'}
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
              const chat = filteredChats[vRow.index];
              const isSelected = chat.chatId === selectedChatId;
              const isPinned = pinnedSet.has(chat.chatId);
              const initial = (chat.name || '?').slice(0, 2).toUpperCase();
              return (
                <button
                  key={chat.chatId}
                  onClick={() => onSelectChat(chat)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: isWa ? 8 : 0,
                    width: isWa ? 'calc(100% - 16px)' : '100%',
                    height: `${isWa ? vRow.size - 4 : vRow.size}px`,
                    transform: `translate3d(0, ${isWa ? vRow.start + 2 : vRow.start}px, 0)`,
                  }}
                  className={`flex items-center gap-3 text-left transition-colors ${
                    isWa ? 'rounded-xl px-2.5' : 'px-3.5'
                  } ${
                    isSelected ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${avatarColor(
                      chat.chatId,
                    )}`}
                  >
                    {chat.isGroup ? <Users className="h-5 w-5" /> : initial}
                  </div>
                  <div
                    className={`min-w-0 flex-1 py-2 ${
                      isWa ? '' : 'border-b border-[#0e1621]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-[14px] font-semibold text-[var(--text-main)]">
                        <span className="truncate">{chat.name}</span>
                        {(() => {
                          const ik = getChatImportKind(chat.importedCount, chat.phoneCount);
                          if (ik === 'hybrid') {
                            return (
                              <span
                                title="Hybrid chat: combines phone backup + imported .zip"
                                className="shrink-0 rounded-full bg-teal-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-teal-300"
                              >
                                Hybrid
                              </span>
                            );
                          }
                          if (ik === 'imported') {
                            return (
                              <span
                                title="Pure imported chat (.zip / .txt)"
                                className="shrink-0 rounded-full bg-indigo-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-indigo-300"
                              >
                                ZIP
                              </span>
                            );
                          }
                          return null;
                        })()}
                        {chat.isHidden && (
                          <span title="Hidden chat in WhatsApp" className="text-rose-400 shrink-0">
                            <EyeOff className="h-3 w-3" />
                          </span>
                        )}
                        {chat.isArchived && (
                          <span title="Archived" className="text-amber-400 shrink-0">
                            <Archive className="h-3 w-3" />
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        {!chat.lastMsgPreview.startsWith('🚫') && (
                          <CheckCheck className="h-3.5 w-3.5 text-[var(--tick-color)]" />
                        )}
                        {isPinned && <Pin className="h-3 w-3 text-[var(--text-muted)]" />}
                        <span>{formatShortDate(chat.lastTs)}</span>
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-xs ${
                          isSelected ? 'text-[var(--row-selected-sub)]' : 'text-[var(--text-dim)]'
                        }`}
                      >
                        {chat.lastMsgPreview}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {chat.deletedCount > 0 && (
                          <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-300">
                            {chat.deletedCount} del
                          </span>
                        )}
                        <span className="rounded-full bg-[var(--badge-count-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--badge-count-fg)]">
                          {chat.msgCount >= 1000
                            ? `${(chat.msgCount / 1000).toFixed(1)}k`
                            : chat.msgCount}
                        </span>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Frosted Floating Bottom Pill Bar (Mobile) */}
      <nav className="pointer-events-auto absolute bottom-3 left-4 right-4 flex items-center justify-around rounded-full border border-white/10 bg-[var(--rail-bg)]/92 py-1.5 backdrop-blur-md shadow-2xl md:hidden">
        <button
          onClick={() => setTab('personal')}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[var(--accent)]"
        >
          <MessageCircle className="h-5 w-5" />
          <span className="text-[10px] font-medium">Chats</span>
        </button>
        <button
          onClick={onOpenDeletedGlobal}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[var(--text-dim)] hover:text-rose-300"
        >
          <Trash2 className="h-5 w-5" />
          <span className="text-[10px] font-medium">Deleted</span>
        </button>
        <button
          onClick={onOpenCalls}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[var(--text-dim)] hover:text-[var(--text-main)]"
        >
          <Phone className="h-5 w-5" />
          <span className="text-[10px] font-medium">Calls</span>
        </button>
        <button
          onClick={onOpenSearch}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[var(--text-dim)] hover:text-[var(--text-main)]"
        >
          <Search className="h-5 w-5" />
          <span className="text-[10px] font-medium">Search</span>
        </button>
        <button
          onClick={onOpenSettings}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[var(--text-dim)] hover:text-[var(--text-main)]"
        >
          <Settings className="h-5 w-5" />
          <span className="text-[10px] font-medium">Settings</span>
        </button>
      </nav>
    </aside>
  );
});
