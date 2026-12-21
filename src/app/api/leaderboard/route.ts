import { NextRequest, NextResponse } from 'next/server';
import { getPrintrDbAsync } from '@/lib/store/registry';
import type { SolanaNetwork } from '@/types/printr';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const rawNetwork = request.nextUrl.searchParams.get('network');
  const network: SolanaNetwork =
    rawNetwork === 'devnet' ? 'devnet' : 'mainnet-beta';

  const db = await getPrintrDbAsync();

  // Strictly rank tokens launched on our Printr launchpad for the active network
  const printrTokens = db.tokens.filter(
    (t) => !t.isDemo && t.isOnChain && t.network === network
  );

  const pointsLeaderboard = [...db.leaderboard]
    .sort((a, b) => b.points - a.points)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const topMarketCap = [...printrTokens]
    .sort((a, b) => b.marketCapUsd - a.marketCapUsd)
    .slice(0, 15);

  const topVolume = [...printrTokens]
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, 15);

  const milestones = [...db.milestones].sort(
    (a, b) => b.distributedAt - a.distributedAt
  );

  return NextResponse.json({
    pointsLeaderboard,
    topMarketCap,
    topVolume,
    milestones,
    network,
  });
}
