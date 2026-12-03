'use client';

const MAX_RAW_BYTES = 1.2 * 1024 * 1024; // 1.2 MB
const MAX_SAFE_UPLOAD_BYTES = 3.5 * 1024 * 1024; // Keep well below Netlify's 6MB Lambda limit
const MAX_DIMENSION = 2000;

async function compressImageFile(file: File): Promise<File> {
  if (
    typeof window === 'undefined' ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif' ||
    file.size <= MAX_RAW_BYTES
  ) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const scale = MAX_DIMENSION / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const encode = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let blob = await encode('image/webp', 0.86);
    if (!blob || blob.size === 0) {
      blob = await encode('image/jpeg', 0.86);
    }
    if (blob && blob.size > MAX_SAFE_UPLOAD_BYTES) {
      blob = (await encode('image/webp', 0.72)) || (await encode('image/jpeg', 0.72));
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.${ext}`, { type: blob.type });
  } catch {
    return file;
  }
}

export interface UploadResult {
  ok: boolean;
  url?: string;
  error?: string;
}

/**
 * Compresses oversized images client-side (keeping well under Netlify's 6MB limit)
 * and uploads via /api/upload with resilient error parsing.
 */
export async function uploadAdminImage(file: File): Promise<UploadResult> {
  try {
    const prepared = await compressImageFile(file);
    const formData = new FormData();
    formData.append('file', prepared);

    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });

    if (res.status === 413) {
      return { ok: false, error: 'Image is too large for upload (max 5 MB).' };
    }

    const data = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
    if (res.ok && data?.ok && data?.url) {
      return { ok: true, url: data.url };
    }

    return { ok: false, error: data?.error || `Upload failed (HTTP ${res.status})` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Network error during upload: ${err.message}` : 'Network error during upload',
    };
  }
}
