'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Pause,
  Play,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Search,
  ShieldCheck,
  ArrowUpRight,
  Sparkles,
  Rocket,
} from 'lucide-react';
import type { FeeSinkModel, PrintrTokenRecord } from '@/types/printr';
import { FeeModelBadge } from '@/components/brand/PrintrLogo';
import { formatCompactUsd, formatTokenPriceUsd } from '@/lib/format-price';

export type MarketplaceSortKey = 'txns' | 'mcap' | 'volume' | 'newest';
export type MarketplaceFilterKey =
  | 'all'
  | FeeSinkModel
  | 'graduated';

interface MarketplaceTableProps {
  tokens: PrintrTokenRecord[];
  loading: boolean;
  paused: boolean;
  onTogglePause: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
}

const FILTER_PILLS: { id: MarketplaceFilterKey; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'stake_pool', label: 'PoB Staking' },
  { id: 'buyback', label: 'Buyback & Burn' },
  { id: 'liquidity_pool', label: 'LP Compound' },
  { id: 'dev', label: 'Creator' },
  { id: 'graduated', label: 'Graduated' },
];

const SORT_OPTIONS: { value: MarketplaceSortKey; label: string }[] = [
  { value: 'txns', label: '🚀 TXNS' },
  { value: 'mcap', label: 'MARKET CAP' },
  { value: 'volume', label: '24H VOL' },
  { value: 'newest', label: 'NEWEST' },
];

const PARTNERS = [
  { name: 'METEORA', tag: 'LIQUIDITY PARTNER', accent: 'hover:border-[#04aef0]/60 hover:text-[#04aef0]' },
  { name: 'SOLANA', tag: 'SVM RUNTIME', accent: 'hover:border-[#00ff94]/60 hover:text-[#00ff94]' },
  { name: 'PHANTOM', tag: 'WALLET', accent: 'hover:border-[#ec6bff]/60 hover:text-[#ec6bff]' },
  { name: 'SOLFLARE', tag: 'WALLET', accent: 'hover:border-[#f8ec1d]/60 hover:text-[#f8ec1d]' },
  { name: 'PRINTR MCP', tag: 'AI AGENT SDK', accent: 'hover:border-[#d1157a]/60 hover:text-[#ff79be]' },
  { name: 'JUPITER', tag: 'ROUTING', accent: 'hover:border-[#bafa77]/60 hover:text-[#bafa77]' },
];

function formatUsd(value: number): string {
  return formatCompactUsd(value);
}

function formatPriceUsd(price: number): string {
  return formatTokenPriceUsd(price);
}

function TokenAvatar({ src, symbol }: { src: string; symbol: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#2b2b2b] bg-gradient-to-br from-[#04aef0]/30 via-[#d1157a]/30 to-[#191919] font-monument text-[10px] font-bold text-white">
        {symbol.slice(0, 3).toUpperCase()}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={symbol}
      onError={() => setFailed(true)}
      className="h-9 w-9 shrink-0 rounded-md border border-[#2b2b2b] bg-[#151515] object-cover"
    />
  );
}

export function MarketplaceTable({
  tokens,
  loading,
  paused,
  onTogglePause,
  searchQuery,
  onSearchChange,
}: MarketplaceTableProps) {
  const router = useRouter();
  const [sortBy, setSortBy] = useState<MarketplaceSortKey>('txns');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [activeFilter, setActiveFilter] = useState<MarketplaceFilterKey>('all');

  const filteredTokens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = tokens.filter((t) => {
      if (activeFilter === 'graduated') {
        if (!t.isMigrated && t.curveProgressPct < 100) return false;
      } else if (activeFilter !== 'all') {
        if (t.feeSink !== activeFilter) return false;
      }

      if (q) {
        const match =
          t.name.toLowerCase().includes(q) ||
          t.symbol.toLowerCase().includes(q) ||
          t.mint.toLowerCase().includes(q) ||
          t.poolAddress.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });

    const mult = sortDir === 'desc' ? -1 : 1;
    filtered.sort((a, b) => {
      let diff = 0;
      if (sortBy === 'txns') diff = a.txns24h - b.txns24h;
      else if (sortBy === 'mcap') diff = a.marketCapUsd - b.marketCapUsd;
      else if (sortBy === 'volume') diff = a.volume24hUsd - b.volume24hUsd;
      else if (sortBy === 'newest') diff = a.createdAt - b.createdAt;
      return diff * mult;
    });

    return filtered;
  }, [tokens, activeFilter, searchQuery, sortBy, sortDir]);

  return (
    <section className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6">
      {/* Wayback-Faithful Filter Bar */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Left Controls: Live Pause/Play + Sort Dropdown + Asc/Desc Toggle */}
        <div className="flex flex-wrap items-center gap-2 font-mono">
          {/* Square Live Stream Pause/Play Toggle */}
          <button
            type="button"
            onClick={onTogglePause}
            title={paused ? 'Resume live updates' : 'Pause live updates'}
            aria-label={paused ? 'Resume live updates' : 'Pause live updates'}
            className={`relative flex h-9 w-9 items-center justify-center rounded border transition-colors cursor-pointer ${
              paused
                ? 'border-[#eee20f]/50 bg-[#564a06]/40 text-[#fcf79c]'
                : 'border-[#2b2b2b] bg-[#151515] text-[#f0f0f0] hover:border-[#3f3f3f] hover:bg-[#1f1f1f]'
            }`}
          >
            {paused ? (
              <Play className="h-3.5 w-3.5" />
            ) : (
              <Pause className="h-3.5 w-3.5" />
            )}
            {!paused && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#00ff94] shadow-[0_0_6px_#00ff94]" />
            )}
          </button>

          {/* Sort Dropdown */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MarketplaceSortKey)}
            aria-label="Sort tokens"
            className="h-9 rounded border border-[#2b2b2b] bg-[#151515] px-3 text-xs font-mono uppercase text-[#f0f0f0] focus:border-[#04aef0] focus:outline-none cursor-pointer"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#101010]">
                {opt.label}
              </option>
            ))}
          </select>

          {/* Asc / Desc Toggle */}
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
            title={sortDir === 'desc' ? 'Descending order' : 'Ascending order'}
            aria-label="Toggle sort direction"
            className="flex h-9 w-9 items-center justify-center rounded border border-[#2b2b2b] bg-[#151515] text-[#bebebe] transition-colors hover:border-[#3f3f3f] hover:bg-[#1f1f1f] hover:text-white cursor-pointer"
          >
            {sortDir === 'desc' ? (
              <ArrowDownWideNarrow className="h-4 w-4" />
            ) : (
              <ArrowUpNarrowWide className="h-4 w-4" />
            )}
          </button>

          {/* Inline Search Sync */}
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#757575]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter ticker or mint..."
              className="h-9 w-full sm:w-48 rounded border border-[#2b2b2b] bg-[#151515] pl-8 pr-3 text-xs font-mono text-[#f0f0f0] placeholder:text-[#757575] focus:border-[#04aef0] focus:outline-none"
            />
          </div>
        </div>

        {/* Right Controls: Fee Model Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono">
          {FILTER_PILLS.map((pill) => {
            const isActive = activeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveFilter(pill.id)}
                className={`rounded border px-2.5 py-1.5 text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#04aef0]/70 bg-[#04aef0]/15 text-[#f0f0f0]'
                    : 'border-[#2b2b2b] bg-[#151515] text-[#757575] hover:border-[#3f3f3f] hover:text-[#dddddd]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* High-Density 60px Marketplace Table */}
      <div className="overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left font-mono">
            <thead>
              <tr className="border-b border-[#2b2b2b] bg-[#151515] text-[10px] uppercase tracking-wider text-[#757575]">
                <th className="py-3 pl-4 pr-3 font-medium">Token</th>
                <th className="px-3 py-3 font-medium">Fee Model</th>
                <th className="px-3 py-3 text-right font-medium">Price</th>
                <th className="px-3 py-3 text-right font-medium">24h %</th>
                <th className="px-3 py-3 text-right font-medium">Market Cap</th>
                <th className="px-3 py-3 text-right font-medium">24h Vol</th>
                <th className="px-3 py-3 font-medium">Curve Progress</th>
                <th className="px-3 py-3 text-right font-medium">Staked %</th>
                <th className="py-3 pl-3 pr-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f1f1f] text-xs">
              {loading && tokens.length === 0 ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="h-[60px]">
                    <td colSpan={9} className="px-4 py-3">
                      <div className="h-6 w-full rounded bg-[#191919] animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredTokens.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-14 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <p className="text-sm text-[#a6a6a6]">
                        No Solana tokens match your current filter.
                      </p>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilter('all');
                            onSearchChange('');
                          }}
                          className="rounded border border-[#2b2b2b] bg-[#191919] px-3 py-1.5 text-xs uppercase text-[#dddddd] hover:bg-[#1f1f1f] cursor-pointer"
                        >
                          Reset Filters
                        </button>
                        <Link
                          href="/print"
                          className="inline-flex items-center gap-1.5 rounded border border-[#04aef0]/50 bg-[#04aef0]/15 px-3 py-1.5 text-xs uppercase text-[#5fd4ff] hover:bg-[#04aef0]/25"
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          <span>Launch Token</span>
                        </Link>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTokens.map((token, idx) => {
                  const isPositive = token.change24hPct >= 0;
                  const progress = Math.min(100, Math.max(0, token.curveProgressPct));
                  const hasStaking =
                    token.feeSink === 'stake_pool' || token.stakedSupplyPct > 0;

                  return (
                    <tr
                      key={token.mint}
                      onClick={() => router.push(`/trade/${token.mint}`)}
                      className="group h-[60px] cursor-pointer transition-colors hover:bg-[#191919]"
                    >
                      {/* Token Identity */}
                      <td className="py-2 pl-4 pr-3">
                        <div className="flex items-center gap-3">
                          <span className="w-5 text-[11px] text-[#525252]">
                            {idx + 1}
                          </span>
                          <TokenAvatar src={token.image} symbol={token.symbol} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-[#f0f0f0] group-hover:text-white">
                                ${token.symbol}
                              </span>
                              {token.antiVampActive && (
                                <span title="Anti-Vamp 48h Lock Active">
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#00ff94]" />
                                </span>
                              )}
                              {token.isOnChain && (
                                <span className="rounded border border-[#00ff94]/35 bg-[#00ff94]/10 px-1 py-px text-[9px] uppercase text-[#00ff94]">
                                  LIVE
                                </span>
                              )}
                            </div>
                            <div className="max-w-[180px] truncate text-[11px] font-sans text-[#757575]">
                              {token.name}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Fee Model */}
                      <td className="px-3 py-2">
                        <FeeModelBadge model={token.feeSink} />
                      </td>

                      {/* Price */}
                      <td
                        className="px-3 py-2 text-right font-semibold text-[#f0f0f0] tabular-nums"
                        title={`$${token.priceUsd.toFixed(10).replace(/0+$/, '')}`}
                      >
                        {formatPriceUsd(token.priceUsd)}
                      </td>

                      {/* 24h % */}
                      <td
                        className={`px-3 py-2 text-right font-semibold ${
                          isPositive ? 'text-[#bafa77]' : 'text-[#fa7777]'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {token.change24hPct.toFixed(1)}%
                      </td>

                      {/* Market Cap */}
                      <td className="px-3 py-2 text-right font-semibold text-[#f0f0f0]">
                        {formatUsd(token.marketCapUsd)}
                      </td>

                      {/* 24h Vol */}
                      <td className="px-3 py-2 text-right text-[#bebebe]">
                        {formatUsd(token.volume24hUsd)}
                      </td>

                      {/* Curve Progress */}
                      <td className="px-3 py-2">
                        <div className="w-32">
                          <div className="mb-1 flex items-center justify-between text-[10px]">
                            <span
                              className={
                                token.isMigrated
                                  ? 'font-semibold text-[#00ff94]'
                                  : 'text-[#a6a6a6]'
                              }
                            >
                              {token.isMigrated
                                ? 'GRADUATED'
                                : `${progress.toFixed(0)}%`}
                            </span>
                            <span className="text-[#525252]">
                              {token.txns24h.toLocaleString()} tx
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1f1f1f]">
                            <div
                              className="shimmer-progress-gradient h-full rounded-full"
                              style={{ width: `${Math.max(4, progress)}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Staked % */}
                      <td className="px-3 py-2 text-right">
                        {hasStaking ? (
                          <span className="inline-flex items-center gap-1 text-[#5fd4ff]">
                            <Sparkles className="h-3 w-3" />
                            <span>{token.stakedSupplyPct.toFixed(1)}%</span>
                          </span>
                        ) : (
                          <span className="text-[#525252]">—</span>
                        )}
                      </td>

                      {/* Trade Action */}
                      <td className="py-2 pl-3 pr-4 text-right">
                        <Link
                          href={`/trade/${token.mint}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded border border-[#2b2b2b] bg-[#151515] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#f0f0f0] transition-all hover:border-[#04aef0] hover:bg-[#04aef0]/15 hover:text-white"
                        >
                          <span>TRADE</span>
                          <ArrowUpRight className="h-3 w-3 text-[#04aef0]" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PRINTR'S PARTNERS Monochrome / Hover-Glow Strip */}
      <div className="mt-14 border-t border-[#1f1f1f] pt-10">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-[#757575]">
            PRINTR&apos;S PARTNERS &amp; SOLANA INFRASTRUCTURE
          </h2>
          <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-wider text-[#525252]">
            NON-CUSTODIAL · PERMISSIONLESS · ON-CHAIN
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {PARTNERS.map((partner) => (
            <div
              key={partner.name}
              className={`group flex flex-col items-center justify-center rounded-lg border border-[#2b2b2b] bg-[#101010] px-4 py-5 text-center transition-all duration-200 hover:bg-[#151515] ${partner.accent}`}
            >
              <span className="font-monument text-xs sm:text-sm font-bold uppercase tracking-wider text-[#757575] transition-colors group-hover:text-current">
                {partner.name}
              </span>
              <span className="mt-1 font-mono text-[9px] uppercase tracking-widest text-[#525252] transition-colors group-hover:text-[#a6a6a6]">
                {partner.tag}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
