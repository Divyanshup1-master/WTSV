import {
  BarChart3,
  CalendarHeart,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  MessageSquare,
  Phone,
  Settings,
  Trash2,
} from 'lucide-react';
import type { WallpaperTheme } from '../db';

interface Props {
  totalChats: number;
  totalDeleted: number;
  wallpaper: WallpaperTheme;
  onFocusChats: () => void;
  onOpenCalls: () => void;
  onOpenOnThisDay: () => void;
  onOpenDeletedGlobal: () => void;
  onOpenStats: () => void;
  onCycleWallpaper: () => void;
  onPickFolder: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
  onSwitchToTelegram: () => void;
}

export function WhatsAppRail({
  totalChats,
  totalDeleted,
  wallpaper,
  onFocusChats,
  onOpenCalls,
  onOpenOnThisDay,
  onOpenDeletedGlobal,
  onOpenStats,
  onCycleWallpaper,
  onPickFolder,
  onOpenShortcuts,
  onOpenSettings,
  onSwitchToTelegram,
}: Props) {
  const wallLabel =
    wallpaper === 'amoled'
      ? 'AMOLED'
      : wallpaper === 'midnight'
        ? 'Solid Dark'
        : 'WA Doodle';

  return (
    <aside
      aria-label="WhatsApp Navigation Rail"
      className="hidden md:flex h-full w-[58px] shrink-0 flex-col items-center justify-between border-r border-[var(--rail-border)] bg-[var(--rail-bg)] py-2.5 select-none"
    >
      <div className="flex w-full flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onFocusChats}
          title="Chats"
          aria-label="Chats"
          className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--rail-active-bg)] text-[var(--rail-active-fg)] transition-colors"
        >
          <MessageSquare className="h-[19px] w-[19px]" />
          {totalChats > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[8.5px] font-extrabold text-[var(--accent-btn-fg)]">
              {totalChats > 99 ? '99+' : totalChats}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenCalls}
          title="Call Logs (jump to chat timestamp)"
          aria-label="Call Logs"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <Phone className="h-[19px] w-[19px]" />
        </button>

        <button
          type="button"
          onClick={onOpenOnThisDay}
          title="On This Day (Memories)"
          aria-label="On This Day"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <CalendarHeart className="h-[19px] w-[19px]" />
        </button>

        <button
          type="button"
          onClick={onOpenDeletedGlobal}
          title="Deleted & Revoked Vault"
          aria-label="Deleted Vault"
          className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-rose-300"
        >
          <Trash2 className="h-[19px] w-[19px]" />
          {totalDeleted > 0 && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full border-[1.5px] border-[var(--rail-bg)] bg-[var(--accent)]" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenStats}
          title="Archive Stats Dashboard"
          aria-label="Stats"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <BarChart3 className="h-[19px] w-[19px]" />
        </button>
      </div>

      <div className="flex w-full flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onCycleWallpaper}
          title={`Cycle Wallpaper (${wallLabel})`}
          aria-label="Cycle Wallpaper"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <ImageIcon className="h-[19px] w-[19px]" />
        </button>

        <button
          type="button"
          onClick={onPickFolder}
          title="Select Vault / pwa_index Folder"
          aria-label="Select Folder"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <FolderOpen className="h-[19px] w-[19px]" />
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <Keyboard className="h-[19px] w-[19px]" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings, Theme & Emoji Pack (Ctrl+,)"
          aria-label="Settings"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--rail-fg)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)]"
        >
          <Settings className="h-[19px] w-[19px]" />
        </button>

        <div className="my-1 h-px w-7 bg-[var(--rail-border)]" />

        <button
          type="button"
          onClick={onSwitchToTelegram}
          title="1-Click Switch to Telegram Dark UI"
          aria-label="Switch to Telegram Dark"
          className="flex h-8 w-10 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[10px] font-extrabold tracking-wide text-[var(--accent-fg)] transition-colors hover:border-[var(--accent)]"
        >
          TG
        </button>
      </div>
    </aside>
  );
}
