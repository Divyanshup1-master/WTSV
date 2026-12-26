import { useMemo, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import {
  SHORTCUT_CATEGORIES,
  SHORTCUT_DEFS,
  type ShortcutCategory,
  type ShortcutOrigin,
} from '../shortcuts';

function OriginBadge({ origin }: { origin: ShortcutOrigin }) {
  if (origin === 'WA') {
    return (
      <span className="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-emerald-300">
        WA
      </span>
    );
  }
  if (origin === 'TG') {
    return (
      <span className="shrink-0 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-sky-300">
        TG
      </span>
    );
  }
  if (origin === 'WA+TG') {
    return (
      <span className="shrink-0 rounded-md bg-gradient-to-r from-emerald-500/20 to-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#d4f5ec]">
        WA+TG
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[var(--text-dim)]">
      Vault
    </span>
  );
}

function KeycapCombo({ combo }: { combo: string[] }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5">
      {combo.map((tok, i) => (
        <span key={`${tok}-${i}`} className="inline-flex items-center gap-0.5">
          {i > 0 && <span className="text-[9.5px] text-[var(--text-muted)]">+</span>}
          <kbd className="inline-flex min-w-[22px] items-center justify-center rounded-md border border-[var(--border-subtle)] border-b-2 bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-tight text-[var(--text-main)] shadow-xs">
            {tok}
          </kbd>
        </span>
      ))}
    </span>
  );
}

export function ShortcutsPanel() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ShortcutCategory>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'WA' | 'TG' | 'Vault'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUT_DEFS.filter((def) => {
      if (category !== 'all' && def.category !== category) return false;
      if (originFilter !== 'all') {
        if (originFilter === 'WA' && def.origin !== 'WA' && def.origin !== 'WA+TG') return false;
        if (originFilter === 'TG' && def.origin !== 'TG' && def.origin !== 'WA+TG') return false;
        if (originFilter === 'Vault' && def.origin !== 'Vault') return false;
      }
      if (!q) return true;
      const keyText = def.keys.map((k) => k.join(' + ')).join(' ');
      const hay = `${def.label} ${def.description} ${def.origin} ${def.category} ${keyText}`.toLowerCase();
      return hay.includes(q);
    });
  }, [query, category, originFilter]);

  const grouped = useMemo(() => {
    return SHORTCUT_CATEGORIES.map((meta) => ({
      meta,
      items: filtered.filter((d) => d.category === meta.id),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Search + Filters */}
      <div className="shrink-0 space-y-2">
        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas-bg)] px-3 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter shortcuts by action, key, WA, or TG..."
            className="w-full min-w-0 bg-transparent text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear shortcut filter"
              className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                category === 'all'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                  : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
              }`}
            >
              All ({SHORTCUT_DEFS.length})
            </button>
            {SHORTCUT_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                  category === c.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                    : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                }`}
              >
                {c.title.split(/[ ,]/)[0]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[var(--canvas-bg)] p-0.5 text-[10px]">
            {(['all', 'WA', 'TG', 'Vault'] as const).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOriginFilter(o)}
                className={`rounded-full px-2 py-0.5 font-semibold transition-colors ${
                  originFilter === o
                    ? 'bg-[var(--surface-2)] text-[var(--text-main)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {o === 'all' ? 'All' : o}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grouped Shortcut Grid */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
        {grouped.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--canvas-bg)]/50 px-4 py-10 text-center text-xs text-[var(--text-muted)]">
            No shortcuts match &ldquo;{query}&rdquo;. Try searching <span className="font-semibold text-[var(--text-main)]">video</span>, <span className="font-semibold text-[var(--text-main)]">pinned</span>, or <span className="font-semibold text-[var(--text-main)]">TG</span>.
          </div>
        ) : (
          grouped.map(({ meta, items }) => (
            <section key={meta.id} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-1">
                <h4 className="text-xs font-bold tracking-wide text-[var(--accent-fg)]">
                  {meta.title}
                </h4>
                <span className="hidden text-[10.5px] text-[var(--text-muted)] sm:inline">
                  {meta.subtitle}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {items.map((def) => (
                  <div
                    key={def.id}
                    className="flex flex-col justify-between gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas-bg)]/75 px-3 py-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[11.5px] font-semibold text-[var(--text-main)]">
                            {def.label}
                          </span>
                          <OriginBadge origin={def.origin} />
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
                          {def.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {def.keys.map((combo, idx) => (
                        <span key={`${def.id}-k-${idx}`} className="inline-flex items-center gap-1.5">
                          {idx > 0 && (
                            <span className="text-[9.5px] text-[var(--text-muted)]">/</span>
                          )}
                          <KeycapCombo combo={combo} />
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Footer Tip */}
      <div className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas-bg)]/80 px-3 py-2 text-[10.5px] text-[var(--text-dim)]">
        Tip: Single-letter keys automatically pause whenever you type inside any search box. Press{' '}
        <kbd className="rounded border border-[var(--border-subtle)] border-b-2 bg-[var(--surface-2)] px-1 font-mono text-[9.5px] font-semibold text-[var(--text-main)]">
          Esc
        </kbd>{' '}
        to peel back one layer at a time (Lightbox → Modal → Drawer → Popover → Side Panel → Chat).
      </div>
    </div>
  );
}

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
    >
      <div
        className="flex h-[84vh] max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--panel-bg)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-fg)]">
              <Keyboard className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-[var(--text-main)]">
                Keyboard Shortcuts
              </h3>
              <p className="truncate text-[11px] text-[var(--text-muted)]">
                WhatsApp Web + Telegram Desktop + Vault Power Keys ({SHORTCUT_DEFS.length} total)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="rounded-lg p-1.5 text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ShortcutsPanel />
      </div>
    </div>
  );
}
