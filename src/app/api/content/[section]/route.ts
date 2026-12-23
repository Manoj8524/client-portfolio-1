import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import {
  ContentSectionKey,
  VALID_CONTENT_SECTIONS,
  getSiteContentSectionJson,
  updateSiteContentSection,
} from '@/lib/contentStore';

const AUTH_COOKIE_NAME = 'muthu_admin_session';
const SESSION_TOKEN = 'muthu_secure_admin_token_2026';

function parseSection(raw: string): ContentSectionKey | null {
  const normalized = raw.trim().toLowerCase() as ContentSectionKey;
  return VALID_CONTENT_SECTIONS.has(normalized) ? normalized : null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ section: string }> }
) {
  const { section: rawSection } = await context.params;
  const section = parseSection(rawSection);

  if (!section) {
    return NextResponse.json({ error: 'Invalid content section' }, { status: 400 });
  }

  const isFresh = req.nextUrl.searchParams.get('fresh') === '1';
  const category = req.nextUrl.searchParams.get('category') || undefined;

  try {
    const { json, etag } = await getSiteContentSectionJson(section, {
      bypassCache: isFresh,
      category,
    });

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

    return new NextResponse(json, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ETag: etag,
        'Cache-Control': cacheControl,
      },
    });
  } catch (err) {
    console.error(`GET /api/content/${section} error:`, err);
    return NextResponse.json({ error: 'Failed to load content section' }, { status: 500 });
  }
}

async function handleSectionUpdate(
  req: NextRequest,
  context: { params: Promise<{ section: string }> }
) {
  const cookie = req.cookies.get(AUTH_COOKIE_NAME);
  if (cookie?.value !== SESSION_TOKEN) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized: Admin authentication required' },
      { status: 401 }
    );
  }

  const { section: rawSection } = await context.params;
  const section = parseSection(rawSection);
  if (!section) {
    return NextResponse.json({ ok: false, error: 'Invalid content section' }, { status: 400 });
  }

  try {
    const body = await req.json();
    const result = await updateSiteContentSection(section, body);

    if (result.ok) {
      try {
        if (section === 'shell' || section === 'global') {
          revalidatePath('/', 'layout');
        } else if (section === 'home') {
          revalidatePath('/', 'page');
        } else if (section === 'works') {
          revalidatePath('/works', 'page');
          revalidatePath('/', 'page');
        } else if (section === 'about') {
          revalidatePath('/about', 'page');
        } else if (section === 'contact') {
          revalidatePath('/contact', 'page');
          revalidatePath('/', 'layout');
        }
      } catch (revErr) {
        console.warn('Revalidation warning:', revErr);
      }

      return NextResponse.json({
        ok: true,
        section,
        message: `Section "${section}" updated successfully`,
      });
    }

    return NextResponse.json({ ok: false, error: result.error }, { status: 500 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update section';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ section: string }> }
) {
  return handleSectionUpdate(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ section: string }> }
) {
  return handleSectionUpdate(req, context);
}
