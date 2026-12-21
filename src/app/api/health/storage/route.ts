import { NextResponse } from 'next/server';
import { isBlobConfigured } from '@/lib/storage/blob';
import { checkNeonHealth } from '@/lib/storage/neon-db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const neon = await checkNeonHealth();
  const blobConfigured = isBlobConfigured();

  let storageMode:
    | 'neon-postgres+vercel-blob'
    | 'neon-postgres'
    | 'local-disk+vercel-blob'
    | 'local-disk';

  if (neon.connected && blobConfigured) {
    storageMode = 'neon-postgres+vercel-blob';
  } else if (neon.connected) {
    storageMode = 'neon-postgres';
  } else if (blobConfigured) {
    storageMode = 'local-disk+vercel-blob';
  } else {
    storageMode = 'local-disk';
  }

  return NextResponse.json({
    neon,
    blob: {
      configured: blobConfigured,
    },
    rpc: {
      mainnetHeliusConfigured: Boolean(
        process.env.SOLANA_MAINNET_RPC_URL?.trim()
      ),
      devnetHeliusConfigured: Boolean(
        process.env.SOLANA_DEVNET_RPC_URL?.trim()
      ),
    },
    storageMode,
    timestamp: Date.now(),
  });
}
