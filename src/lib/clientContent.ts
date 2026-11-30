'use client';

import type { SiteContent } from './contentStore';

const DEFAULT_MAX_AGE_MS = 10_000;
const CONTENT_UPDATED_EVENT = 'site-content-updated';

let clientCache: SiteContent | null = null;
let clientCacheAt = 0;
let inFlightFetch: Promise<SiteContent | null> | null = null;

export interface FetchSiteContentOptions {
  force?: boolean;
  maxAgeMs?: number;
}

/**
 * Shared, deduplicated client-side fetcher for /api/content.
 * Concurrent callers (Navbar, Footer, active page) share a single network request.
 */
export async function fetchSiteContent(
  options: FetchSiteContentOptions = {}
): Promise<SiteContent | null> {
  const { force = false, maxAgeMs = DEFAULT_MAX_AGE_MS } = options;

  if (!force && clientCache && Date.now() - clientCacheAt < maxAgeMs) {
    return clientCache;
  }

  if (!force && inFlightFetch) {
    return inFlightFetch;
  }

  const url = force ? '/api/content?fresh=1' : '/api/content';
  const fetchOptions: RequestInit = force ? { cache: 'no-store' } : {};

  const request = fetch(url, fetchOptions)
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as SiteContent;
      if (data && data.siteSettings) {
        clientCache = data;
        clientCacheAt = Date.now();
        return data;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      if (inFlightFetch === request) {
        inFlightFetch = null;
      }
    });

  if (!force) {
    inFlightFetch = request;
  }

  return request;
}

export function notifySiteContentUpdated(content?: SiteContent): void {
  if (content) {
    clientCache = content;
    clientCacheAt = Date.now();
  } else {
    clientCacheAt = 0;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CONTENT_UPDATED_EVENT, { detail: content }));
  }
}

export function subscribeSiteContent(onUpdate: (content: SiteContent) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (event: Event) => {
    const custom = event as CustomEvent<SiteContent | undefined>;
    if (custom.detail && custom.detail.siteSettings) {
      onUpdate(custom.detail);
    } else {
      void fetchSiteContent({ force: true }).then((data) => {
        if (data) onUpdate(data);
      });
    }
  };

  window.addEventListener(CONTENT_UPDATED_EVENT, handler);
  return () => window.removeEventListener(CONTENT_UPDATED_EVENT, handler);
}
