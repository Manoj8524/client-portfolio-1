'use client';

import type { ContentSectionKey, SiteContent } from './contentStore';

const DEFAULT_MAX_AGE_MS = 10_000;
const CONTENT_UPDATED_EVENT = 'site-content-updated';

let clientCache: SiteContent | null = null;
let clientCacheAt = 0;
let inFlightFetch: Promise<SiteContent | null> | null = null;

const sectionClientCache = new Map<string, { data: Partial<SiteContent>; at: number }>();
const inFlightSectionFetches = new Map<string, Promise<Partial<SiteContent> | null>>();

export interface FetchSiteContentOptions {
  force?: boolean;
  maxAgeMs?: number;
}

/**
 * Shared, deduplicated client-side fetcher for scoped /api/content/[section].
 * Each page/component fetches only the tiny slice it needs (e.g. shell ~2KB, about ~3KB).
 */
export async function fetchContentSection(
  section: ContentSectionKey,
  options: FetchSiteContentOptions = {}
): Promise<Partial<SiteContent> | null> {
  const { force = false, maxAgeMs = DEFAULT_MAX_AGE_MS } = options;

  if (!force) {
    const cached = sectionClientCache.get(section);
    if (cached && Date.now() - cached.at < maxAgeMs) {
      return cached.data;
    }
    const inFlight = inFlightSectionFetches.get(section);
    if (inFlight) {
      return inFlight;
    }
  }

  const url = force ? `/api/content/${section}?fresh=1` : `/api/content/${section}`;
  const fetchOptions: RequestInit = force ? { cache: 'no-store' } : {};

  const request = fetch(url, fetchOptions)
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<SiteContent>;
      if (data && typeof data === 'object') {
        sectionClientCache.set(section, { data, at: Date.now() });
        return data;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      if (inFlightSectionFetches.get(section) === request) {
        inFlightSectionFetches.delete(section);
      }
    });

  if (!force) {
    inFlightSectionFetches.set(section, request);
  }

  return request;
}

/**
 * Shared, deduplicated client-side fetcher for full /api/content.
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
  sectionClientCache.clear();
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

export function subscribeSiteContent(onUpdate: (content: Partial<SiteContent>) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (event: Event) => {
    const custom = event as CustomEvent<SiteContent | undefined>;
    if (custom.detail && custom.detail.siteSettings) {
      onUpdate(custom.detail);
    } else {
      void fetchContentSection('shell', { force: true }).then((data) => {
        if (data) onUpdate(data);
      });
    }
  };

  window.addEventListener(CONTENT_UPDATED_EVENT, handler);
  return () => window.removeEventListener(CONTENT_UPDATED_EVENT, handler);
}
