import { useEffect, useState } from 'react';
import { Calendar, Sparkles, X } from 'lucide-react';
import { db, searchOnThisDay, syncSearchIndexToIndexedDB, type DataSource } from '../db';
import type { ChatSummary, Manifest, SearchEntry } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  manifest: Manifest | null;
  source: DataSource | null;
  chatsById: Map<number, ChatSummary>;
  onSelectResult: (chatId: number, ts: number, msgId: number) => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function OnThisDayModal({
  open,
  onClose,
  manifest,
  source,
  chatsById,
  onSelectResult,
}: Props) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth());
  const [day, setDay] = useState(now.getDate());
  const [groups, setGroups] = useState<{ year: number; items: SearchEntry[] }[]>([]);
  const [loading, setLoading] = useState(false);
  const [indexPct, setIndexPct] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      const count = await db.searchItems.count();
      if (count === 0 && manifest && source) {
        await syncSearchIndexToIndexedDB(manifest, source, (done, total) => {
          if (!cancelled && total > 0) setIndexPct(Math.round((done / total) * 100));
        });
      }
      if (cancelled) return;
      setIndexPct(null);
      const res = await searchOnThisDay(month, day);
      if (!cancelled) {
        setGroups(res);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, month, day, manifest, source]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--canvas-bg)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">On This Day (2016–2026)</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Flashback memories on {MONTHS[month]} {day} across every preserved year
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--text-dim)] hover:bg-[var(--surface-2)] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Date Picker Strip */}
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5 text-xs">
          <Calendar className="h-4 w-4 text-[var(--accent)]" />
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="rounded-lg bg-[var(--surface-1)] px-2.5 py-1.5 text-white outline-none"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={day}
            onChange={(e) => setDay(Number(e.target.value))}
            className="rounded-lg bg-[var(--surface-1)] px-2.5 py-1.5 text-white outline-none"
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              const t = new Date();
              setMonth(t.getMonth());
              setDay(t.getDate());
            }}
            className="ml-auto rounded-full bg-[var(--surface-1)] px-3 py-1 text-[11px] text-[var(--accent-fg)] hover:bg-[var(--surface-2)]"
          >
            Today
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {indexPct !== null ? (
            <div className="py-12 text-center text-[var(--text-dim)]">
              Building offline search index ({indexPct}%) for instant memories...
            </div>
          ) : loading ? (
            <div className="py-12 text-center text-[var(--text-dim)]">Finding memories on {MONTHS[month]} {day}...</div>
          ) : groups.length === 0 ? (
            <div className="py-12 text-center text-[var(--text-dim)]">
              No indexed text memories found for {MONTHS[month]} {day}. Try another day!
            </div>
          ) : (
            groups.map((grp) => (
              <div key={grp.year} className="space-y-1.5">
                <div className="sticky top-0 rounded-lg bg-[var(--surface-1)]/95 px-3 py-1 text-[11px] font-bold text-amber-300 backdrop-blur-xs">
                  {grp.year} ({grp.items.length} highlighted)
                </div>
                {grp.items.map((item) => {
                  const chat = chatsById.get(item.c);
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectResult(item.c, item.t, item.id);
                        onClose();
                      }}
                      className="flex w-full flex-col gap-1 rounded-2xl bg-[var(--surface-1)] p-3 text-left hover:bg-[var(--surface-2)] border border-white/5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[var(--accent)]">
                          {chat?.name || item.s} · {item.f ? 'You' : item.s}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          {new Date(item.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[var(--text-main)]">{item.b}</p>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
