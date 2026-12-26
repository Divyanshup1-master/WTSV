import type { ImportBadgeMode } from './types';

const MODE_KEY = 'wa_vault_import_badge_mode_v1';
const MARKS_KEY = 'wa_vault_import_mark_overrides_v1';

export function formatPhoneJid(jid: string): string {
  const s = (jid || '').trim();
  if (s.endsWith('@s.whatsapp.net')) {
    const digits = s.slice(0, -'@s.whatsapp.net'.length);
    if (digits.startsWith('91') && digits.length === 12) {
      return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
    }
    if (/^\d+$/.test(digits)) {
      return `+${digits}`;
    }
  }
  if (s.endsWith('@g.us')) {
    return `Group (${s.slice(0, -'@g.us'.length)})`;
  }
  if (s.endsWith('@local')) {
    return 'Local Import (no phone #)';
  }
  return s;
}

export function getChatImportKind(importedCount?: number, phoneCount?: number): 'none' | 'imported' | 'hybrid' {
  const imp = importedCount ?? 0;
  if (imp <= 0) return 'none';
  if ((phoneCount ?? 0) > 0) return 'hybrid';
  return 'imported';
}

export function readImportBadgeMode(): ImportBadgeMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'named' ? 'named' : 'simple';
  } catch {
    return 'simple';
  }
}

export function writeImportBadgeMode(mode: ImportBadgeMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
    window.dispatchEvent(new CustomEvent('wa-import-prefs-changed'));
  } catch {
    // ignore storage errors
  }
}

export function readMarkOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(MARKS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function writeMarkOverride(chatId: number, batchId: number, label: string): Record<string, string> {
  const cur = readMarkOverrides();
  const key = `${chatId}:${batchId}`;
  const clean = label.trim().slice(0, 32);
  if (clean) cur[key] = clean;
  else delete cur[key];
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(cur));
    window.dispatchEvent(new CustomEvent('wa-import-prefs-changed'));
  } catch {
    // ignore storage errors
  }
  return cur;
}

export function resolveBatchMark(
  chatId: number,
  batchId: number | undefined,
  defaultMark: string | undefined,
  overrides: Record<string, string>,
): string {
  if (batchId !== undefined) {
    const ov = overrides[`${chatId}:${batchId}`];
    if (ov) return ov;
  }
  return defaultMark || (batchId !== undefined ? `Mark ${batchId}` : 'imported');
}
