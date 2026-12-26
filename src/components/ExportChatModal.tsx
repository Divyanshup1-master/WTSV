import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import { loadShard, type DataSource } from '../db';
import type { ChatMessage, ChatSummary } from '../types';
import { isEffectivelyStarred } from '../viewerState';

interface Props {
  open: boolean;
  onClose: () => void;
  chat: ChatSummary;
  source: DataSource | null;
  loadedMessages: ChatMessage[];
}

type ScopeMode = 'full' | 'range' | 'loaded';
type OutputMode = 'txt' | 'zip';
type FormatPreset = 'android12' | 'android24' | 'ios';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatWaTimestamp(ts: number, preset: FormatPreset): string {
  const d = new Date(ts);
  const dd = pad2(d.getDate());
  const mm = pad2(d.getMonth() + 1);
  const yyyy = d.getFullYear();
  const h24 = d.getHours();
  const min = pad2(d.getMinutes());
  const sec = pad2(d.getSeconds());

  if (preset === 'android24') {
    return `${dd}/${mm}/${yyyy}, ${pad2(h24)}:${min}`;
  }
  const ampm = h24 >= 12 ? 'pm' : 'am';
  const h12 = h24 % 12 || 12;
  if (preset === 'ios') {
    return `[${dd}/${mm}/${yyyy}, ${h12}:${min}:${sec} ${ampm}]`;
  }
  return `${dd}/${mm}/${yyyy}, ${h12}:${min} ${ampm}`;
}

function classifyMediaBucket(msg: ChatMessage): 'photos' | 'videos' | 'voice' | 'docs' | 'stickers' | null {
  if (!msg.m) return null;
  const mime = msg.m.mime || '';
  if (msg.t === 20 || msg.t === 13) return 'stickers';
  if (msg.t === 2 || mime.startsWith('audio/')) return 'voice';
  if (msg.t === 3 || mime.startsWith('video/')) return 'videos';
  if (msg.t === 1 || mime.startsWith('image/')) return 'photos';
  return 'docs';
}

function safeSlug(name: string): string {
  return name.replace(/[^a-zA-Z0-9 _-]+/g, '').trim().slice(0, 60) || 'Chat';
}

function makeUniqueZipName(rawName: string, used: Set<string>): string {
  const clean = rawName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'media_file';
  if (!used.has(clean.toLowerCase())) {
    used.add(clean.toLowerCase());
    return clean;
  }
  const dotIdx = clean.lastIndexOf('.');
  const base = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  const ext = dotIdx > 0 ? clean.slice(dotIdx) : '';
  let n = 2;
  while (used.has(`${base}_${n}${ext}`.toLowerCase())) {
    n += 1;
  }
  const finalName = `${base}_${n}${ext}`;
  used.add(finalName.toLowerCase());
  return finalName;
}

export function ExportChatModal({
  open,
  onClose,
  chat,
  source,
  loadedMessages,
}: Props) {
  const minChatIso = useMemo(
    () => (chat.shards[0]?.minTs ? toIsoDate(chat.shards[0].minTs) : ''),
    [chat.shards],
  );
  const maxChatIso = useMemo(
    () =>
      chat.shards.length > 0
        ? toIsoDate(chat.shards[chat.shards.length - 1].maxTs)
        : toIsoDate(chat.lastTs),
    [chat.shards, chat.lastTs],
  );

  const [scope, setScope] = useState<ScopeMode>('full');
  const [dateFrom, setDateFrom] = useState(minChatIso);
  const [dateTo, setDateTo] = useState(maxChatIso);
  const [outputMode, setOutputMode] = useState<OutputMode>('txt');
  const [formatPreset, setFormatPreset] = useState<FormatPreset>('android12');
  const [myName, setMyName] = useState('You');
  const [includeDeleted, setIncludeDeleted] = useState(true);
  const [tagDeleted, setTagDeleted] = useState(false);
  const [includeEdited, setIncludeEdited] = useState(false);
  const [includeSystem, setIncludeSystem] = useState(true);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [onlyImported, setOnlyImported] = useState(false);
  const [saveCopyInVault, setSaveCopyInVault] = useState(false);
  const [mediaCats, setMediaCats] = useState({
    photos: true,
    videos: true,
    voice: true,
    docs: true,
    stickers: true,
  });

  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [doneMsg, setDoneMsg] = useState('');
  const abortRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    abortRef.current = false;
    setDateFrom(minChatIso);
    setDateTo(maxChatIso);
    setErrorMsg('');
    setDoneMsg('');
    setProgressText('');
    setProgressPct(0);
  }, [open, chat.chatId, minChatIso, maxChatIso]);

  if (!open) return null;

  const isLocalPc = source?.kind === 'local-http';

  const handleCancel = () => {
    if (busy) {
      abortRef.current = true;
    }
    onClose();
  };

  const handleExport = async () => {
    setBusy(true);
    setErrorMsg('');
    setDoneMsg('');
    setProgressPct(2);
    abortRef.current = false;

    try {
      const fromTs =
        scope === 'range' && dateFrom
          ? new Date(`${dateFrom}T00:00:00`).getTime()
          : -Infinity;
      const toTs =
        scope === 'range' && dateTo
          ? new Date(`${dateTo}T23:59:59.999`).getTime()
          : Infinity;

      if (scope === 'range' && fromTs > toTs) {
        setErrorMsg('"From" date must be on or before "To" date.');
        setBusy(false);
        return;
      }

      let rawMessages: ChatMessage[] = [];
      if (scope === 'loaded') {
        rawMessages = [...loadedMessages];
        setProgressPct(55);
        setProgressText(`Using ${rawMessages.length.toLocaleString()} loaded messages...`);
      } else {
        const targetShards = chat.shards.filter((s) =>
          scope === 'range' ? s.maxTs >= fromTs && s.minTs <= toTs : true,
        );
        const total = targetShards.length || 1;
        for (let i = 0; i < targetShards.length; i++) {
          if (abortRef.current) return;
          const sh = targetShards[i];
          setProgressText(`Loading shard ${i + 1} / ${total}...`);
          setProgressPct(Math.round(((i + 1) / total) * 65));
          const part = await loadShard(
            chat.chatId,
            sh.id,
            sh.file,
            sh.sha256,
            source,
            sh.bundleKey,
          );
          rawMessages.push(...part);
        }
      }

      // Filter & sort chronologically ascending (exact WhatsApp order)
      const filtered = rawMessages
        .filter((m) => {
          if (scope === 'range' && (m.ts < fromTs || m.ts > toTs)) return false;
          const isSystem = m.t === 7 || m.t === 99 || m.t === 116;
          if (isSystem && !includeSystem && !m.del) return false;
          if (m.del && !includeDeleted) return false;
          if (onlyStarred && !isEffectivelyStarred(chat.chatId, m.id, m.star)) return false;
          if (onlyImported && !m.imp) return false;
          return true;
        })
        .sort((a, b) => a.ts - b.ts || a.id - b.id);

      setProgressText(`Formatting ${filtered.length.toLocaleString()} messages...`);
      setProgressPct(75);

      const usedZipNames = new Set<string>();
      const filesToPack: { relPath: string; zipName: string }[] = [];
      const lines: string[] = [];
      const youLabel = myName.trim() || 'You';

      for (const m of filtered) {
        const tsStr = formatWaTimestamp(m.ts, formatPreset);
        const isSystem = m.t === 7 || m.t === 99 || m.t === 116;
        const sender = m.f ? youLabel : m.s || chat.name;
        const sep = formatPreset === 'ios' ? `${tsStr} ` : `${tsStr} - `;

        if (isSystem && !m.del) {
          lines.push(`${sep}${(m.txt || `System event (type ${m.t})`).trim()}`);
          continue;
        }

        const delSuffix = m.del && tagDeleted ? ' [Deleted]' : '';
        const textBody = (m.txt || m.cap || '').trim();
        const mediaBucket = classifyMediaBucket(m);
        const mediaEnabled = mediaBucket ? mediaCats[mediaBucket] : false;

        let mediaLine = '';
        if (m.m) {
          if (outputMode === 'zip' && mediaEnabled && m.m.path) {
            const baseName = m.m.name || m.m.path.split('/').pop() || 'attachment';
            const zipName = makeUniqueZipName(baseName, usedZipNames);
            filesToPack.push({ relPath: m.m.path, zipName });
            mediaLine =
              formatPreset === 'ios'
                ? `<attached: ${zipName}>`
                : `${zipName} (file attached)`;
          } else {
            mediaLine =
              formatPreset === 'ios' ? '<omitted>' : '<Media omitted>';
          }
        }

        let content = '';
        if (mediaLine && textBody) {
          content = `${mediaLine}\n${textBody}`;
        } else if (mediaLine) {
          content = mediaLine;
        } else if (textBody) {
          content = textBody;
        } else if (m.del) {
          content = 'This message was deleted';
        } else {
          content = '';
        }

        if (includeEdited && m.revs && m.revs.length > 0) {
          const hist = m.revs
            .map((rv) => `[Earlier: ${rv.txt}]`)
            .join(' ');
          content = content ? `${content}\n${hist}` : hist;
        }

        lines.push(`${sep}${sender}${delSuffix}: ${content}`);
      }

      const txtFilename = `WhatsApp Chat with ${safeSlug(chat.name)}.txt`;
      const txtContent = lines.join('\r\n');

      if (outputMode === 'txt') {
        const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = txtFilename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setProgressPct(100);
        setDoneMsg(`Saved "${txtFilename}" (${filtered.length.toLocaleString()} messages).`);
        return;
      }

      // Text + Media (.zip) via local PC Python zipfile endpoint
      setProgressText(
        `Packing ZIP (${filtered.length.toLocaleString()} msgs + ${filesToPack.length.toLocaleString()} media files)...`,
      );
      setProgressPct(85);

      const res = await fetch('./local-export-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatName: safeSlug(chat.name),
          txtFilename,
          txtContent,
          files: filesToPack,
          saveCopyInVault,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `ZIP export failed (HTTP ${res.status})`);
      }

      const packedHeader = Number(res.headers.get('X-Export-Files-Packed') || filesToPack.length);
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const fnMatch = disp.match(/filename="([^"]+)"/);
      const zipName = fnMatch?.[1] || `WhatsApp_Chat_with_${safeSlug(chat.name)}.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setProgressPct(100);
      setDoneMsg(
        `Exported "${zipName}" (${filtered.length.toLocaleString()} msgs, ${packedHeader.toLocaleString()} media files packed)${
          saveCopyInVault ? ' · Copy saved in _extras/exports/' : ''
        }.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
      onClick={handleCancel}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--panel-bg)] p-5 text-xs shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-main)]">
              Export Chat — Official WhatsApp Format
            </h3>
            <p className="text-[11px] text-[var(--text-dim)]">
              {chat.name} · {chat.msgCount.toLocaleString()} messages across {chat.shards.length} shard(s)
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-lg p-1.5 text-[var(--text-dim)] hover:bg-[var(--surface-1)] hover:text-[var(--text-main)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Scope */}
          <div className="rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3 space-y-2">
            <div className="font-semibold text-[var(--accent-fg)]">1. Range / Scope</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['full', `Full Chat (${chat.shards.length})`],
                ['range', 'Date Range'],
                ['loaded', `Loaded (${loadedMessages.length.toLocaleString()})`],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setScope(id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    scope === id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {scope === 'range' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="space-y-1">
                  <span className="flex items-center gap-1 text-[10.5px] text-[var(--text-dim)]">
                    <Calendar className="h-3 w-3 text-[var(--accent)]" /> From date
                  </span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)] [color-scheme:dark]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex items-center gap-1 text-[10.5px] text-[var(--text-dim)]">
                    <Calendar className="h-3 w-3 text-[var(--accent)]" /> To date
                  </span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)] [color-scheme:dark]"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Output Mode */}
          <div className="rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--accent-fg)]">2. Output Package</span>
              {!isLocalPc && (
                <span className="text-[10px] text-amber-300">ZIP needs PC local server</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOutputMode('txt')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                  outputMode === 'txt'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)]'
                }`}
              >
                <FileText className="h-4 w-4" />
                <span>Text Only (.txt)</span>
              </button>
              <button
                type="button"
                disabled={!isLocalPc}
                onClick={() => setOutputMode('zip')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  outputMode === 'zip'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--text-dim)]'
                }`}
              >
                <Archive className="h-4 w-4" />
                <span>Text + Media (.zip)</span>
              </button>
            </div>
            {outputMode === 'zip' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] text-[var(--text-main)]">
                  {([
                    ['photos', 'Photos'],
                    ['videos', 'Videos'],
                    ['voice', 'Voice / Audio'],
                    ['docs', 'Documents'],
                    ['stickers', 'Stickers / GIFs'],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mediaCats[key]}
                        onChange={(e) =>
                          setMediaCats((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                        className="accent-[var(--accent)]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-dim)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveCopyInVault}
                    onChange={(e) => setSaveCopyInVault(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Also keep a copy inside vault <code>_extras/exports/</code></span>
                </label>
              </div>
            )}
          </div>

          {/* Exact WhatsApp Format & Sender Name */}
          <div className="rounded-xl border border-white/5 bg-[var(--canvas-bg)] p-3 space-y-2">
            <div className="font-semibold text-[var(--accent-fg)]">3. Format &amp; Filters</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[10.5px] text-[var(--text-dim)]">Timestamp format</span>
                <select
                  value={formatPreset}
                  onChange={(e) => setFormatPreset(e.target.value as FormatPreset)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 py-1.5 text-[11px] text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                >
                  <option value="android12">Android 12h (DD/MM/YYYY, h:mm pm - )</option>
                  <option value="android24">Android 24h (DD/MM/YYYY, HH:mm - )</option>
                  <option value="ios">iOS [DD/MM/YYYY, h:mm:ss pm]</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-[var(--text-dim)]">Your sender name</span>
                <input
                  type="text"
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  placeholder="You"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 py-1.5 text-[11px] text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-[var(--text-main)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDeleted}
                  onChange={(e) => setIncludeDeleted(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Include deleted msgs</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!includeDeleted}
                  checked={tagDeleted && includeDeleted}
                  onChange={(e) => setTagDeleted(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Append [Deleted] tag</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEdited}
                  onChange={(e) => setIncludeEdited(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Include edit history</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSystem}
                  onChange={(e) => setIncludeSystem(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Include system lines</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyStarred}
                  onChange={(e) => setOnlyStarred(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Only Starred msgs</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyImported}
                  onChange={(e) => setOnlyImported(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Only Imported (.zip)</span>
              </label>
            </div>
            <div className="rounded-lg bg-[var(--surface-1)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--text-dim)]">
              Sample: {formatWaTimestamp(Date.now(), formatPreset)}
              {formatPreset === 'ios' ? ' ' : ' - '}
              {myName.trim() || 'You'}:{' '}
              {outputMode === 'zip'
                ? formatPreset === 'ios'
                  ? '<attached: IMG-20261226-WA0001.jpg>'
                  : 'IMG-20261226-WA0001.jpg (file attached)'
                : formatPreset === 'ios'
                  ? '<omitted>'
                  : '<Media omitted>'}
            </div>
          </div>

          {/* Progress / Status */}
          {(busy || progressPct > 0) && (
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-1)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {progressText && (
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />}
                  <span>{progressText}</span>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-200">
              {errorMsg}
            </div>
          )}
          {doneMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-[11px] text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{doneMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3.5 py-2 font-medium text-[var(--text-dim)] hover:text-[var(--text-main)]"
            >
              {busy ? 'Cancel' : 'Close'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--accent-btn-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>
                {busy
                  ? 'Exporting...'
                  : outputMode === 'zip'
                    ? 'Export ZIP (+ Media)'
                    : 'Export .txt'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
