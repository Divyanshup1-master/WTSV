import { useEffect, useSyncExternalStore } from 'react';
import {
  getCachedThumb,
  getThumbCacheVersion,
  requestThumbForPath,
  subscribeThumbCache,
  type DataSource,
} from '../db';
import type { Manifest } from '../types';

/**
 * Reactively returns the cached 160px WebP data URI for a media path and
 * automatically fetches its exact `t_NNNN.json` pack via `thumb_index.json`
 * if that pack hasn't been synced into IndexedDB yet.
 */
export function useThumbUrl(
  mediaPath: string | null | undefined,
  manifest: Manifest | null,
  source: DataSource | null,
): string | undefined {
  const version = useSyncExternalStore(subscribeThumbCache, getThumbCacheVersion);
  void version;
  const cached = getCachedThumb(mediaPath);

  useEffect(() => {
    if (!cached && mediaPath && manifest && source) {
      requestThumbForPath(mediaPath, manifest, source);
    }
  }, [cached, mediaPath, manifest, source, version]);

  return cached;
}
