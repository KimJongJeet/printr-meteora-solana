'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  Award,
  CheckCircle2,
  Flame,
  Medal,
  Rocket,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import type { LeaderboardEntry } from '@/types/printr';

interface MilestoneDropRecord {
  id: string;
  symbol: string;
  mint: string;
  mcapAchievedUsd: number;
  pointsDistributed: number;
  distributedAt: number;
  status: 'achieved' | 'active';
}

interface MilestoneCard {
  label: string;
  targetUsd: number;
  pointsReward: number;
  achievedCount: number;
  description?: string;
}

const DEFAULT_MILESTONES: MilestoneCard[] = [
  {
    label: '$69K',
    targetUsd: 69_000,
    pointsReward: 2_500,
    achievedCount: 4,
    description: 'Memecoin Profile Graduation Threshold (Meteora DAMM v2)',
  },
  {
    label: '$100K',
    targetUsd: 100_000,
    pointsReward: 5_000,
    achievedCount: 3,
    description: 'Growth Profile Graduation + Anti-Vamp Tier Velocity',
  },
  {
    label: '$250K',
    targetUsd: 250_000,
    pointsReward: 15_000,
    achievedCount: 2,
    description: 'Bluechip Post-Grad Momentum Drop to Traders & Stakers',
  },
  {
    label: '$1M',
    targetUsd: 1_000_000,
    pointsReward: 50_000,
    achievedCount: 1,
    description: 'Millionaire Printr Club — Creator & Believer Jackpot',
  },
];

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 5)}...${addr.slice(-4)}`;
}

function medalColor(rank: number): string | null {
  if (rank === 1) return '#edca07';
  if (rank === 2) return '#d9d9d9';
  if (rank === 3) return '#d19849';
  return null;
}

export default function LeaderboardPage() {
  const { publicKey } = useWallet();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [milestones, setMilestones] = useState<MilestoneCard[]>(DEFAULT_MILESTONES);
  const [milestoneDrops, setMilestoneDrops] = useState<MilestoneDropRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/leaderboard', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;

        if (Array.isArray(data.pointsLeaderboard)) {
          setEntries(data.pointsLeaderboard);
        }
        if (Array.isArray(data.milestones)) {
          setMilestoneDrops(data.milestones);
        }
        if (Array.isArray(data.topMarketCap)) {
          const tokens = data.topMarketCap as Array<{ marketCapUsd?: number }>;
          setMilestones(
            DEFAULT_MILESTONES.map((tier) => ({
              ...tier,
              achievedCount: tokens.filter(
                (t) => (t.marketCapUsd ?? 0) >= tier.targetUsd
              ).length,
            }))
          );
        }
      } catch {
        // Keep defaults
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const connectedAddr = publicKey?.toBase58();
  const totalPointsPool = entries.reduce((s, e) => s + e.points, 0);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f0f0f0] pb-16">
      {/* Season Campaign Hero Banner */}
      <div className="relative overflow-hidden border-b border-[#2b2b2b] hero-magenta-glow">
        <div className="max-w-[1520px] mx-auto px-4 sm:px-8 py-10 flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded border border-[#d1157a]/50 bg-[#d1157a]/15 font-mono text-[11px] text-[#ec6bff] mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                PRINTR SOLANA CAMPAIGN · LIVE POINTS TELEMETRY
              </div>
              <h1 className="font-monument text-2xl sm:text-4xl font-bold uppercase tracking-tight text-white">
                $PRINT POINTS LEADERBOARD
              </h1>
              <p className="font-mono text-xs sm:text-sm text-[#a6a6a6] mt-2 max-w-2xl">
                Earn <span className="text-[#f8ec1d] font-bold">$PRINT</span> ecosystem governance points by launching Meteora DBC curves, trading on Printr Pulse, locking Proof of Belief positions, and hitting MCAP milestones.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                href="/pulse"
                className="px-4 py-2.5 rounded-md border border-[#2b2b2b] bg-[#151515] hover:bg-[#1f1f1f] font-mono text-xs font-semibold text-[#f0f0f0] transition-colors"
              >
                TRADE ON PULSE
              </Link>
              <Link
                href="/print"
                className="shimmer-conic-button rounded-md"
              >
                <span className="shimmer-conic-button-inner px-4 py-2.5 font-mono text-xs font-bold uppercase text-white">
                  LAUNCH (+500 PTS)
                </span>
              </Link>
            </div>
          </div>

          {/* 3 Campaign Boost Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono">
            <div className="rounded-lg border border-[#04aef0]/40 bg-[#101010]/90 p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-md bg-[#04aef0]/15 border border-[#04aef0]/40 flex items-center justify-center text-[#04aef0] shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#f0f0f0]">
                    2x TRADING POINTS
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#04aef0]/20 text-[#04aef0]">
                    ACTIVE
                  </span>
                </div>
                <p className="text-xs text-[#a6a6a6] mt-1">
                  2 $PRINT pts per $1 traded across Meteora DBC bonding curves and graduated DAMM v2 pools.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-[#d1157a]/45 bg-[#101010]/90 p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-md bg-[#d1157a]/15 border border-[#d1157a]/45 flex items-center justify-center text-[#ec6bff] shrink-0">
                <Rocket className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#f0f0f0]">
                    10x LAUNCH POINTS
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#d1157a]/25 text-[#ec6bff]">
                    500 PTS / TOKEN
                  </span>
                </div>
                <p className="text-xs text-[#a6a6a6] mt-1">
                  Instant 500 $PRINT point bonus when you print a verifiable Meteora DBC token on Solana.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-[#f8ec1d]/40 bg-[#101010]/90 p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-md bg-[#f8ec1d]/15 border border-[#f8ec1d]/40 flex items-center justify-center text-[#f8ec1d] shrink-0">
                <Target className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#f0f0f0]">
                    MCAP MILESTONES
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#f8ec1d]/20 text-[#f8ec1d]">
                    UP TO 50K PTS
                  </span>
                </div>
                <p className="text-xs text-[#a6a6a6] mt-1">
                  Automatic point drops to creators &amp; Proof of Belief stakers as tokens cross $69K–$1M MC.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1520px] mx-auto px-4 sm:px-8 pt-8 flex flex-col gap-8">
        {/* MCAP Milestones Strip */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-monument text-sm uppercase tracking-wider text-[#bebebe] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#f8ec1d]" />
              MARKET CAP MILESTONE DROPS
            </h2>
            <span className="font-mono text-[11px] text-[#757575]">
              CREATOR + STAKER BONUS POOLS
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
            {milestones.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-[#2b2b2b] bg-[#101010] hover:border-[#3f3f3f] transition-colors p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-monument text-xl font-bold text-white">
                    {m.label}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#bafa77]/15 text-[#bafa77] text-[11px] font-bold">
                    +{m.pointsReward.toLocaleString()} PTS
                  </span>
                </div>
                <p className="text-[11px] text-[#a6a6a6] leading-relaxed">
                  {m.description}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-[#1f1f1f] text-[11px]">
                  <span className="text-[#757575] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#00ff94]" />
                    TOKENS HIT
                  </span>
                  <span className="text-[#f0f0f0] font-bold">
                    {m.achievedCount} QUALIFIED
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Ranked Traders Table */}
        <section className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2b2b2b] bg-[#151515] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-monument text-sm sm:text-base font-bold uppercase text-[#f0f0f0] flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#e84393]" />
                TOP BELIEVERS &amp; TRADERS
              </h2>
              <p className="font-mono text-[11px] text-[#757575] mt-0.5">
                Verified launches, swaps, burns, and Proof of Belief staking weight
              </p>
            </div>
            <div className="font-mono text-xs text-[#a6a6a6]">
              TOTAL DISTRIBUTED:{' '}
              <span className="text-[#f8ec1d] font-bold">
                {totalPointsPool.toLocaleString()} $PRINT PTS
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#2b2b2b] bg-[#131313] text-[10px] text-[#757575] uppercase">
                  <th className="py-3 px-4 w-16">RANK</th>
                  <th className="py-3 px-4">TRADER / WALLET</th>
                  <th className="py-3 px-4">BOOST</th>
                  <th className="py-3 px-4 text-right">LAUNCHED</th>
                  <th className="py-3 px-4 text-right">VOLUME TRADED</th>
                  <th className="py-3 px-4 text-right">PoB STAKED</th>
                  <th className="py-3 px-4 text-right">$PRINT POINTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f1f1f]">
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={7} className="py-4 px-4">
                        <div className="h-4 rounded bg-[#191919] w-full" />
                      </td>
                    </tr>
                  ))
                ) : entries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-[#757575]"
                    >
                      No leaderboard entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => {
                    const mc = medalColor(entry.rank);
                    const isMe = connectedAddr === entry.address;

                    return (
                      <tr
                        key={entry.address}
                        className={`transition-colors ${
                          isMe
                            ? 'bg-[#04aef0]/10 hover:bg-[#04aef0]/15'
                            : 'hover:bg-[#191919]'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <span
                            className="inline-flex items-center justify-center w-7 h-7 rounded font-bold border"
                            style={
                              mc
                                ? {
                                    color: mc,
                                    borderColor: `${mc}80`,
                                    backgroundColor: `${mc}18`,
                                  }
                                : {
                                    color: '#757575',
                                    borderColor: '#2b2b2b',
                                    backgroundColor: '#151515',
                                  }
                            }
                          >
                            {entry.rank <= 3 ? (
                              <Medal className="w-3.5 h-3.5" />
                            ) : (
                              entry.rank
                            )}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#f0f0f0]">
                              {entry.handle}
                            </span>
                            <span className="text-[#757575]">
                              {shortAddr(entry.address)}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded bg-[#04aef0]/20 text-[#04aef0] text-[10px]">
                                YOU
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded border border-[#d1157a]/40 bg-[#d1157a]/15 text-[#ec6bff] text-[10px] font-semibold">
                            {entry.multiplierLabel}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#bebebe]">
                          {entry.tokensLaunched}
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#04aef0]">
                          {formatCompactUsd(entry.volumeTradedUsd)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#bafa77]">
                          {formatCompactUsd(entry.stakedValueUsd)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-[#f8ec1d] text-sm">
                          {entry.points.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Points Airdrop History (from /api/leaderboard milestones) */}
        {milestoneDrops.length > 0 && (
          <section className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#2b2b2b] bg-[#151515] flex items-center justify-between">
              <h2 className="font-monument text-xs sm:text-sm font-bold uppercase text-[#f0f0f0]">
                POINTS AIRDROP HISTORY
              </h2>
              <span className="font-mono text-[10px] text-[#757575]">
                VERIFIED MCAP MILESTONE DISTRIBUTIONS
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#2b2b2b] bg-[#131313] text-[10px] text-[#757575] uppercase">
                    <th className="py-2.5 px-4">TICKER</th>
                    <th className="py-2.5 px-4 text-right">MCAP ACHIEVED</th>
                    <th className="py-2.5 px-4 text-right">POINTS DISTRIBUTED</th>
                    <th className="py-2.5 px-4">STATUS</th>
                    <th className="py-2.5 px-4 text-right">DISTRIBUTED DATE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f1f1f]">
                  {milestoneDrops.map((d) => (
                    <tr key={d.id} className="hover:bg-[#191919]">
                      <td className="py-2.5 px-4">
                        <Link
                          href={`/trade/${d.mint}`}
                          className="font-bold text-[#04aef0] hover:underline"
                        >
                          ${d.symbol}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#f0f0f0] font-semibold">
                        {formatCompactUsd(d.mcapAchievedUsd)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#f8ec1d] font-bold">
                        +{d.pointsDistributed.toLocaleString()} PTS
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            d.status === 'achieved'
                              ? 'bg-[#00ff94]/15 text-[#00ff94]'
                              : 'bg-[#04aef0]/15 text-[#04aef0]'
                          }`}
                        >
                          {d.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#757575]">
                        {new Date(d.distributedAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
