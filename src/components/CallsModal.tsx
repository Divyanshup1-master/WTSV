import { useEffect, useMemo, useState } from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Video, X } from 'lucide-react';
import { loadCallsList, type DataSource } from '../db';
import type { CallLogItem, Manifest } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  manifest: Manifest | null;
  source: DataSource | null;
  onOpenChat: (chatId: number, ts?: number) => void;
}

function formatDur(sec: number): string {
  if (!sec) return 'Missed / No answer';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function CallsModal({ open, onClose, manifest, source, onOpenChat }: Props) {
  const [calls, setCalls] = useState<CallLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'video' | 'missed'>('all');

  useEffect(() => {
    if (!open || !manifest) return;
    setLoading(true);
    loadCallsList(manifest, source)
      .then(setCalls)
      .finally(() => setLoading(false));
  }, [open, manifest, source]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return calls
      .filter((c) => {
        if (filterType === 'video' && !c.video) return false;
        if (filterType === 'missed' && c.duration > 0) return false;
        if (q && !c.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 300);
  }, [calls, query, filterType]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--panel-bg)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Call Logs</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              {calls.length.toLocaleString()} voice &amp; video calls preserved · Tap any call to jump to that moment
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--text-dim)] hover:bg-[var(--surface-2)] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          <div className="flex flex-1 items-center gap-2 rounded-full bg-[var(--surface-1)] px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter calls by name..."
              className="w-full bg-transparent text-xs text-white placeholder-[#7f91a4] outline-none"
            />
          </div>
          <div className="flex gap-1 text-[11px]">
            {(['all', 'video', 'missed'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`rounded-full px-2.5 py-1 font-medium ${
                  filterType === t
                    ? 'bg-[var(--accent)] text-[var(--accent-btn-fg)]'
                    : 'bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-white'
                }`}
              >
                {t === 'all' ? 'All' : t === 'video' ? 'Video' : 'Missed'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loading ? (
            <p className="py-10 text-center text-xs text-[var(--text-muted)]">Loading call logs...</p>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--text-muted)]">No call logs match.</p>
          ) : (
            filtered.map((c) => {
              const missed = c.duration === 0 && !c.fromMe;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    if (c.chatId) {
                      onOpenChat(c.chatId, c.ts);
                      onClose();
                    }
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl p-2.5 text-left hover:bg-[var(--surface-2)]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        missed ? 'bg-rose-500/20 text-rose-300' : 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                      }`}
                    >
                      {missed ? (
                        <PhoneMissed className="h-4 w-4" />
                      ) : c.fromMe ? (
                        <PhoneOutgoing className="h-4 w-4" />
                      ) : (
                        <PhoneIncoming className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{c.name}</div>
                      <div className="text-[11px] text-[var(--text-dim)]">
                        {c.fromMe ? 'Outgoing' : 'Incoming'} · {formatDur(c.duration)}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[10px] text-[var(--text-muted)]">
                    <span>{new Date(c.ts).toLocaleString()}</span>
                    {c.video ? (
                      <Video className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ) : (
                      <Phone className="h-3.5 w-3.5 text-[var(--accent)]" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
