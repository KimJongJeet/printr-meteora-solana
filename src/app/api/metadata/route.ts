import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  computeImageHash,
  getPrintrDb,
  savePrintrDb,
  type StoredMetadataRecord,
} from '@/lib/store/registry';
import type { TokenSocials } from '@/types/printr';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      symbol?: string;
      description?: string;
      image?: string;
      socials?: TokenSocials;
      profileId?: string;
      feeSink?: string;
      quoteAsset?: string;
    };

    const name = (body.name ?? '').trim().slice(0, 32);
    const symbol = (body.symbol ?? '').trim().replace(/^\$/, '').toUpperCase().slice(0, 10);
    const description = (body.description ?? '').trim().slice(0, 255);
    const image = (body.image ?? '').trim();

    if (!name || !symbol) {
      return NextResponse.json(
        { error: 'Token name and symbol are required.' },
        { status: 400 }
      );
    }

    const id = crypto.randomBytes(5).toString('hex'); // 10 chars
    const imageHash = computeImageHash(image || `${name}:${symbol}`);

    const attributes: Array<{ trait_type: string; value: string | number }> = [
      { trait_type: 'Platform', value: 'Printr V2 (Solana)' },
      { trait_type: 'DEX Target', value: 'Meteora DAMM v2' },
    ];
    if (body.profileId) {
      attributes.push({ trait_type: 'Launch Profile', value: body.profileId });
    }
    if (body.feeSink) {
      attributes.push({ trait_type: 'Fee Model', value: body.feeSink });
    }
    if (body.quoteAsset) {
      attributes.push({ trait_type: 'Quote Asset', value: body.quoteAsset });
    }

    const record: StoredMetadataRecord = {
      id,
      name,
      symbol,
      description,
      image: image || '',
      imageHash,
      external_url: body.socials?.website || 'https://printr.money',
      socials: body.socials,
      attributes,
      createdAt: Date.now(),
    };

    const db = getPrintrDb();
    db.metadata[id] = record;
    savePrintrDb(db);

    // Build Metaplex-safe URI guaranteed strictly < 200 bytes
    const origin = request.nextUrl.origin || 'http://localhost:3000';
    let uri = `${origin}/api/metadata/${id}`;
    if (new TextEncoder().encode(uri).length >= 200) {
      uri = `/api/metadata/${id}`;
    }

    return NextResponse.json({
      id,
      uri,
      imageHash,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to save token metadata.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
