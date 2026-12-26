/**
 * Global single-active media playback coordinator.
 * Prevents two videos (or a video and voice note) from playing simultaneously
 * anywhere across chat bubbles, inline players, drawers, or MediaLightbox.
 */

let installed = false;

export function pauseAllMedia(except?: HTMLMediaElement | null): void {
  if (typeof document === 'undefined') return;
  const elements = document.querySelectorAll('video, audio');
  elements.forEach((node) => {
    const el = node as HTMLMediaElement;
    if (except && el === except) return;
    try {
      if (!el.paused && !el.ended) {
        el.pause();
      }
    } catch {
      // ignore detached media elements
    }
  });
}

export function installSingleMediaEnforcer(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener(
    'play',
    (event) => {
      const target = event.target;
      if (target instanceof HTMLMediaElement) {
        pauseAllMedia(target);
      }
    },
    true, // capture phase because 'play' does not bubble!
  );
}
