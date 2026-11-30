import { NextRequest, NextResponse } from 'next/server';
import { isValidMediaKey, readMediaBuffer } from '@/lib/mediaStore';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ key: string }> }
) {
  const { key } = await context.params;

  if (!isValidMediaKey(key)) {
    return NextResponse.json({ error: 'Invalid media key' }, { status: 400 });
  }

  try {
    const asset = await readMediaBuffer(key);
    if (!asset) {
      return NextResponse.json({ error: 'Media not found' }, { status: 404 });
    }

    return new NextResponse(Buffer.from(asset.data), {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('GET /api/media error:', err);
    return NextResponse.json({ error: 'Failed to load media' }, { status: 500 });
  }
}
