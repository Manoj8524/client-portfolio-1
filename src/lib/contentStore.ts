import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getStore } from '@netlify/blobs';
import defaultSiteContent from '@/data/siteContent.json';
import { supabaseAdmin } from './supabase';
import { resolveCardRatio } from './ratioUtils';
import { getExtFromMime, saveMediaBuffer } from './mediaStore';

export { resolveCardRatio };

export interface SiteSettings {
  brandName: string;
  statusPill: string;
  studioCoordinates: string;
  mapsUrl: string;
  studioEmail: string;
  studioPhone: string;
  copyright: string;
  socials: {
    instagram: string;
    behance: string;
    youtube: string;
    facebook: string;
    linkedin: string;
  };
}

export interface NavigationItem {
  label: string;
  href: string;
}

export interface HeroPosterItem {
  image: string;
  title: string;
}

export interface WorkProjectItem {
  id: string;
  title: string;
  category: string;
  year: string;
  image: string;
  gallery?: string[];
  director?: string;
  client?: string;
  awards?: string;
  featured?: boolean;
  aspectRatio?: string;
  objectPosition?: string;
}

export interface SiteContent {
  siteSettings: SiteSettings;
  navigation: {
    links: NavigationItem[];
    cta: {
      label: string;
      href: string;
    };
  };
  home: {
    hero: {
      avatar: string;
      bioHeading: string;
      badges: string[];
      posterAspectRatio?: string;
      ctaPrimary: { label: string; href: string };
      ctaSecondary: { label: string; href: string };
      posterColumns: {
        lane1: HeroPosterItem[];
        lane2: HeroPosterItem[];
        lane3: HeroPosterItem[];
        lane4: HeroPosterItem[];
        lane5: HeroPosterItem[];
      };
    };
    featuredWatch: {
      badge: string;
      title: string;
      description: string;
      image: string;
      cta: { label: string; href: string };
    };
    showcaseCards: Array<{
      tag: string;
      title: string;
      description: string;
      image: string;
      link: string;
    }>;
    splitShowcase?: {
      leftImage: string;
      leftLink: string;
      leftAlt?: string;
      rightImage: string;
      rightLink: string;
      rightAlt?: string;
    };
    disciplines: Array<{
      name: string;
      path: string;
      desc: string;
      slug: string;
    }>;
    brandsTicker: {
      title?: string;
      tag: string;
      image: string;
      imageHeight?: number;
      mobileHeight?: number;
      imageFit?: 'contain' | 'cover';
      opacity?: number;
      logos?: Array<{
        id: string;
        name: string;
        image: string;
        height?: number;
      }>;
    };
    zoomSection: {
      word1: string;
      word2: string;
      word3: string;
      subtitle?: string;
      backdropImage: string;
      cta: { label: string; href: string };
    };
  };
  about: {
    tag: string;
    headline: string;
    profileImage: string;
    storyParagraphs: string[];
    ctaPrimary?: { label: string; href: string };
    ctaSecondary?: { label: string; href: string };
    monolith?: {
      tag: string;
      title: string;
      location: string;
      estYear: string;
      pillars: Array<{
        title: string;
        desc: string;
      }>;
    };
    stats: Array<{ value: string; label: string; sub: string }>;
    journeyMilestonesHeading?: {
      tag: string;
      title: string;
    };
    journeyMilestones: Array<{
      year: string;
      title: string;
      role: string;
      desc: string;
    }>;
  };
  works: {
    heroTag?: string;
    title: string;
    subtitle: string;
    backgroundImage?: string;
    heroHeight?: number;
    heroHeightUnit?: 'vh' | 'px';
    heroOverlayOpacity?: number;
    gridAspectRatio?: string;
    categoryRatios?: Record<string, string>;
    categories: string[];
    projects: WorkProjectItem[];
  };
  contact: {
    tag: string;
    headline: string;
    subtitle: string;
    coordinatesTitle?: string;
    officeHours: string;
    formTitle?: string;
    formSubtitle?: string;
    formButtonText?: string;
    cards: {
      emailTitle: string;
      emailSubtitle: string;
      phoneTitle: string;
      phoneSubtitle: string;
      locationTitle: string;
      locationSubtitle: string;
    };
  };
  footer: {
    newsletterHeading: string;
    newsletterDesc: string;
    quickLinks: NavigationItem[];
  };
}

export interface ContactMessage {
  id: string;
  full_name: string;
  email_address: string;
  phone_number: string;
  message: string;
  created_at: string;
  status: 'unread' | 'read' | 'archived';
}

const CONTENT_FILE_PATH = path.join(process.cwd(), 'src', 'data', 'siteContent.json');
const MESSAGES_FILE_PATH = path.join(process.cwd(), 'src', 'data', 'contactMessages.json');
const CONTENT_CACHE_TTL_MS = 10_000;
const BASE64_IMAGE_REGEX = /^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/;

// In-memory cached copy + TTL + in-flight deduplication + O(1) section/category indexes
export type ContentSectionKey =
  | 'shell'
  | 'global'
  | 'home'
  | 'works'
  | 'about'
  | 'contact'
  | 'overview';

export const VALID_CONTENT_SECTIONS = new Set<ContentSectionKey>([
  'shell',
  'global',
  'home',
  'works',
  'about',
  'contact',
  'overview',
]);

interface CachedSectionEntry {
  json: string;
  etag: string;
  builtAt: number;
}

let cachedContent: SiteContent | null = null;
let cachedContentAt = 0;
let inFlightContentPromise: Promise<SiteContent> | null = null;
let supabaseUnreachableUntil = 0;
const sectionCache = new Map<string, CachedSectionEntry>();
let worksCategoryIndex = new Map<string, WorkProjectItem[]>();

function rebuildWorksIndex(content: SiteContent): void {
  const nextIndex = new Map<string, WorkProjectItem[]>();
  const projects = content.works?.projects || [];
  for (const proj of projects) {
    const key = (proj.category || 'UNCATEGORIZED').trim().toUpperCase();
    const list = nextIndex.get(key);
    if (list) {
      list.push(proj);
    } else {
      nextIndex.set(key, [proj]);
    }
  }
  worksCategoryIndex = nextIndex;
}

function setMemoryCache(content: SiteContent): SiteContent {
  cachedContent = content;
  cachedContentAt = Date.now();
  sectionCache.clear();
  rebuildWorksIndex(content);
  return content;
}

export function invalidateSiteContentCache(): void {
  cachedContent = null;
  cachedContentAt = 0;
  sectionCache.clear();
  worksCategoryIndex.clear();
}

/**
 * Recursively extracts large inline base64 data URLs into external media storage
 * (/api/media/..., Supabase, or /uploads/...) so siteContent JSON stays tiny (~35KB).
 */
async function externalizeBase64Images(
  node: unknown
): Promise<{ value: unknown; changed: boolean }> {
  if (typeof node === 'string') {
    if (node.startsWith('data:image/') && node.length > 2048) {
      const match = BASE64_IMAGE_REGEX.exec(node);
      if (match) {
        const mime = match[1];
        const b64 = match[2];
        const buffer = Buffer.from(b64, 'base64');
        const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);
        const ext = getExtFromMime(mime);
        const filename = `inline_${hash}.${ext}`;
        const saved = await saveMediaBuffer(filename, buffer, mime);
        if (saved) {
          return { value: saved.url, changed: true };
        }
      }
    }
    return { value: node, changed: false };
  }

  if (Array.isArray(node)) {
    let anyChanged = false;
    const out = await Promise.all(
      node.map(async (item) => {
        const res = await externalizeBase64Images(item);
        if (res.changed) anyChanged = true;
        return res.value;
      })
    );
    return { value: anyChanged ? out : node, changed: anyChanged };
  }

  if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    let anyChanged = false;
    const entries = await Promise.all(
      Object.entries(obj).map(async ([k, v]) => {
        const res = await externalizeBase64Images(v);
        if (res.changed) anyChanged = true;
        return [k, res.value] as const;
      })
    );
    if (!anyChanged) return { value: node, changed: false };
    return { value: Object.fromEntries(entries), changed: true };
  }

  return { value: node, changed: false };
}

function readFallbackContent(): SiteContent {
  try {
    if (fs.existsSync(CONTENT_FILE_PATH)) {
      const data = fs.readFileSync(CONTENT_FILE_PATH, 'utf-8');
      return setMemoryCache(JSON.parse(data) as SiteContent);
    }
  } catch (err) {
    console.error('Failed to read local fallback content:', err);
  }
  if (cachedContent) return cachedContent;
  return defaultSiteContent as unknown as SiteContent;
}

async function persistContentToStores(merged: SiteContent): Promise<void> {
  // 1. Save to Supabase DB (upsert into site_content) with timeout
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Supabase upsert timeout')), 15000)
      );
      const upsertPromise = supabaseAdmin
        .from('site_content')
        .upsert(
          {
            id: 'current',
            data: merged,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );

      const { error: dbError } = await Promise.race([upsertPromise, timeoutPromise]);
      if (dbError) {
        console.warn('Supabase update warning (check if table exists):', dbError.message);
      }
    } catch (sbErr) {
      console.warn('Supabase upsert failed/timed out:', sbErr);
    }
  }

  // 2. Save to Netlify Blobs (works automatically in Netlify production)
  try {
    const store = getStore('site-content');
    await store.setJSON('current', merged);
  } catch {
    // Not running on Netlify or Blobs not configured locally
  }

  // 3. Also persist locally to keep local JSON in sync
  try {
    const tempPath = `${CONTENT_FILE_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(merged, null, 2), 'utf-8');
    fs.renameSync(tempPath, CONTENT_FILE_PATH);
  } catch (fsErr) {
    console.warn('Local file sync warning:', fsErr);
  }
}

async function fetchSiteContentFromOrigin(): Promise<SiteContent> {
  let loaded: SiteContent | null = null;

  // 1. Try Supabase DB (skip temporarily if recently unreachable/ENOTFOUND)
  if (
    Date.now() > supabaseUnreachableUntil &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Supabase request timeout')), 2500)
      );
      const fetchPromise = supabaseAdmin
        .from('site_content')
        .select('data')
        .eq('id', 'current')
        .maybeSingle();

      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);

      if (!error && data?.data) {
        loaded = data.data as SiteContent;
      } else if (error) {
        supabaseUnreachableUntil = Date.now() + 5 * 60_000;
      }
    } catch (err) {
      supabaseUnreachableUntil = Date.now() + 5 * 60_000;
      console.warn('Supabase getSiteContentAsync warning, trying Netlify Blobs / local file:', err);
    }
  }

  // 2. Try Netlify Blobs
  if (!loaded) {
    try {
      const store = getStore('site-content');
      const blobTimeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Netlify Blobs timeout')), 2500)
      );
      const blobData = await Promise.race([
        store.get('current', { type: 'json' }) as Promise<SiteContent | null>,
        blobTimeout,
      ]);
      if (blobData) {
        loaded = blobData;
      }
    } catch {
      // Not running on Netlify or Blobs not configured locally
    }
  }

  if (!loaded) {
    return readFallbackContent();
  }

  // Auto-externalize any legacy inline base64 images so /api/content stays fast & small
  try {
    const cleaned = await externalizeBase64Images(loaded);
    if (cleaned.changed) {
      const migrated = cleaned.value as SiteContent;
      setMemoryCache(migrated);
      // Await persistence with a 4s cap so serverless lambdas don't freeze before saving slimmed JSON
      await Promise.race([
        persistContentToStores(migrated),
        new Promise<void>((resolve) => setTimeout(resolve, 4000)),
      ]);
      return migrated;
    }
  } catch (migrateErr) {
    console.warn('Base64 auto-externalization skipped:', migrateErr);
  }

  return setMemoryCache(loaded);
}

/**
 * Fetch dynamic site content with in-memory TTL cache and in-flight deduplication.
 */
export async function getSiteContentAsync(options?: { bypassCache?: boolean }): Promise<SiteContent> {
  const bypass = options?.bypassCache === true;

  if (!bypass && cachedContent && Date.now() - cachedContentAt < CONTENT_CACHE_TTL_MS) {
    return cachedContent;
  }

  if (!bypass && inFlightContentPromise) {
    return inFlightContentPromise;
  }

  const promise = fetchSiteContentFromOrigin().finally(() => {
    if (inFlightContentPromise === promise) {
      inFlightContentPromise = null;
    }
  });

  if (!bypass) {
    inFlightContentPromise = promise;
  }

  return promise;
}

/**
 * Synchronous accessor for SSR / initial renders with in-memory caching
 */
export function getSiteContent(): SiteContent {
  if (cachedContent) return cachedContent;
  return readFallbackContent();
}

/**
 * Update site content in Supabase DB, Netlify Blobs, and local file
 */
export async function updateSiteContent(newContent: Partial<SiteContent>): Promise<{ ok: boolean; error?: string }> {
  try {
    const current = await getSiteContentAsync({ bypassCache: true });
    const rawMerged: SiteContent = {
      ...current,
      ...newContent,
      siteSettings: { ...current.siteSettings, ...(newContent.siteSettings || {}) },
      navigation: { ...current.navigation, ...(newContent.navigation || {}) },
      home: { ...current.home, ...(newContent.home || {}) },
      about: { ...current.about, ...(newContent.about || {}) },
      works: {
        ...current.works,
        ...(newContent.works || {}),
        categoryRatios: {
          ...(current.works?.categoryRatios || {}),
          ...(newContent.works?.categoryRatios || {}),
        },
      },
      contact: { ...current.contact, ...(newContent.contact || {}) },
      footer: { ...current.footer, ...(newContent.footer || {}) },
    };

    const cleaned = await externalizeBase64Images(rawMerged);
    const merged = (cleaned.changed ? cleaned.value : rawMerged) as SiteContent;

    await persistContentToStores(merged);
    setMemoryCache(merged);
    return { ok: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update content';
    console.error('Error updating site content:', err);
    return { ok: false, error: message };
  }
}

function buildSectionPayload(
  content: SiteContent,
  section: ContentSectionKey,
  category?: string
): Record<string, unknown> {
  switch (section) {
    case 'shell':
      return {
        siteSettings: content.siteSettings,
        navigation: content.navigation,
        footer: content.footer,
        home: { disciplines: content.home?.disciplines || [] },
      };
    case 'global':
      return {
        siteSettings: content.siteSettings,
        navigation: content.navigation,
        footer: content.footer,
      };
    case 'home':
      return {
        home: content.home,
        works: content.works,
      };
    case 'works': {
      if (category && category.toUpperCase() !== 'ALL') {
        const normalized = category.trim().toUpperCase();
        const projects = worksCategoryIndex.get(normalized) || [];
        return {
          works: {
            ...content.works,
            projects,
          },
        };
      }
      return { works: content.works };
    }
    case 'about':
      return {
        about: content.about,
        siteSettings: content.siteSettings,
      };
    case 'contact':
      return {
        contact: content.contact,
        siteSettings: content.siteSettings,
      };
    case 'overview': {
      const posterCols = content.home?.hero?.posterColumns;
      const heroPosters = posterCols
        ? Object.values(posterCols).reduce((sum, col) => sum + (Array.isArray(col) ? col.length : 0), 0)
        : 0;
      return {
        siteSettings: {
          brandName: content.siteSettings?.brandName,
          statusPill: content.siteSettings?.statusPill,
        },
        counts: {
          worksProjects: content.works?.projects?.length || 0,
          categories: content.works?.categories?.length || 0,
          heroPosters,
          milestones: content.about?.journeyMilestones?.length || 0,
        },
      };
    }
  }
}

/**
 * O(1) cached section payload + ETag builder.
 */
export async function getSiteContentSectionJson(
  section: ContentSectionKey,
  options?: { bypassCache?: boolean; category?: string }
): Promise<{ json: string; etag: string }> {
  const bypass = options?.bypassCache === true;
  const catKey = options?.category ? options.category.trim().toUpperCase() : '';
  const cacheKey = `${section}:${catKey}`;

  if (!bypass) {
    const hit = sectionCache.get(cacheKey);
    if (hit && Date.now() - hit.builtAt < CONTENT_CACHE_TTL_MS) {
      return { json: hit.json, etag: hit.etag };
    }
  }

  const content = await getSiteContentAsync({ bypassCache: bypass });
  const payload = buildSectionPayload(content, section, options?.category);
  const json = JSON.stringify(payload);
  const etag = `"${crypto.createHash('sha1').update(json).digest('hex').slice(0, 16)}"`;

  sectionCache.set(cacheKey, { json, etag, builtAt: Date.now() });
  return { json, etag };
}

/**
 * Scoped section update so Admin saves only transmit & merge the edited section.
 */
export async function updateSiteContentSection(
  section: ContentSectionKey,
  payload: Partial<SiteContent>
): Promise<{ ok: boolean; error?: string }> {
  switch (section) {
    case 'global':
    case 'shell':
      return updateSiteContent({
        siteSettings: payload.siteSettings,
        navigation: payload.navigation,
        footer: payload.footer,
      });
    case 'home':
      return updateSiteContent({ home: payload.home });
    case 'works':
      return updateSiteContent({ works: payload.works });
    case 'about':
      return updateSiteContent({ about: payload.about });
    case 'contact':
      return updateSiteContent({
        contact: payload.contact,
        ...(payload.siteSettings ? { siteSettings: payload.siteSettings } : {}),
      });
    default:
      return updateSiteContent(payload);
  }
}

// ---------------------------------------------------------------------------
// CONTACT MESSAGES (SUPABASE + LOCAL BACKUP)
// ---------------------------------------------------------------------------

export async function getContactMessagesAsync(): Promise<ContactMessage[]> {
  try {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Supabase request timeout')), 2500)
      );
      const fetchPromise = supabaseAdmin
        .from('contact_messages')
        .select('*')
        .order('created_at', { ascending: false });

      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);

      if (!error && Array.isArray(data)) {
        return data as ContactMessage[];
      }
    }
  } catch (err) {
    console.warn('Supabase fetch messages error, using local fallback:', err);
  }

  return getContactMessages();
}

export function getContactMessages(): ContactMessage[] {
  try {
    if (fs.existsSync(MESSAGES_FILE_PATH)) {
      const data = fs.readFileSync(MESSAGES_FILE_PATH, 'utf-8');
      const messages = JSON.parse(data);
      return Array.isArray(messages) ? messages : [];
    }
  } catch (err) {
    console.error('Failed to read contact messages:', err);
  }
  return [];
}

export async function addContactMessage(entry: {
  full_name: string;
  email_address: string;
  phone_number: string;
  message: string;
}): Promise<ContactMessage> {
  const newMessage: ContactMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    full_name: entry.full_name.trim(),
    email_address: entry.email_address.trim(),
    phone_number: entry.phone_number.trim(),
    message: entry.message.trim(),
    created_at: new Date().toISOString(),
    status: 'unread',
  };

  // 1. Insert to Supabase DB
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const { error: dbErr } = await supabaseAdmin
        .from('contact_messages')
        .insert([newMessage]);

      if (dbErr) {
        console.warn('Supabase insert message warning:', dbErr.message);
      }
    } catch (sbErr) {
      console.warn('Supabase insert message error:', sbErr);
    }
  }

  // 2. Local fallback sync
  const current = getContactMessages();
  const updated = [newMessage, ...current];
  try {
    const tempPath = `${MESSAGES_FILE_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(updated, null, 2), 'utf-8');
    fs.renameSync(tempPath, MESSAGES_FILE_PATH);
  } catch (err) {
    console.error('Error saving local contact message:', err);
  }

  return newMessage;
}

export async function updateContactMessageStatus(id: string, status: 'unread' | 'read' | 'archived'): Promise<boolean> {
  // 1. Supabase update
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      await supabaseAdmin
        .from('contact_messages')
        .update({ status })
        .eq('id', id);
    } catch (sbErr) {
      console.warn('Supabase update status error:', sbErr);
    }
  }

  // 2. Local update
  const current = getContactMessages();
  const index = current.findIndex((m) => m.id === id);
  if (index !== -1) {
    current[index].status = status;
    try {
      const tempPath = `${MESSAGES_FILE_PATH}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(current, null, 2), 'utf-8');
      fs.renameSync(tempPath, MESSAGES_FILE_PATH);
    } catch (err) {
      console.error('Error updating local contact message status:', err);
    }
  }

  return true;
}

export async function deleteContactMessage(id: string): Promise<boolean> {
  // 1. Supabase delete
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      await supabaseAdmin
        .from('contact_messages')
        .delete()
        .eq('id', id);
    } catch (sbErr) {
      console.warn('Supabase delete message error:', sbErr);
    }
  }

  // 2. Local delete
  const current = getContactMessages();
  const filtered = current.filter((m) => m.id !== id);
  try {
    const tempPath = `${MESSAGES_FILE_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(filtered, null, 2), 'utf-8');
    fs.renameSync(tempPath, MESSAGES_FILE_PATH);
  } catch (err) {
    console.error('Error deleting local contact message:', err);
  }

  return true;
}
