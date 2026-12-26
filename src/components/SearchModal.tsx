import { useEffect, useRef, useState } from 'react';
import { Database, Search, Star, Trash2, X } from 'lucide-react';
import {
  db,
  searchMessagesInIndexedDB,
  syncSearchIndexToIndexedDB,
  type DataSource,
} from '../db';
import type { ChatSummary, Manifest, SearchEntry } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  manifest: Manifest | null;
  source: DataSource | null;
  chatsById: Map<number, ChatSummary>;
  scopedChatId?: number | null;
  initialOnlyDeleted?: boolean;
  initialQuery?: string;
  onSelectResult: (chatId: number, ts: number, msgId: number) => void;
}

export function SearchModal({
  open,
  onClose,
  manifest,
  source,
  chatsById,
  scopedChatId,
  initialOnlyDeleted = false,
  initialQuery = '',
  onSelectResult,
}: Props) {
  const [query, setQuery] = useState('');
  const [onlyDeleted, setOnlyDeleted] = useState(initialOnlyDeleted);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [results, setResults] = useState<SearchEntry[]>([]);
  const [indexedCount, setIndexedCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery || '');
    setOnlyDeleted(initialOnlyDeleted);
    setOnlyStarred(false);
    db.searchItems.count().then(setIndexedCount);
  }, [open, initialOnlyDeleted, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      const hits = await searchMessagesInIndexedDB(query, {
        chatId: scopedChatId ?? undefined,
        onlyDeleted,
        onlyStarred,
        limit: 150,
      });
      setResults(hits);
    }, 120);
    return () => clearTimeout(timer);
  }, [query, onlyDeleted, onlyStarred, open, scopedChatId, indexedCount]);

  if (!open) return null;

  const totalSearchable =
    manifest?.searchShards.reduce((acc, s) => acc + s.count, 0) ?? 0;

  const handleSyncSearch = async () => {
    if (!manifest || !source) return;
    setSyncing(true);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const count = await syncSearchIndexToIndexedDB(
        manifest,
        source,
        (done, total, cnt) => {
          setIndexedCount(cnt);
          setSyncProgress(`Shard ${done}/${total} (${cnt.toLocaleString()} msgs)`);
        },
        ac.signal,
      );
      setIndexedCount(count);
    } finally {
      setSyncing(false);
      setSyncProgress('');
      abortRef.current = null;
    }
  };

  const scopedChat = scopedChatId ? chatsById.get(scopedChatId) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--panel-bg)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {scopedChat ? `Search in ${scopedChat.name}` : 'Global Search (All Chats)'}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Indexed in browser: {indexedCount.toLocaleString()} /{' '}
              {totalSearchable.toLocaleString()} searchable messages
            </p>
          </div>
          <button
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            className="rounded-full p-1.5 text-[var(--text-dim)] hover:bg-[var(--surface-2)] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {indexedCount < totalSearchable && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-1)] px-4 py-2 text-xs">
            <span className="flex items-center gap-1.5 text-[var(--text-main)]">
              <Database className="h-4 w-4 text-[var(--accent)]" />
              {syncing
                ? `Syncing search index... ${syncProgress}`
                : 'Load full 2016–2026 search index into IndexedDB for instant offline search:'}
            </span>
            {syncing ? (
              <button
                onClick={() => abortRef.current?.abort()}
                className="rounded-full bg-rose-600 px-3 py-1 text-[11px] font-medium text-white"
              >
                Pause
              </button>
            ) : (
              <button
                onClick={handleSyncSearch}
                disabled={!source}
                className="rounded-full bg-[var(--accent)] px-3.5 py-1 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                Sync Search Index
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          <Search className="h-4 w-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type keyword, phone, or phrase..."
            className="flex-1 bg-transparent text-sm text-white placeholder-[#7f91a4] outline-none"
          />
          <button
            onClick={() => setOnlyStarred((v) => !v)}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] ${
              onlyStarred ? 'bg-amber-500 text-black font-semibold' : 'bg-[var(--surface-1)] text-amber-300'
            }`}
          >
            <Star className={`h-3 w-3 ${onlyStarred ? 'fill-black' : ''}`} /> Starred
          </button>
          <button
            onClick={() => setOnlyDeleted((v) => !v)}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] ${
              onlyDeleted ? 'bg-rose-600 text-white' : 'bg-[var(--surface-1)] text-rose-300'
            }`}
          >
            <Trash2 className="h-3 w-3" /> Deleted
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--text-muted)]">
              {indexedCount === 0
                ? 'Click "Sync Search Index" above first to search across all messages.'
                : query || onlyDeleted || onlyStarred
                  ? 'No matching messages found.'
                  : 'Enter a search query above (up to 150 newest matches shown).'}
            </p>
          ) : (
            results.map((r) => {
              const chatName = chatsById.get(r.c)?.name || `Chat #${r.c}`;
              return (
                <button
                  key={r.id}
                  onClick={() => {
                    onSelectResult(r.c, r.t, r.id);
                    onClose();
                  }}
                  className="mb-1 w-full rounded-2xl p-2.5 text-left hover:bg-[var(--surface-2)] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--accent)]">
                      {chatName} {!r.f && r.s !== chatName ? `· ${r.s}` : ''}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {new Date(r.t).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-main)]">{r.b}</p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
