import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { getSiteContentAsync, updateSiteContent } from '@/lib/contentStore';

const AUTH_COOKIE_NAME = 'muthu_admin_session';
const SESSION_TOKEN = 'muthu_secure_admin_token_2026';

export async function GET(req: NextRequest) {
  const isFresh = req.nextUrl.searchParams.get('fresh') === '1';

  try {
    const content = await getSiteContentAsync({ bypassCache: isFresh });
    const body = JSON.stringify(content);
    const etag = `"${crypto.createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;

    const cacheControl = isFresh
      ? 'no-store, no-cache, must-revalidate, max-age=0'
      : 'public, max-age=0, s-maxage=10, stale-while-revalidate=60';

    if (!isFresh && req.headers.get('if-none-match') === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': cacheControl,
        },
      });
    }

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ETag: etag,
        'Cache-Control': cacheControl,
      },
    });
  } catch (err) {
    console.error('GET /api/content error:', err);
    return NextResponse.json({ error: 'Failed to load content' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  // Check admin session
  const cookie = req.cookies.get(AUTH_COOKIE_NAME);
  if (cookie?.value !== SESSION_TOKEN) {
    return NextResponse.json({ ok: false, error: 'Unauthorized: Admin authentication required' }, { status: 401 });
  }

  try {
    const newContent = await req.json();
    const result = await updateSiteContent(newContent);

    if (result.ok) {
      // Revalidate all pages so the public site reflects edits instantly
      try {
        revalidatePath('/', 'layout');
        revalidatePath('/works', 'page');
        revalidatePath('/about', 'page');
        revalidatePath('/contact', 'page');
      } catch (revErr) {
        console.warn('Revalidation warning:', revErr);
      }

      return NextResponse.json({ ok: true, message: 'Content updated successfully' });
    } else {
      return NextResponse.json({ ok: false, error: result.error }, { status: 500 });
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update content';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
