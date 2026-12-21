import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  isBlobConfigured,
  uploadTokenAssetsToBlob,
} from '@/lib/storage/blob';
import {
  computeImageHash,
  getPrintrDbAsync,
  savePrintrDbAsync,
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

    // Upload image + Metaplex JSON to permanent Vercel Blob CDN when configured
    let uri = '';
    let finalImageUrl = image;
    let storage: 'vercel-blob' | 'api-fallback' = 'api-fallback';

    if (isBlobConfigured()) {
      try {
        const uploaded = await uploadTokenAssetsToBlob({
          id,
          name,
          symbol,
          description,
          image,
          socials: body.socials,
          attributes,
        });
        uri = uploaded.metadataUri;
        finalImageUrl = uploaded.imageUrl;
        storage = uploaded.storage;
      } catch (blobErr) {
        console.warn(
          '[printr/api/metadata] Vercel Blob upload failed, falling back to local metadata route:',
          blobErr instanceof Error ? blobErr.message : String(blobErr)
        );
      }
    }

    // Fallback to Metaplex-safe API route URI (< 200 bytes)
    if (!uri) {
      const origin = request.nextUrl.origin || 'http://localhost:3000';
      uri = `${origin}/api/metadata/${id}`;
      if (new TextEncoder().encode(uri).length >= 200) {
        uri = `/api/metadata/${id}`;
      }
    }

    const record: StoredMetadataRecord = {
      id,
      name,
      symbol,
      description,
      image: finalImageUrl || '',
      imageHash,
      external_url: body.socials?.website || 'https://printr.money',
      socials: body.socials,
      attributes,
      createdAt: Date.now(),
    };

    const db = await getPrintrDbAsync();
    db.metadata[id] = record;
    await savePrintrDbAsync(db);

    return NextResponse.json({
      id,
      uri,
      imageUrl: finalImageUrl,
      imageHash,
      storage,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to save token metadata.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
