import { head, put } from '@vercel/blob';
import type { TokenSocials } from '@/types/printr';

export interface UploadTokenAssetsInput {
  id: string;
  name: string;
  symbol: string;
  description: string;
  image?: string;
  socials?: TokenSocials;
  attributes?: Array<{ trait_type: string; value: string | number }>;
}

export interface UploadTokenAssetsResult {
  metadataUri: string;
  imageUrl: string;
  storage: 'vercel-blob';
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

const METAPLEX_MAX_URI_BYTES = 200;

/**
 * Checks whether Vercel Blob storage is configured in the current environment.
 */
export function isBlobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

/**
 * Parses a data:image/... URI (base64 or UTF-8/URL-encoded SVG) into a Buffer + MIME metadata.
 */
function parseImageDataUri(dataUri: string): {
  buffer: Buffer;
  mimeType: string;
  ext: string;
} | null {
  const match = dataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+)(;[^,]*)?,([\s\S]*)$/);
  if (!match) return null;

  const rawMime = match[1].toLowerCase();
  const params = (match[2] ?? '').toLowerCase();
  const payload = match[3] ?? '';

  const ext = MIME_TO_EXT[rawMime];
  if (!ext) return null;

  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

  const buffer = params.includes(';base64')
    ? Buffer.from(payload, 'base64')
    : Buffer.from(decodeURIComponent(payload), 'utf-8');

  if (buffer.length === 0) return null;

  return { buffer, mimeType, ext };
}

function inferImageMimeType(url: string): string {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const ext = pathname.split('.').pop() ?? '';
    return EXT_TO_MIME[ext] ?? 'image/png';
  } catch {
    return 'image/png';
  }
}

/**
 * Uploads token artwork (if supplied as a data:image/... URI) and Metaplex-standard JSON metadata
 * to permanent public Vercel Blob CDN URLs.
 */
export async function uploadTokenAssetsToBlob(
  input: UploadTokenAssetsInput
): Promise<UploadTokenAssetsResult> {
  if (!isBlobConfigured()) {
    throw new Error('Vercel Blob storage is not configured (missing BLOB_READ_WRITE_TOKEN).');
  }

  const safeId = input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'token';
  const rawImage = (input.image ?? '').trim();

  let imageUrl = rawImage;
  let imageMimeType = rawImage ? inferImageMimeType(rawImage) : 'image/png';

  if (rawImage.startsWith('data:image/')) {
    const parsed = parseImageDataUri(rawImage);
    if (!parsed) {
      throw new Error(
        'Unsupported image data URI format. Expected PNG, JPEG, GIF, WEBP, or SVG.'
      );
    }

    const imageBlob = await put(`tokens/${safeId}/image.${parsed.ext}`, parsed.buffer, {
      access: 'public',
      contentType: parsed.mimeType,
      addRandomSuffix: false,
      allowOverwrite: true,
    });

    imageUrl = imageBlob.url;
    imageMimeType = parsed.mimeType;
  }

  const externalUrl = input.socials?.website?.trim() || 'https://printr.money';

  const metadataJson = {
    name: input.name,
    symbol: input.symbol,
    description: input.description,
    image: imageUrl,
    external_url: externalUrl,
    attributes: input.attributes ?? [],
    extensions: input.socials
      ? {
          website: input.socials.website,
          twitter: input.socials.twitter,
          telegram: input.socials.telegram,
          github: input.socials.github,
        }
      : undefined,
    properties: {
      category: 'image',
      files: imageUrl
        ? [
            {
              uri: imageUrl,
              type: imageMimeType,
            },
          ]
        : [],
    },
  };

  const metaBlob = await put(
    `tokens/${safeId}/metadata.json`,
    JSON.stringify(metadataJson, null, 2),
    {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
    }
  );

  const uriBytes = new TextEncoder().encode(metaBlob.url).length;
  if (uriBytes > METAPLEX_MAX_URI_BYTES) {
    throw new Error(
      `Vercel Blob metadata URI exceeded Metaplex 200-byte limit (${uriBytes} bytes).`
    );
  }

  return {
    metadataUri: metaBlob.url,
    imageUrl,
    storage: 'vercel-blob',
  };
}

/**
 * Checks whether a Blob URL or pathname exists in the configured Vercel Blob store.
 */
export async function checkBlobExists(urlOrPathname: string): Promise<boolean> {
  if (!isBlobConfigured()) return false;
  try {
    const info = await head(urlOrPathname);
    return Boolean(info?.url);
  } catch {
    return false;
  }
}
