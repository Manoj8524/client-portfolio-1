import fs from 'fs';
import path from 'path';
import { getStore } from '@netlify/blobs';
import { supabaseAdmin } from './supabase';

const MEDIA_STORE_NAME = 'site-media';
const SAFE_KEY_REGEX = /^[a-zA-Z0-9._-]+$/;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'avif' === 'avif' ? 'image/avif' : 'image/avif',
};

export function sanitizeMediaFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .replace(/_+/g, '_');
}

export function isValidMediaKey(key: string): boolean {
  return Boolean(key && !key.includes('..') && SAFE_KEY_REGEX.test(key));
}

export function getMimeFromKey(key: string): string {
  const ext = key.split('.').pop()?.toLowerCase() || '';
  return EXT_TO_MIME[ext] || 'application/octet-stream';
}

export function getExtFromMime(mime: string): string {
  return MIME_TO_EXT[mime.toLowerCase()] || 'jpg';
}

export interface SaveMediaResult {
  url: string;
  cdn: 'supabase' | 'netlify-blobs' | 'local';
}

/**
 * Persists a binary image buffer to the best available storage backend:
 * 1. Supabase Storage ('portfolio-media')
 * 2. Netlify Blobs ('site-media') -> served via /api/media/<filename>
 * 3. Local filesystem ('public/uploads') -> served via /uploads/<filename>
 */
export async function saveMediaBuffer(
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<SaveMediaResult | null> {
  // 1. Supabase Storage
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Supabase storage timeout')), 8000)
      );
      const uploadPromise = supabaseAdmin.storage
        .from('portfolio-media')
        .upload(filename, buffer, {
          contentType: contentType || 'image/webp',
          upsert: true,
        });

      const { error: uploadError } = await Promise.race([uploadPromise, timeoutPromise]);

      if (!uploadError) {
        const { data: publicUrlData } = supabaseAdmin.storage
          .from('portfolio-media')
          .getPublicUrl(filename);

        if (publicUrlData?.publicUrl) {
          return { url: publicUrlData.publicUrl, cdn: 'supabase' };
        }
      } else {
        console.warn('Supabase upload warning:', uploadError.message);
      }
    } catch (sbErr) {
      console.warn('Supabase upload attempt failed, trying fallback:', sbErr);
    }
  }

  // 2. Netlify Blobs (serverless-safe binary storage)
  try {
    const store = getStore(MEDIA_STORE_NAME);
    const arrayBuf = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength
    ) as ArrayBuffer;
    await store.set(filename, arrayBuf, {
      metadata: { contentType: contentType || 'image/jpeg' },
    });
    return { url: `/api/media/${filename}`, cdn: 'netlify-blobs' };
  } catch {
    // Not running on Netlify or Blobs not configured locally
  }

  // 3. Local filesystem
  try {
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, filename);
    fs.writeFileSync(filePath, buffer);
    return { url: `/uploads/${filename}`, cdn: 'local' };
  } catch (fsErr) {
    console.warn('Local filesystem write unavailable:', fsErr);
  }

  return null;
}

/**
 * Reads a stored media asset from Netlify Blobs or local public/uploads.
 */
export async function readMediaBuffer(
  key: string
): Promise<{ data: Uint8Array; contentType: string } | null> {
  if (!isValidMediaKey(key)) return null;

  // 1. Netlify Blobs
  try {
    const store = getStore(MEDIA_STORE_NAME);
    const result = await store.getWithMetadata(key, { type: 'arrayBuffer' });
    if (result?.data) {
      const metaType =
        typeof result.metadata?.contentType === 'string'
          ? result.metadata.contentType
          : getMimeFromKey(key);
      return {
        data: new Uint8Array(result.data),
        contentType: metaType,
      };
    }
  } catch {
    // Fallback to local filesystem
  }

  // 2. Local filesystem
  try {
    const filePath = path.join(process.cwd(), 'public', 'uploads', key);
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      return {
        data: new Uint8Array(buf),
        contentType: getMimeFromKey(key),
      };
    }
  } catch {
    // Not found
  }

  return null;
}
