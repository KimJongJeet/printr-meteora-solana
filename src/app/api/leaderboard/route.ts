import { NextRequest, NextResponse } from 'next/server';
import { getPrintrDbAsync } from '@/lib/store/registry';
import { discoverLiveMeteoraPools } from '@/lib/solana/live-discovery';
import { getLiveSolPrice } from '@/lib/solana/sol-price';
import type { PrintrTokenRecord, SolanaNetwork } from '@/types/printr';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const rawNetwork = request.nextUrl.searchParams.get('network');
  const network: SolanaNetwork =
    rawNetwork === 'devnet' ? 'devnet' : 'mainnet-beta';

  const [db, solPrice] = await Promise.all([
    getPrintrDbAsync(),
    getLiveSolPrice(),
  ]);

  const livePools = await discoverLiveMeteoraPools(
    network,
    solPrice.solPriceUsd,
    24
  ).catch(() => []);

  // Merge real Printr-launched pools from Neon + live on-chain Meteora DBC pools (deduped by mint)
  const byMint = new Map<string, PrintrTokenRecord>();
  for (const t of db.tokens) {
    if (!t.isDemo && t.isOnChain && t.network === network) {
      byMint.set(t.mint, t);
    }
  }
  for (const live of livePools) {
    if (!live.isDemo) {
      const existing = byMint.get(live.mint);
      if (existing) {
        byMint.set(live.mint, {
          ...existing,
          priceUsd: live.priceUsd > 0 ? live.priceUsd : existing.priceUsd,
          marketCapUsd:
            live.marketCapUsd > 0 ? live.marketCapUsd : existing.marketCapUsd,
          volume24hUsd: Math.max(existing.volume24hUsd, live.volume24hUsd),
          txns24h: Math.max(existing.txns24h, live.txns24h),
          change24hPct:
            live.change24hPct !== 0 ? live.change24hPct : existing.change24hPct,
          curveProgressPct: live.curveProgressPct,
          isMigrated: live.isMigrated || existing.isMigrated,
        });
      } else {
        byMint.set(live.mint, live);
      }
    }
  }

  const allRealTokens = Array.from(byMint.values());

  const pointsLeaderboard = [...db.leaderboard]
    .sort((a, b) => b.points - a.points)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const topMarketCap = [...allRealTokens]
    .sort((a, b) => b.marketCapUsd - a.marketCapUsd)
    .slice(0, 15);

  const topVolume = [...allRealTokens]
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
