import { NextResponse } from 'next/server';
import { getPrintrDbAsync } from '@/lib/store/registry';

export const dynamic = 'force-dynamic';

export async function GET() {
  const db = await getPrintrDbAsync();

  const pointsLeaderboard = [...db.leaderboard]
    .sort((a, b) => b.points - a.points)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const topMarketCap = [...db.tokens]
    .sort((a, b) => b.marketCapUsd - a.marketCapUsd)
    .slice(0, 15);

  const topVolume = [...db.tokens]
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
  });
}
