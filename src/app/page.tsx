'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Rocket, ExternalLink, Activity, Layers, Lock } from 'lucide-react';
import type { PrintrTokenRecord } from '@/types/printr';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { TrendingCoverflow } from '@/components/home/TrendingCoverflow';
import { MarketplaceTable } from '@/components/home/MarketplaceTable';

const DBC_PROGRAM_ID = 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN';

function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function MarketplaceHomeContent() {
  const searchParams = useSearchParams();
  const { network, solPriceUsd, solPriceLoaded } = usePrintrNetwork();

  const [tokens, setTokens] = useState<PrintrTokenRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [paused, setPaused] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sync URL ?q= from global Navbar search
  useEffect(() => {
    const q = searchParams.get('q') ?? '';
    setSearchQuery(q);
  }, [searchParams]);

  const fetchPools = useCallback(async () => {
    try {
      const res = await fetch(`/api/pools?network=${encodeURIComponent(network)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as
        | { tokens?: PrintrTokenRecord[] }
        | PrintrTokenRecord[];
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data.tokens)
          ? data.tokens
          : [];
      setTokens(list);
    } catch {
      // Keep last known token list cleanly if API is still warming up
    } finally {
      setLoading(false);
    }
  }, [network]);

  useEffect(() => {
    setLoading(true);
    fetchPools();
  }, [fetchPools]);

  useEffect(() => {
    if (paused) return;
    const interval = window.setInterval(fetchPools, 12_000);
    return () => window.clearInterval(interval);
  }, [paused, fetchPools]);

  const stats = useMemo(() => {
    const totalLaunched = tokens.length;
    const onChainCount = tokens.filter((t) => t.isOnChain).length;
    const totalVolume24h = tokens.reduce((acc, t) => acc + (t.volume24hUsd || 0), 0);
    const graduatedCount = tokens.filter(
      (t) => t.isMigrated || t.curveProgressPct >= 100
    ).length;
    return {
      totalLaunched,
      onChainCount,
      totalVolume24h,
      graduatedCount,
    };
  }, [tokens]);

  const solscanCluster = network === 'devnet' ? '?cluster=devnet' : '';

  return (
    <div className="relative flex flex-col pb-12">
      {/* Ambient Magenta Radial Hero Glow */}
      <div
        aria-hidden="true"
        className="hero-magenta-glow pointer-events-none absolute -top-24 left-1/2 -z-10 h-[540px] w-[960px] max-w-full -translate-x-1/2 opacity-85 blur-2xl"
      />

      {/* 1. Iconic 3D Coverflow 🔥 NOW TRENDING */}
      <TrendingCoverflow tokens={tokens} loading={loading} />

      {/* 2. Hero CTA Strip */}
      <section className="mx-auto mt-6 w-full max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010]/90 px-6 py-6 sm:px-8 sm:py-7">
          {/* Subtle top CMY hairline */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#d1157a]/75 to-transparent" />

          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="inline-flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00ff94]/35 bg-[#00ff94]/10 px-2.5 py-0.5 text-[#00ff94]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#00ff94]" />
                  <span>SOLANA · {network === 'devnet' ? 'DEVNET' : 'MAINNET'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#04aef0]/35 bg-[#04aef0]/10 px-2.5 py-0.5 text-[#5fd4ff]">
                  <Layers className="h-3 w-3" />
                  <span>METEORA DBC → DAMM V2</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2b2b2b] bg-[#151515] px-2.5 py-0.5 text-[#dddddd]">
                  <span className="text-[#757575]">SOL</span>
                  <span className="font-semibold text-white">
                    {solPriceLoaded ? `$${solPriceUsd.toFixed(2)}` : '—'}
                  </span>
                </span>
              </div>

              <h2 className="font-monument text-lg sm:text-2xl font-bold uppercase tracking-tight text-white">
                Create tokens on Meteora Solana now
              </h2>

              <p className="max-w-2xl font-mono text-xs text-[#a6a6a6]">
                Configure custom bonding curves, Proof of Belief staking vaults,
                atomic Buyback &amp; Burn, Anti-Vamp 48h locks, and auto-graduation
                into locked Meteora DAMM v2 liquidity.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/pulse"
                className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#2b2b2b] bg-[#151515] px-5 font-mono text-xs font-semibold uppercase tracking-wider text-[#dddddd] transition-colors hover:border-[#3f3f3f] hover:bg-[#1f1f1f] hover:text-white"
              >
                <Activity className="h-4 w-4 text-[#00ff94]" />
                <span>[ LIVE PULSE ]</span>
              </Link>

              <Link href="/print" className="shimmer-conic-button h-12">
                <span className="shimmer-conic-button-inner px-6 font-monument text-xs font-bold uppercase tracking-wider">
                  <Rocket className="h-4 w-4 text-[#f8ec1d]" />
                  <span>LAUNCH TOKEN</span>
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Live Protocol Stats Bar */}
      <section className="mx-auto mt-4 w-full max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 font-mono">
          <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] px-4 py-3.5">
            <div className="text-[10px] uppercase tracking-wider text-[#757575]">
              TOTAL LAUNCHED
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-monument text-lg sm:text-xl font-bold text-[#f0f0f0]">
                {stats.totalLaunched.toLocaleString()}
              </span>
              {stats.onChainCount > 0 && (
                <span className="text-[10px] text-[#00ff94]">
                  +{stats.onChainCount} LIVE ON-CHAIN
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] px-4 py-3.5">
            <div className="text-[10px] uppercase tracking-wider text-[#757575]">
              24H VOLUME
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-monument text-lg sm:text-xl font-bold text-[#bafa77]">
                {formatCompactUsd(stats.totalVolume24h)}
              </span>
              <span className="text-[10px] text-[#757575]">DBC + DAMM V2</span>
            </div>
          </div>

          <a
            href={`https://solscan.io/account/${DBC_PROGRAM_ID}${solscanCluster}`}
            target="_blank"
            rel="noreferrer"
            className="group rounded-lg border border-[#2b2b2b] bg-[#101010] px-4 py-3.5 transition-colors hover:border-[#04aef0]/60 hover:bg-[#151515]"
          >
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#757575]">
              <span>METEORA DBC PROGRAM</span>
              <ExternalLink className="h-3 w-3 text-[#525252] group-hover:text-[#04aef0]" />
            </div>
            <div className="mt-1.5 text-sm font-semibold text-[#5fd4ff] truncate">
              {DBC_PROGRAM_ID.slice(0, 8)}...{DBC_PROGRAM_ID.slice(-6)}
            </div>
          </a>

          <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] px-4 py-3.5">
            <div className="text-[10px] uppercase tracking-wider text-[#757575]">
              GRADUATED TO DAMM V2
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-monument text-lg sm:text-xl font-bold text-[#f0f0f0]">
                {stats.graduatedCount}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-[#00ff94]">
                <Lock className="h-2.5 w-2.5" />
                <span>LOCKED LP</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Filterable High-Density Marketplace Table + Partners */}
      <MarketplaceTable
        tokens={tokens}
        loading={loading}
        paused={paused}
        onTogglePause={() => setPaused((p) => !p)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-[380px] w-full rounded-lg border border-[#2b2b2b] bg-[#101010] animate-pulse" />
          <div className="h-28 w-full rounded-lg border border-[#2b2b2b] bg-[#101010] animate-pulse" />
          <div className="h-96 w-full rounded-lg border border-[#2b2b2b] bg-[#101010] animate-pulse" />
        </div>
      }
    >
      <MarketplaceHomeContent />
    </Suspense>
  );
}
