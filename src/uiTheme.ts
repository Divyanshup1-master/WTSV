import { useCallback, useEffect, useState } from 'react';

export type UiSkin = 'whatsapp' | 'telegram';
export type EmojiPack = 'noto' | 'system';
export type EmojiAnimLevel = 0 | 1 | 2;

const SKIN_KEY = 'wa_vault_ui_skin_v1';
const EMOJI_KEY = 'wa_vault_emoji_pack_v1';
const ALBUM_GROUP_KEY = 'wa_vault_album_grouping_v1';
const EMOJI_ANIM_KEY = 'wa_vault_emoji_anim_v1';
const LIGHTBOX_FADE_KEY = 'wa_vault_lightbox_fade_v1';
const VIDEO_LOOP_KEY = 'wa_vault_video_loop_v1';
const THEME_EVENT = 'wa-ui-theme-changed';

function syncThemeColorMeta(skin: UiSkin): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', skin === 'whatsapp' ? '#161717' : '#0e1621');
  }
}

export function readUiSkin(): UiSkin {
  try {
    const saved = localStorage.getItem(SKIN_KEY);
    return saved === 'telegram' ? 'telegram' : 'whatsapp';
  } catch {
    return 'whatsapp';
  }
}

export function readEmojiPack(): EmojiPack {
  try {
    const saved = localStorage.getItem(EMOJI_KEY);
    return saved === 'system' ? 'system' : 'noto';
  } catch {
    return 'noto';
  }
}

export function readAlbumGrouping(): boolean {
  try {
    const saved = localStorage.getItem(ALBUM_GROUP_KEY);
    if (saved === '0' || saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function readEmojiAnimLevel(): EmojiAnimLevel {
  try {
    const raw = localStorage.getItem(EMOJI_ANIM_KEY);
    if (raw === '0') return 0;
    if (raw === '1') return 1;
    if (raw === '2') return 2;
    return 2;
  } catch {
    return 2;
  }
}

export function readLightboxFadeSec(): number {
  try {
    const raw = localStorage.getItem(LIGHTBOX_FADE_KEY);
    if (raw === null) return 3;
    const n = Number(raw);
    if (n === 0) return 0;
    if (Number.isFinite(n) && n >= 2 && n <= 8) return Math.round(n);
    return 3;
  } catch {
    return 3;
  }
}

export function readVideoLoop(): boolean {
  try {
    const raw = localStorage.getItem(VIDEO_LOOP_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function applyUiSkinDom(skin: UiSkin): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-ui-skin', skin);
  syncThemeColorMeta(skin);
}

export function applyEmojiPackDom(pack: EmojiPack): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-emoji', pack);
}

export function initUiTheme(): void {
  applyUiSkinDom(readUiSkin());
  applyEmojiPackDom(readEmojiPack());
}

export function writeUiSkin(skin: UiSkin): void {
  applyUiSkinDom(skin);
  try {
    localStorage.setItem(SKIN_KEY, skin);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function toggleUiSkin(): UiSkin {
  const next: UiSkin = readUiSkin() === 'whatsapp' ? 'telegram' : 'whatsapp';
  writeUiSkin(next);
  return next;
}

export function writeEmojiPack(pack: EmojiPack): void {
  applyEmojiPackDom(pack);
  try {
    localStorage.setItem(EMOJI_KEY, pack);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function writeAlbumGrouping(enabled: boolean): void {
  try {
    localStorage.setItem(ALBUM_GROUP_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function writeEmojiAnimLevel(level: EmojiAnimLevel): void {
  try {
    localStorage.setItem(EMOJI_ANIM_KEY, String(level));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function writeLightboxFadeSec(sec: number): void {
  const clamped = sec === 0 ? 0 : Math.max(2, Math.min(8, Math.round(sec)));
  try {
    localStorage.setItem(LIGHTBOX_FADE_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function writeVideoLoop(enabled: boolean): void {
  try {
    localStorage.setItem(VIDEO_LOOP_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function useUiTheme() {
  const [skin, setSkinState] = useState<UiSkin>(() => readUiSkin());
  const [emojiPack, setEmojiPackState] = useState<EmojiPack>(() => readEmojiPack());
  const [albumGrouping, setAlbumGroupingState] = useState<boolean>(() => readAlbumGrouping());
  const [emojiAnimLevel, setEmojiAnimLevelState] = useState<EmojiAnimLevel>(() =>
    readEmojiAnimLevel(),
  );
  const [lightboxFadeSec, setLightboxFadeSecState] = useState<number>(() =>
    readLightboxFadeSec(),
  );
  const [videoLoop, setVideoLoopState] = useState<boolean>(() => readVideoLoop());

  useEffect(() => {
    const sync = () => {
      const s = readUiSkin();
      const e = readEmojiPack();
      applyUiSkinDom(s);
      applyEmojiPackDom(e);
      setSkinState(s);
      setEmojiPackState(e);
      setAlbumGroupingState(readAlbumGrouping());
      setEmojiAnimLevelState(readEmojiAnimLevel());
      setLightboxFadeSecState(readLightboxFadeSec());
      setVideoLoopState(readVideoLoop());
    };
    window.addEventListener(THEME_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(THEME_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setSkin = useCallback((next: UiSkin) => {
    writeUiSkin(next);
    setSkinState(next);
  }, []);

  const toggleSkin = useCallback(() => {
    const next = toggleUiSkin();
    setSkinState(next);
    return next;
  }, []);

  const setEmojiPack = useCallback((next: EmojiPack) => {
    writeEmojiPack(next);
    setEmojiPackState(next);
  }, []);

  const setAlbumGrouping = useCallback((enabled: boolean) => {
    writeAlbumGrouping(enabled);
    setAlbumGroupingState(enabled);
  }, []);

  const setEmojiAnimLevel = useCallback((level: EmojiAnimLevel) => {
    writeEmojiAnimLevel(level);
    setEmojiAnimLevelState(level);
  }, []);

  const setLightboxFadeSec = useCallback((sec: number) => {
    writeLightboxFadeSec(sec);
    setLightboxFadeSecState(sec === 0 ? 0 : Math.max(2, Math.min(8, Math.round(sec))));
  }, []);

  const setVideoLoop = useCallback((enabled: boolean) => {
    writeVideoLoop(enabled);
    setVideoLoopState(enabled);
  }, []);

  return {
    skin,
    emojiPack,
    albumGrouping,
    emojiAnimLevel,
    lightboxFadeSec,
    videoLoop,
    setSkin,
    toggleSkin,
    setEmojiPack,
    setAlbumGrouping,
    setEmojiAnimLevel,
    setLightboxFadeSec,
    setVideoLoop,
  };
}
