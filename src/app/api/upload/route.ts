import { NextRequest, NextResponse } from 'next/server';
import { sanitizeMediaFilename, saveMediaBuffer } from '@/lib/mediaStore';

const AUTH_COOKIE_NAME = 'muthu_admin_session';
const SESSION_TOKEN = 'muthu_secure_admin_token_2026';

export async function POST(req: NextRequest) {
  // Verify admin authentication
  const cookie = req.cookies.get(AUTH_COOKIE_NAME);
  if (cookie?.value !== SESSION_TOKEN) {
    return NextResponse.json({ ok: false, error: 'Unauthorized: Admin authentication required' }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ ok: false, error: 'No file uploaded' }, { status: 400 });
    }

    if (file.size > 5.5 * 1024 * 1024) {
      return NextResponse.json(
        { ok: false, error: 'Image exceeds 5.5 MB serverless upload limit' },
        { status: 413 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const safeName = sanitizeMediaFilename(file.name || 'upload.jpg');
    const filename = `${Date.now()}_${safeName}`;

    // 1. Primary & Serverless: Supabase Storage -> Netlify Blobs -> Local disk
    const saved = await saveMediaBuffer(filename, buffer, file.type || 'image/jpeg');
    if (saved) {
      return NextResponse.json({
        ok: true,
        url: saved.url,
        cdn: saved.cdn,
      });
    }

    // 2. Fallback: Cloudinary (if configured)
    if (
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      const base64Data = `data:${file.type};base64,${buffer.toString('base64')}`;
      const uploadUrl = `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`;

      const uploadData = new FormData();
      uploadData.append('file', base64Data);
      uploadData.append('upload_preset', process.env.CLOUDINARY_UPLOAD_PRESET || 'unsigned_preset');
      uploadData.append('api_key', process.env.CLOUDINARY_API_KEY);

      const cloudRes = await fetch(uploadUrl, {
        method: 'POST',
        body: uploadData,
      });

      if (cloudRes.ok) {
        const cloudJson = (await cloudRes.json()) as { secure_url?: string };
        return NextResponse.json({
          ok: true,
          url: cloudJson.secure_url,
          cdn: 'cloudinary',
        });
      }
    }

    // 3. Last-resort Data URL fallback (only if all external & local stores failed)
    const mimeType = file.type || 'image/jpeg';
    const base64Data = `data:${mimeType};base64,${buffer.toString('base64')}`;

    return NextResponse.json({
      ok: true,
      url: base64Data,
      cdn: 'serverless-base64',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Upload failed';
    console.error('Upload handler error:', err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
