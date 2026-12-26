import { useEffect, useState } from 'react';
import { BarChart3, Clock, Film, Image, MessageSquare, Phone, Smile, Trash2, Users, X } from 'lucide-react';
import { loadStatsSummary, type DataSource } from '../db';
import type { Manifest, VaultStatsSummary } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  manifest: Manifest | null;
  source: DataSource | null;
  onOpenChat: (chatId: number) => void;
}

export function StatsModal({ open, onClose, manifest, source, onOpenChat }: Props) {
  const [stats, setStats] = useState<VaultStatsSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !manifest) return;
    setLoading(true);
    loadStatsSummary(manifest, source)
      .then(setStats)
      .finally(() => setLoading(false));
  }, [open, manifest, source]);

  if (!open) return null;

  const yearEntries = stats ? Object.entries(stats.byYear) : [];
  const maxYearVal = Math.max(1, ...yearEntries.map(([, v]) => v.total));
  const maxHourVal = stats ? Math.max(1, ...stats.byHour) : 1;
  const spanYears =
    stats && stats.firstMsgTs && stats.lastMsgTs
      ? ((stats.lastMsgTs - stats.firstMsgTs) / (1000 * 60 * 60 * 24 * 365.25)).toFixed(1)
      : '10.5';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--canvas-bg)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">{spanYears} Years in Numbers</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {stats && stats.firstMsgTs
                  ? `${new Date(stats.firstMsgTs).toLocaleDateString()} — ${new Date(stats.lastMsgTs).toLocaleDateString()}`
                  : 'Pre-computed offline vault analytics'}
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

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {loading ? (
            <p className="py-12 text-center text-[var(--text-dim)]">Loading archive analytics...</p>
          ) : !stats ? (
            <p className="py-12 text-center text-[var(--text-dim)]">
              stats_summary.json not found yet. Run Export in Vault Builder to generate analytics.
            </p>
          ) : (
            <>
              {/* Hero KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-[var(--surface-1)] p-3 border border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
                    <MessageSquare className="h-3.5 w-3.5 text-sky-400" />
                    <span>Messages</span>
                  </div>
                  <div className="mt-1 text-lg font-bold text-white">
                    {stats.totalMessages.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl bg-[var(--surface-1)] p-3 border border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
                    <Users className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Active Chats</span>
                  </div>
                  <div className="mt-1 text-lg font-bold text-white">
                    {stats.totalChats.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl bg-[var(--surface-1)] p-3 border border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    <span>Deleted Saved</span>
                  </div>
                  <div className="mt-1 text-lg font-bold text-rose-300">
                    {stats.totalDeleted.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl bg-[var(--surface-1)] p-3 border border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
                    <Phone className="h-3.5 w-3.5 text-violet-400" />
                    <span>Call Logs</span>
                  </div>
                  <div className="mt-1 text-lg font-bold text-white">
                    {stats.totalCalls.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Messages per Year Bar Chart */}
              <div className="rounded-2xl bg-[var(--surface-1)] p-4 border border-white/5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-semibold text-white">Messages by Year (2016–2026)</span>
                  <span className="text-[11px] text-[var(--text-muted)]">Sent vs Received</span>
                </div>
                <div className="space-y-2">
                  {yearEntries.map(([yr, row]) => {
                    const pct = Math.max(2, Math.round((row.total / maxYearVal) * 100));
                    const mePct = row.total > 0 ? Math.round((row.fromMe / row.total) * 100) : 0;
                    return (
                      <div key={yr} className="flex items-center gap-3">
                        <span className="w-10 font-mono text-[11px] text-[var(--text-main)]">{yr}</span>
                        <div className="relative h-5 flex-1 overflow-hidden rounded-full bg-[var(--canvas-bg)]">
                          <div
                            className="flex h-full overflow-hidden rounded-full"
                            style={{ width: `${pct}%` }}
                          >
                            <div
                              className="h-full bg-[var(--accent)]"
                              style={{ width: `${mePct}%` }}
                              title={`Sent: ${row.fromMe.toLocaleString()}`}
                            />
                            <div
                              className="h-full flex-1 bg-emerald-500/80"
                              title={`Received: ${(row.total - row.fromMe).toLocaleString()}`}
                            />
                          </div>
                        </div>
                        <span className="w-20 text-right font-mono text-[11px] text-[var(--text-dim)]">
                          {row.total.toLocaleString()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Media Breakdown + Top Reactions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[var(--surface-1)] p-4 border border-white/5">
                  <div className="mb-2.5 flex items-center gap-1.5 font-semibold text-white">
                    <Image className="h-4 w-4 text-sky-400" />
                    <span>Media Tracked ({stats.totalMedia.toLocaleString()})</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-main)]">
                    <div>Photos: {stats.mediaBreakdown.photos.toLocaleString()}</div>
                    <div className="flex items-center gap-1">
                      <Film className="h-3 w-3 text-violet-400" />
                      Videos: {stats.mediaBreakdown.videos.toLocaleString()}
                    </div>
                    <div>Voice/Audio: {stats.mediaBreakdown.audio.toLocaleString()}</div>
                    <div>Stickers: {stats.mediaBreakdown.stickers.toLocaleString()}</div>
                    <div>Documents: {stats.mediaBreakdown.documents.toLocaleString()}</div>
                    <div>GIFs: {stats.mediaBreakdown.gifs.toLocaleString()}</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--surface-1)] p-4 border border-white/5">
                  <div className="mb-2.5 flex items-center gap-1.5 font-semibold text-white">
                    <Smile className="h-4 w-4 text-amber-400" />
                    <span>Top Reactions</span>
                  </div>
                  {stats.topReactions.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">No reactions recorded.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {stats.topReactions.map((r) => (
                        <span
                          key={r.emoji}
                          className="rounded-full bg-[var(--canvas-bg)] px-2.5 py-1 text-xs text-white"
                        >
                          {r.emoji}{' '}
                          <span className="text-[10px] text-[var(--text-dim)]">
                            {r.count.toLocaleString()}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 24-Hour Activity Rhythm */}
              <div className="rounded-2xl bg-[var(--surface-1)] p-4 border border-white/5">
                <div className="mb-3 flex items-center gap-1.5 font-semibold text-white">
                  <Clock className="h-4 w-4 text-emerald-400" />
                  <span>Busiest Hours of Day (IST)</span>
                </div>
                <div className="flex h-20 items-end gap-1">
                  {stats.byHour.map((cnt, hr) => {
                    const hPct = Math.max(4, Math.round((cnt / maxHourVal) * 100));
                    return (
                      <div key={hr} className="flex flex-1 flex-col items-center gap-1">
                        <div
                          title={`${hr}:00 — ${cnt.toLocaleString()} msgs`}
                          style={{ height: `${hPct}%` }}
                          className="w-full rounded-t bg-gradient-to-t from-[#2b5278] to-[#63c3ff]"
                        />
                        {hr % 4 === 0 && (
                          <span className="text-[9px] text-[var(--text-muted)]">{hr}h</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top Chats Leaderboard */}
              <div className="rounded-2xl bg-[var(--surface-1)] p-4 border border-white/5">
                <div className="mb-2.5 font-semibold text-white">
                  Top Chats (Click to Jump Straight In)
                </div>
                <div className="space-y-1.5">
                  {stats.topChats.map((c, i) => (
                    <button
                      key={c.chatId}
                      onClick={() => {
                        onOpenChat(c.chatId);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-xl bg-[var(--canvas-bg)]/70 px-3 py-2 text-left hover:bg-[var(--surface-2)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 font-mono text-[11px] text-[var(--text-muted)]">#{i + 1}</span>
                        <span className="truncate font-medium text-white">{c.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-[11px]">
                        {c.deletedCount > 0 && (
                          <span className="text-rose-300">{c.deletedCount} del</span>
                        )}
                        <span className="font-semibold text-[var(--accent)]">
                          {c.msgCount.toLocaleString()} msgs
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
