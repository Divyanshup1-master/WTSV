/**
 * Emoji helpers for jumbo emoji detection and Google Noto Animated Emoji (CC BY 4.0).
 * Uses a curated allowlist to prevent 404 console spam on unsupported codepoints,
 * with permanent runtime fallback to static Noto Color / OS emoji if offline or failed.
 */

const ANIMATED_NOTO_CODEPOINTS = new Set<string>([
  '1f62d', // 😭
  '1f602', // 😂
  '1f923', // 🤣
  '2764',  // ❤️
  '1f525', // 🔥
  '2728',  // ✨
  '1f64f', // 🙏
  '1f389', // 🎉
  '1f97a', // 🥺
  '1f44d', // 👍
  '1f44e', // 👎
  '1f60d', // 😍
  '1f970', // 🥰
  '1f618', // 😘
  '1f60a', // 😊
  '1f601', // 😁
  '1f605', // 😅
  '1f60e', // 😎
  '1f914', // 🤔
  '1f62e', // 😮
  '1f631', // 😱
  '1f621', // 😡
  '1f480', // 💀
  '1f921', // 🤡
  '1f47b', // 👻
  '1f4a9', // 💩
  '1f44f', // 👏
  '1f64c', // 🙌
  '1f4aa', // 💪
  '1f91d', // 🤝
  '1f440', // 👀
  '1f4af', // 💯
  '1f4a5', // 💥
  '2b50',  // ⭐
  '1f31f', // 🌟
  '1f494', // 💔
  '1f973', // 🥳
  '1f92f', // 🤯
  '1f634', // 😴
  '1f92e', // 🤮
  '1f927', // 🤧
  '1f912', // 🤒
  '1f607', // 😇
  '1f608', // 😈
  '1f648', // 🙈
  '1f649', // 🙉
  '1f64a', // 🙊
  '1faf6', // 🫶
  '1fae1', // 🫡
  '1f979', // 🥹
  '1fae0', // 🫠
  '1fae3', // 🫣
  '1f92b', // 🤫
  '1f92d', // 🤭
  '1f60f', // 😏
  '1f644', // 🙄
  '1f62c', // 😬
  '1f612', // 😒
  '1f614', // 😔
  '1f622', // 😢
  '1f624', // 😤
  '1f92a', // 🤪
  '1f61c', // 😜
  '1f388', // 🎈
  '1f381', // 🎁
  '1f382', // 🎂
  '1f339', // 🌹
  '26a1',  // ⚡
]);

const failedAnimatedCodepoints = new Set<string>();

function splitGraphemes(text: string): string[] {
  const seg = (Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      opts?: { granularity: 'grapheme' },
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  }).Segmenter;
  if (seg) {
    return Array.from(new seg(undefined, { granularity: 'grapheme' }).segment(text)).map(
      (x) => x.segment,
    );
  }
  return Array.from(text);
}

/**
 * Returns array of 1–3 emoji graphemes if the message contains ONLY emojis (and optional whitespace).
 * Otherwise returns null.
 */
export function parseEmojiOnlyMessage(text: string): string[] | null {
  const trimmed = (text || '').trim();
  if (!trimmed || trimmed.length > 48) return null;

  const parts = splitGraphemes(trimmed).filter((g) => g.trim().length > 0);
  if (parts.length < 1 || parts.length > 3) return null;

  for (const g of parts) {
    // Reject plain ASCII letters/digits unless it's a keycap sequence (e.g. 1️⃣)
    if (/[A-Za-z0-9]/.test(g) && !g.includes('\u20e3')) return null;
    if (!/\p{Extended_Pictographic}/u.test(g)) return null;
  }
  return parts;
}

export function toNotoCodepoint(grapheme: string): string {
  const cps: string[] = [];
  for (const ch of Array.from(grapheme)) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    const hex = cp.toString(16).toLowerCase();
    // Google Noto animated CDN strips variation selector fe0f
    if (hex === 'fe0f') continue;
    cps.push(hex);
  }
  return cps.join('_');
}

export function getNotoAnimatedEmojiUrl(grapheme: string): string | null {
  const cp = toNotoCodepoint(grapheme);
  if (!cp || !ANIMATED_NOTO_CODEPOINTS.has(cp) || failedAnimatedCodepoints.has(cp)) {
    return null;
  }
  return `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.webp`;
}

export function markAnimatedEmojiFailed(grapheme: string): void {
  const cp = toNotoCodepoint(grapheme);
  if (cp) failedAnimatedCodepoints.add(cp);
}
