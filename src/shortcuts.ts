export type ShortcutCategory = 'search' | 'navigation' | 'chat' | 'lightbox' | 'app';

export type ShortcutOrigin = 'WA' | 'TG' | 'WA+TG' | 'Vault';

export interface ShortcutDef {
  id: string;
  category: ShortcutCategory;
  label: string;
  description: string;
  /** List of alternative key combos; each combo is an ordered array of keycap tokens. */
  keys: string[][];
  origin: ShortcutOrigin;
}

export interface ShortcutCategoryMeta {
  id: ShortcutCategory;
  title: string;
  subtitle: string;
}

export const SHORTCUT_CATEGORIES: ShortcutCategoryMeta[] = [
  {
    id: 'search',
    title: 'Search & Discovery',
    subtitle: 'Jump straight to messages, chats, or deleted history',
  },
  {
    id: 'navigation',
    title: 'Navigation & Folders',
    subtitle: 'Glide through chats, folders, and layered back/close',
  },
  {
    id: 'chat',
    title: 'Active Chat & Side Panels',
    subtitle: 'Live Starred/Pinned dock, media drawer, dates, and export',
  },
  {
    id: 'lightbox',
    title: 'Media Lightbox & Video Player',
    subtitle: 'Instant Spacebar play/pause, scrubbing, zoom & speed',
  },
  {
    id: 'app',
    title: 'App, Theme & Quick Views',
    subtitle: 'Switch WA ↔ TG themes, wallpapers, calls, stats & guide',
  },
];

export const SHORTCUT_DEFS: ShortcutDef[] = [
  // ── 1. Search & Discovery ────────────────────────────────────────────
  {
    id: 'search-in-chat',
    category: 'search',
    label: 'Search in current chat',
    description: 'Focuses in-chat search box or opens scoped search modal.',
    keys: [
      ['Ctrl', 'F'],
      ['Ctrl', 'Alt', 'Shift', 'F'],
    ],
    origin: 'WA+TG',
  },
  {
    id: 'search-global',
    category: 'search',
    label: 'Global search (all messages)',
    description: 'Search across the entire archive vault instantly.',
    keys: [
      ['Ctrl', 'K'],
      ['Alt', 'K'],
    ],
    origin: 'WA+TG',
  },
  {
    id: 'search-chat-list',
    category: 'search',
    label: 'Filter chat list',
    description: 'Focus and select the sidebar "Search chats" input.',
    keys: [['/']],
    origin: 'Vault',
  },
  {
    id: 'search-deleted-global',
    category: 'search',
    label: 'Global Deleted & Revoked Vault',
    description: 'Browse every preserved deleted message across all chats.',
    keys: [['Shift', 'D']],
    origin: 'Vault',
  },

  // ── 2. Navigation & Folders ──────────────────────────────────────────
  {
    id: 'nav-chat-step',
    category: 'navigation',
    label: 'Next / Previous chat',
    description: 'Step down or up through the filtered chat list.',
    keys: [
      ['Alt', '↓'],
      ['Alt', '↑'],
      [']'],
      ['['],
    ],
    origin: 'TG',
  },
  {
    id: 'nav-folder-jump',
    category: 'navigation',
    label: 'Jump to folder (All … Imported)',
    description: '1 All · 2 Personal · 3 Groups · 4 Archived · 5 Hidden · 6 Imported.',
    keys: [
      ['Alt', '1–6'],
      ['1–6'],
      ['Ctrl', '1–6'],
    ],
    origin: 'TG',
  },
  {
    id: 'nav-archived',
    category: 'navigation',
    label: 'Open Archived Chats',
    description: 'Jump directly to the Archived chats folder.',
    keys: [
      ['Alt', '9'],
      ['Ctrl', '9'],
    ],
    origin: 'TG',
  },
  {
    id: 'nav-folder-step',
    category: 'navigation',
    label: 'Next / Previous folder',
    description: 'Cycle forward or backward across sidebar folder tabs.',
    keys: [
      ['Ctrl', 'Shift', '↓'],
      ['Ctrl', 'Shift', '↑'],
      ['Alt', 'Shift', '↓'],
      ['Alt', 'Shift', '↑'],
    ],
    origin: 'TG',
  },
  {
    id: 'nav-escape',
    category: 'navigation',
    label: 'Layered Back / Close',
    description: 'Lightbox → Modal → Drawer → Popover → Side Panel → Blur → Close Chat.',
    keys: [['Esc']],
    origin: 'WA+TG',
  },

  // ── 3. Active Chat & Side Panels ─────────────────────────────────────
  {
    id: 'chat-starred-dock',
    category: 'chat',
    label: 'Toggle Starred side panel',
    description: 'Opens/closes the live docked Starred panel beside the chat.',
    keys: [['S'], ['Alt', 'S']],
    origin: 'Vault',
  },
  {
    id: 'chat-pinned-dock',
    category: 'chat',
    label: 'Toggle Pinned side panel',
    description: 'Opens/closes the live docked Pinned panel (oldest → newest).',
    keys: [['P'], ['Alt', 'P']],
    origin: 'Vault',
  },
  {
    id: 'chat-info',
    category: 'chat',
    label: 'Chat Info & Shared Tabs',
    description: 'Open or close the Contact / Group info & media drawer.',
    keys: [['I'], ['Ctrl', 'Alt', 'P']],
    origin: 'WA',
  },
  {
    id: 'chat-media',
    category: 'chat',
    label: 'Open Photos + Videos tab',
    description: 'Jump straight into the chat media gallery drawer.',
    keys: [['M']],
    origin: 'Vault',
  },
  {
    id: 'chat-deleted',
    category: 'chat',
    label: 'Open chat Deleted messages',
    description: 'Browse revoked & deleted messages inside the active chat.',
    keys: [['D']],
    origin: 'Vault',
  },
  {
    id: 'chat-date-jump',
    category: 'chat',
    label: 'Jump to Date popover',
    description: 'Open the calendar picker to jump to any day in history.',
    keys: [['G']],
    origin: 'Vault',
  },
  {
    id: 'chat-export',
    category: 'chat',
    label: 'Export chat (.txt / .zip)',
    description: 'Open the official WhatsApp-format chat exporter.',
    keys: [['X']],
    origin: 'Vault',
  },
  {
    id: 'chat-pin-toggle',
    category: 'chat',
    label: 'Pin / Unpin active chat',
    description: 'Pin or unpin the active chat at the top of the sidebar.',
    keys: [
      ['Shift', 'P'],
      ['Ctrl', 'Alt', 'Shift', 'P'],
    ],
    origin: 'WA',
  },
  {
    id: 'chat-first-latest',
    category: 'chat',
    label: 'First / Latest message',
    description: 'Jump straight to the very first or newest message in chat.',
    keys: [['Home'], ['End']],
    origin: 'Vault',
  },
  {
    id: 'chat-page-scroll',
    category: 'chat',
    label: 'Scroll chat page Up / Down',
    description: 'Smoothly scroll 85% of the visible chat timeline.',
    keys: [['PageUp'], ['PageDown']],
    origin: 'Vault',
  },

  // ── 4. Media Lightbox & Video Player ─────────────────────────────────
  {
    id: 'lb-nav',
    category: 'lightbox',
    label: 'Previous / Next media',
    description: 'Step through the full chronological gallery.',
    keys: [['←'], ['→']],
    origin: 'WA+TG',
  },
  {
    id: 'lb-play-pause',
    category: 'lightbox',
    label: 'Play / Pause video',
    description: 'Works immediately after switching filmstrip tiles (no mouse click needed).',
    keys: [['Space'], ['K']],
    origin: 'TG',
  },
  {
    id: 'lb-seek',
    category: 'lightbox',
    label: 'Seek -5s / +5s',
    description: 'Rewind or fast-forward the active video by 5 seconds.',
    keys: [['J'], ['L'], ['Shift', '←'], ['Shift', '→']],
    origin: 'Vault',
  },
  {
    id: 'lb-loop',
    category: 'lightbox',
    label: 'Toggle video Loop',
    description: 'Turn auto-repeat ON or OFF (saved permanently).',
    keys: [['R']],
    origin: 'Vault',
  },
  {
    id: 'lb-mute',
    category: 'lightbox',
    label: 'Mute / Unmute video',
    description: 'Toggle audio output for the currently open video.',
    keys: [['M']],
    origin: 'Vault',
  },
  {
    id: 'lb-speed',
    category: 'lightbox',
    label: 'Cycle playback speed',
    description: 'Step through 0.5× → 1× → 1.25× → 1.5× → 2×.',
    keys: [['S']],
    origin: 'Vault',
  },
  {
    id: 'lb-fullscreen',
    category: 'lightbox',
    label: 'Toggle Fullscreen',
    description: 'Expand or exit browser fullscreen for the media viewer.',
    keys: [['F']],
    origin: 'TG',
  },
  {
    id: 'lb-zoom',
    category: 'lightbox',
    label: 'Zoom In / Out / Reset',
    description: 'Zoom photos up to 400% or reset back to 100%.',
    keys: [['+'], ['-'], ['0'], ['Ctrl', 'Scroll']],
    origin: 'TG',
  },
  {
    id: 'lb-show-in-chat',
    category: 'lightbox',
    label: 'Show in chat',
    description: 'Close Lightbox and jump right to this message in chat.',
    keys: [['G']],
    origin: 'Vault',
  },
  {
    id: 'lb-download',
    category: 'lightbox',
    label: 'Download current media',
    description: 'Save the open photo, video, or GIF to Downloads.',
    keys: [['D']],
    origin: 'Vault',
  },
  {
    id: 'lb-close',
    category: 'lightbox',
    label: 'Close Lightbox',
    description: 'Exit viewer cleanly and pause playback.',
    keys: [['Esc']],
    origin: 'WA+TG',
  },

  // ── 5. App, Theme & Quick Views ──────────────────────────────────────
  {
    id: 'app-shortcuts',
    category: 'app',
    label: 'Keyboard Shortcuts guide',
    description: 'Open or close this searchable command cheat sheet.',
    keys: [['?'], ['Ctrl', '/']],
    origin: 'WA+TG',
  },
  {
    id: 'app-settings',
    category: 'app',
    label: 'Open Settings',
    description: 'Open Archive Vault settings, themes, and Shortcuts tab.',
    keys: [
      ['Ctrl', ','],
      ['Ctrl', 'Alt', ','],
    ],
    origin: 'WA',
  },
  {
    id: 'app-theme-switch',
    category: 'app',
    label: 'Switch WA Dark ↔ TG Dark',
    description: 'Toggle between WhatsApp Dark and Telegram Dark instantly.',
    keys: [['T']],
    origin: 'Vault',
  },
  {
    id: 'app-wallpaper',
    category: 'app',
    label: 'Cycle wallpaper',
    description: 'Cycle Doodle/Pattern → Solid/Midnight → AMOLED.',
    keys: [['W']],
    origin: 'Vault',
  },
  {
    id: 'app-calls',
    category: 'app',
    label: 'Open Call Logs',
    description: 'View full call history and jump to call timestamps.',
    keys: [['C']],
    origin: 'Vault',
  },
  {
    id: 'app-on-this-day',
    category: 'app',
    label: 'Open On This Day',
    description: 'Revisit memories from this exact date across all years.',
    keys: [['O']],
    origin: 'Vault',
  },
  {
    id: 'app-stats',
    category: 'app',
    label: 'Open Archive Stats',
    description: 'View total messages, streaks, and archive analytics.',
    keys: [['V']],
    origin: 'Vault',
  },
];

/** Returns true when typing inside an input, textarea, select, or contenteditable region. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}
