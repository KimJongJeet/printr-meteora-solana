import { NextRequest, NextResponse } from 'next/server';
import { getPrintrDbAsync } from '@/lib/store/registry';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await getPrintrDbAsync();
  const record = db.metadata[id];

  if (!record) {
    return NextResponse.json({ error: 'Metadata not found.' }, { status: 404 });
  }

  return NextResponse.json(
    {
      name: record.name,
      symbol: record.symbol,
      description: record.description,
      image: record.image,
      external_url: record.external_url || 'https://printr.money',
      attributes: record.attributes,
      extensions: record.socials
        ? {
            website: record.socials.website,
            twitter: record.socials.twitter,
            telegram: record.socials.telegram,
            github: record.socials.github,
          }
        : undefined,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    }
  );
}
