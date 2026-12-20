'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Flame, Medal, RefreshCw, TrendingUp, Trophy } from 'lucide-react';
import type { PrintrTokenRecord } from '@/types/printr';
import { AntiVampBadge, FeeModelBadge } from '@/components/brand/PrintrLogo';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

function getMedalStyle(rank: number): {
  color: string;
  bg: string;
  border: string;
} | null {
  if (rank === 1) {
    return {
      color: '#edca07',
      bg: 'rgba(237, 202, 7, 0.14)',
      border: 'rgba(237, 202, 7, 0.5)',
    };
  }
  if (rank === 2) {
    return {
      color: '#d9d9d9',
      bg: 'rgba(217, 217, 217, 0.12)',
      border: 'rgba(217, 217, 217, 0.45)',
    };
  }
  if (rank === 3) {
    return {
      color: '#d19849',
      bg: 'rgba(209, 152, 73, 0.14)',
      border: 'rgba(209, 152, 73, 0.45)',
    };
  }
  return null;
}

function RankingColumn({
  title,
  subtitle,
  icon,
  tokens,
  highlightMetric,
  loading,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  tokens: PrintrTokenRecord[];
  highlightMetric: 'mcap' | 'volume';
  loading: boolean;
}) {
  return (
    <section className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-hidden flex flex-col">
      {/* Column Header */}
      <div className="px-5 py-4 border-b border-[#2b2b2b] bg-[#151515] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {icon}
          <div>
            <h2 className="font-monument text-sm sm:text-base font-bold uppercase tracking-tight text-[#f0f0f0]">
              {title}
            </h2>
            <p className="font-mono text-[11px] text-[#757575] mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>
        <span className="font-mono text-[10px] px-2 py-1 rounded border border-[#2b2b2b] bg-[#101010] text-[#a6a6a6]">
          TOP {tokens.length}
        </span>
      </div>

      {/* Rows */}
      <div className="divide-y divide-[#1f1f1f]">
        {loading ? (
          Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="px-4 py-3.5 flex items-center justify-between gap-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded bg-[#1f1f1f]" />
                <div className="w-10 h-10 rounded bg-[#1f1f1f]" />
                <div className="space-y-1.5">
                  <div className="w-28 h-3.5 rounded bg-[#1f1f1f]" />
                  <div className="w-20 h-2.5 rounded bg-[#191919]" />
                </div>
              </div>
              <div className="w-20 h-4 rounded bg-[#1f1f1f]" />
            </div>
          ))
        ) : tokens.length === 0 ? (
          <div className="p-10 text-center font-mono text-xs text-[#757575]">
            No tokens indexed yet.{' '}
            <Link href="/print" className="text-[#04aef0] hover:underline">
              Launch the first token →
            </Link>
          </div>
        ) : (
          tokens.map((t, idx) => {
            const rank = idx + 1;
            const medal = getMedalStyle(rank);
            const isUp = t.change24hPct >= 0;

            return (
              <Link
                key={t.mint}
                href={`/trade/${t.mint}`}
                className="group px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#191919] transition-colors relative"
                style={
                  medal
                    ? {
                        borderLeft: `3px solid ${medal.color}`,
                      }
                    : undefined
                }
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* Rank / Medal */}
                  <div
                    className="w-7 h-7 rounded flex items-center justify-center font-mono text-xs font-bold shrink-0 border"
                    style={
                      medal
                        ? {
                            color: medal.color,
                            backgroundColor: medal.bg,
                            borderColor: medal.border,
                          }
                        : {
                            color: '#757575',
                            backgroundColor: '#151515',
                            borderColor: '#2b2b2b',
                          }
                    }
                  >
                    {rank <= 3 ? <Medal className="w-3.5 h-3.5" /> : rank}
                  </div>

                  {/* Artwork */}
                  <img
                    src={t.image}
                    alt={t.name}
                    className="w-10 h-10 rounded object-cover border border-[#2b2b2b] bg-[#151515] shrink-0"
                  />

                  {/* Identity & Badges */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-sm font-bold text-[#f0f0f0] group-hover:text-white truncate">
                        {t.name}
                      </span>
                      <span className="font-mono text-xs text-[#757575]">
                        ${t.symbol}
                      </span>
                      {t.isMigrated && (
                        <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[#00ff94]/15 text-[#00ff94] border border-[#00ff94]/35">
                          DAMM V2
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      <FeeModelBadge model={t.feeSink} compact />
                      {t.antiVampActive && (
                        <AntiVampBadge
                          active={t.antiVampActive}
                          expiresAt={t.antiVampExpiresAt}
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Metrics */}
                <div className="flex items-center gap-4 shrink-0 font-mono text-right">
                  <div>
                    <div
                      className={`text-sm font-bold ${
                        highlightMetric === 'mcap'
                          ? 'text-[#f0f0f0]'
                          : 'text-[#04aef0]'
                      }`}
                    >
                      {highlightMetric === 'mcap'
                        ? formatCompactUsd(t.marketCapUsd)
                        : formatCompactUsd(t.volume24hUsd)}
                    </div>
                    <div className="text-[11px] flex items-center justify-end gap-2 mt-0.5">
                      <span className="text-[#757575]">
                        {highlightMetric === 'mcap'
                          ? `VOL ${formatCompactUsd(t.volume24hUsd)}`
                          : `MC ${formatCompactUsd(t.marketCapUsd)}`}
                      </span>
                      <span className={isUp ? 'text-[#bafa77]' : 'text-[#fa7777]'}>
                        {isUp ? '+' : ''}
                        {t.change24hPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <span className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded border border-[#2b2b2b] bg-[#151515] text-[#757575] group-hover:text-[#f0f0f0] group-hover:border-[#04aef0]/50 transition-colors">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </section>
  );
}

export default function RankingsPage() {
  const { network } = usePrintrNetwork();
  const [topMarketCap, setTopMarketCap] = useState<PrintrTokenRecord[]>([]);
  const [topVolume, setTopVolume] = useState<PrintrTokenRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRankings = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/leaderboard', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.topMarketCap) && Array.isArray(data.topVolume)) {
          setTopMarketCap(data.topMarketCap);
          setTopVolume(data.topVolume);
          setLoading(false);
          return;
        }
      }
      // Fallback to /api/pools
      const poolRes = await fetch(`/api/pools?network=${network}`, {
        cache: 'no-store',
      });
      if (poolRes.ok) {
        const poolData = await poolRes.json();
        const list: PrintrTokenRecord[] = poolData.tokens ?? [];
        setTopMarketCap([...list].sort((a, b) => b.marketCapUsd - a.marketCapUsd));
        setTopVolume([...list].sort((a, b) => b.volume24hUsd - a.volume24hUsd));
      }
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRankings();
  }, [network]);

  const combinedMc = topMarketCap.reduce((s, t) => s + t.marketCapUsd, 0);
  const combinedVol = topVolume.reduce((s, t) => s + t.volume24hUsd, 0);
  const graduatedCount = topMarketCap.filter((t) => t.isMigrated).length;
  const antiVampCount = topMarketCap.filter((t) => t.antiVampActive).length;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f0f0f0] pb-16">
      {/* Hero Banner */}
      <div className="relative overflow-hidden border-b border-[#2b2b2b] hero-magenta-glow">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-8 py-10 flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-xs text-[#04aef0] uppercase tracking-widest mb-2 flex items-center gap-2">
                <Trophy className="w-3.5 h-3.5 text-[#edca07]" />
                SOLANA · METEORA DBC &amp; DAMM V2 LEADERBOARD
              </div>
              <h1 className="font-monument text-2xl sm:text-4xl font-bold uppercase tracking-tight text-white">
                MARKET RANKINGS
              </h1>
              <p className="font-mono text-xs sm:text-sm text-[#a6a6a6] mt-2 max-w-2xl">
                Real-time valuation and 24-hour trading velocity across Printr V2 bonding curves and graduated Meteora DAMM v2 liquidity pools.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadRankings}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#2b2b2b] bg-[#151515] hover:bg-[#1f1f1f] font-mono text-xs text-[#bebebe] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                REFRESH
              </button>
              <Link
                href="/print"
                className="shimmer-conic-button rounded-md"
              >
                <span className="shimmer-conic-button-inner px-4 py-2 font-mono text-xs font-bold uppercase text-white">
                  LAUNCH TOKEN
                </span>
              </Link>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 px-4 py-3">
              <div className="text-[10px] text-[#757575]">COMBINED MARKET CAP</div>
              <div className="text-lg font-bold text-[#edca07] mt-0.5">
                {formatCompactUsd(combinedMc)}
              </div>
            </div>
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 px-4 py-3">
              <div className="text-[10px] text-[#757575]">24H TRADING VOLUME</div>
              <div className="text-lg font-bold text-[#04aef0] mt-0.5">
                {formatCompactUsd(combinedVol)}
              </div>
            </div>
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 px-4 py-3">
              <div className="text-[10px] text-[#757575]">GRADUATED TO DAMM V2</div>
              <div className="text-lg font-bold text-[#00ff94] mt-0.5">
                {graduatedCount} POOLS
              </div>
            </div>
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 px-4 py-3">
              <div className="text-[10px] text-[#757575]">ANTI-VAMP PROTECTED</div>
              <div className="text-lg font-bold text-[#ec6bff] mt-0.5">
                {antiVampCount} LOCKED ($100K+ VOL)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dual Column Rankings Grid */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-8 pt-8 grid grid-cols-1 xl:grid-cols-2 gap-6">
        <RankingColumn
          title="HIGHEST MARKET CAP"
          subtitle="Ranked by live circulating market capitalization"
          icon={<TrendingUp className="w-5 h-5 text-[#edca07]" />}
          tokens={topMarketCap}
          highlightMetric="mcap"
          loading={loading}
        />
        <RankingColumn
          title="HIGHEST 24H VOLUME"
          subtitle="Ranked by 24-hour trading velocity across DBC & DAMM v2"
          icon={<Flame className="w-5 h-5 text-[#e84393]" />}
          tokens={topVolume}
          highlightMetric="volume"
          loading={loading}
        />
      </div>
    </div>
  );
}
