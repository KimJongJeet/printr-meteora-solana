'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { PrintrTokenRecord, SolanaNetwork } from '@/types/printr';
import { getExplorerUrl } from '@/lib/solana/constants';

export type HolderTag = 'pool' | 'creator' | 'vault' | 'holder';

export interface OnChainHolder {
  address: string;
  amount: number;
  pct: number;
  tag?: HolderTag;
}

interface HoldersPanelProps {
  token: PrintrTokenRecord;
  holders?: OnChainHolder[];
  network?: SolanaNetwork;
  loading?: boolean;
}

interface DisplayHolder {
  address: string;
  label: string;
  tag: HolderTag;
  amount: number;
  pct: number;
  usdValue: number;
}

const TAG_STYLES: Record<
  HolderTag,
  { badge: string; fill: string; stroke: string; text: string; defaultLabel: string }
> = {
  pool: {
    badge: 'bg-[#04aef0]/15 text-[#04aef0] border-[#04aef0]/40',
    fill: 'rgba(4, 174, 240, 0.22)',
    stroke: '#04aef0',
    text: '#04aef0',
    defaultLabel: 'METEORA POOL',
  },
  vault: {
    badge: 'bg-[#d1157a]/20 text-[#ec6bff] border-[#d1157a]/50',
    fill: 'rgba(209, 21, 122, 0.24)',
    stroke: '#e84393',
    text: '#ec6bff',
    defaultLabel: 'VAULT',
  },
  creator: {
    badge: 'bg-[#f8ec1d]/15 text-[#f8ec1d] border-[#f8ec1d]/40',
    fill: 'rgba(248, 236, 29, 0.20)',
    stroke: '#f8ec1d',
    text: '#f8ec1d',
    defaultLabel: 'CREATOR',
  },
  holder: {
    badge: 'bg-[#bafa77]/15 text-[#bafa77] border-[#bafa77]/30',
    fill: 'rgba(186, 250, 119, 0.16)',
    stroke: '#4ec217',
    text: '#bafa77',
    defaultLabel: 'SPL HOLDER',
  },
};

function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 5)}...${addr.slice(-4)}`;
}

function formatTokens(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  if (val >= 1) return val.toFixed(2);
  return val.toFixed(4);
}

function formatUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0.00';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

function getSolscanAccountUrl(address: string, network: SolanaNetwork): string {
  const cluster = network === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/account/${address}${cluster}`;
}

export function HoldersPanel({
  token,
  holders,
  network,
  loading = false,
}: HoldersPanelProps) {
  const activeNetwork: SolanaNetwork = network ?? token.network ?? 'mainnet-beta';
  const [hoveredAddr, setHoveredAddr] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  const normalizedHolders = useMemo<DisplayHolder[]>(() => {
    if (!holders || holders.length === 0) return [];
    return [...holders]
      .filter((h) => h && h.address && Number.isFinite(h.amount) && h.amount > 0)
      .map((h) => {
        const tag: HolderTag = h.tag ?? 'holder';
        const label =
          tag === 'pool'
            ? token.isMigrated
              ? 'METEORA DAMM V2 LP'
              : 'METEORA DBC CURVE'
            : TAG_STYLES[tag].defaultLabel;
        return {
          address: h.address,
          label,
          tag,
          amount: h.amount,
          pct: Number.isFinite(h.pct) ? Math.max(0, h.pct) : 0,
          usdValue: h.amount * Math.max(0, token.priceUsd || 0),
        };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [holders, token.isMigrated, token.priceUsd]);

  // Deterministic non-overlapping bubble positions inside 360x260 SVG
  const bubbles = useMemo(() => {
    const cx = 180;
    const cy = 130;
    const coords = [
      { x: 118, y: 128 },
      { x: 238, y: 92 },
      { x: 236, y: 174 },
      { x: 178, y: 58 },
      { x: 176, y: 204 },
      { x: 64, y: 62 },
      { x: 300, y: 132 },
      { x: 68, y: 196 },
      { x: 296, y: 56 },
      { x: 302, y: 206 },
    ];
    return normalizedHolders.slice(0, 10).map((h, i) => {
      const r = Math.max(14, Math.min(54, 12 + Math.sqrt(Math.max(0, h.pct)) * 5.8));
      const pos = coords[i] ?? { x: cx, y: cy };
      return { ...h, x: pos.x, y: pos.y, r };
    });
  }, [normalizedHolders]);

  const topNonPoolPct = normalizedHolders
    .filter((h) => h.tag !== 'pool' && h.tag !== 'vault')
    .slice(0, 10)
    .reduce((acc, h) => acc + h.pct, 0);

  const creatorPct = normalizedHolders
    .filter((h) => h.tag === 'creator')
    .reduce((acc, h) => acc + h.pct, 0);

  const concentrationRisk =
    topNonPoolPct > 50
      ? { label: 'HIGH CONCENTRATION', cls: 'bg-[#fa7777]/15 text-[#fa7777]' }
      : topNonPoolPct > 25
        ? { label: 'MODERATE DISTRIBUTION', cls: 'bg-[#f8ec1d]/15 text-[#f8ec1d]' }
        : { label: 'HEALTHY DISTRIBUTION', cls: 'bg-[#bafa77]/15 text-[#bafa77]' };

  const activeBubble =
    bubbles.find((b) => b.address === hoveredAddr) ?? bubbles[0] ?? null;

  const handleCopy = (addr: string) => {
    navigator.clipboard?.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1400);
  };

  if (loading || holders === undefined) {
    return (
      <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] py-14 px-4 flex flex-col items-center justify-center gap-2.5 font-mono text-xs text-[#a6a6a6]">
        <Loader2 className="w-5 h-5 animate-spin text-[#04aef0]" />
        <span>Loading on-chain SPL holders...</span>
      </div>
    );
  }

  if (normalizedHolders.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#2b2b2b] bg-[#101010] py-14 px-4 flex flex-col items-center justify-center gap-2 font-mono text-xs text-[#757575] text-center">
        <Users className="w-6 h-6 text-[#525252]" />
        <p className="text-[#bebebe] font-semibold">No holder accounts indexed yet</p>
        <p className="text-[11px] max-w-md">
          Largest SPL token accounts are queried live from Solana RPC (
          <code className="text-[#04aef0]">getTokenLargestAccounts</code>) on{' '}
          {activeNetwork.toUpperCase()}.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* On-Chain Distribution Signal Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2b2b2b] bg-[#151515] px-4 py-3 font-mono text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#bafa77]" />
          <span className="text-[#f0f0f0] font-semibold">
            LIVE ON-CHAIN SPL HOLDER SCAN
          </span>
          <span className={`px-2 py-0.5 rounded text-[10px] ${concentrationRisk.cls}`}>
            {concentrationRisk.label}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          <span className="text-[#757575]">
            INDEXED ACCOUNTS:{' '}
            <span className="text-[#f0f0f0]">{normalizedHolders.length}</span>
          </span>
          <span className="text-[#757575]">
            CREATOR:{' '}
            <span className="text-[#f8ec1d]">{creatorPct.toFixed(2)}%</span>
          </span>
          <span className="text-[#757575]">
            TOP WALLETS (EX-POOL):{' '}
            <span className="text-[#bafa77]">{topNonPoolPct.toFixed(1)}%</span>
          </span>
        </div>
      </div>

      {/* Split Layout: Real Bubble Map + Ranked Holders Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* SVG Holder Bubble Map */}
        <div className="xl:col-span-5 rounded-lg border border-[#2b2b2b] bg-[#101010] p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-xs font-semibold text-[#bebebe] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#04aef0]" />
              ON-CHAIN BUBBLE MAP (TOP {bubbles.length})
            </span>
            <span className="font-mono text-[10px] text-[#757575]">
              HOVER TO INSPECT
            </span>
          </div>

          <svg
            viewBox="0 0 360 260"
            className="w-full h-[240px] bg-[#0b0b0b] rounded border border-[#1f1f1f]"
          >
            {/* Subtle orbital guide rings */}
            <circle
              cx="180"
              cy="130"
              r="95"
              fill="none"
              stroke="#181818"
              strokeDasharray="3 3"
            />
            <circle
              cx="180"
              cy="130"
              r="50"
              fill="none"
              stroke="#181818"
              strokeDasharray="2 3"
            />

            {/* Connection lines from largest account to next top accounts */}
            {bubbles.length > 1 &&
              bubbles.slice(1, 6).map((b) => (
                <line
                  key={`link-${b.address}`}
                  x1={bubbles[0].x}
                  y1={bubbles[0].y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#222222"
                  strokeWidth="1"
                />
              ))}

            {bubbles.map((b) => {
              const st = TAG_STYLES[b.tag];
              const isSelected = activeBubble?.address === b.address;
              return (
                <g
                  key={b.address}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredAddr(b.address)}
                  onMouseLeave={() => setHoveredAddr(null)}
                >
                  <circle
                    cx={b.x}
                    cy={b.y}
                    r={b.r}
                    fill={st.fill}
                    stroke={st.stroke}
                    strokeWidth={isSelected ? 2.2 : 1.2}
                  />
                  <text
                    x={b.x}
                    y={b.y + 3}
                    textAnchor="middle"
                    fill="#f0f0f0"
                    fontSize={b.r > 26 ? '10' : '8.5'}
                    fontWeight="700"
                    fontFamily="var(--font-geist-mono), monospace"
                  >
                    {b.pct.toFixed(1)}%
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Active Bubble Readout + Legend */}
          <div className="mt-2.5 flex flex-col gap-2">
            {activeBubble && (
              <div className="rounded border border-[#2b2b2b] bg-[#151515] px-2.5 py-2 font-mono text-[11px] flex items-center justify-between gap-2">
                <div className="truncate">
                  <span className="text-[#f0f0f0] font-semibold">
                    {activeBubble.label}
                  </span>
                  <div className="text-[#757575] text-[10px]">
                    {shortAddr(activeBubble.address)}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[#f0f0f0] font-semibold">
                    {activeBubble.pct.toFixed(2)}%
                  </div>
                  <div className="text-[#a6a6a6] text-[10px]">
                    {formatTokens(activeBubble.amount)} ${token.symbol}
                  </div>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#757575]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#04aef0]" /> Curve/LP
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#e84393]" /> Vault
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#f8ec1d]" /> Creator
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#4ec217]" /> Holders
              </span>
            </div>
          </div>
        </div>

        {/* Ranked On-Chain Holders Table */}
        <div className="xl:col-span-7 rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-x-auto">
          <table className="w-full text-left font-mono text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#2b2b2b] bg-[#151515] text-[10px] text-[#757575] uppercase">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">ACCOUNT / TAG</th>
                <th className="py-2.5 px-3 text-right">BALANCE</th>
                <th className="py-2.5 px-3 text-right">VALUE</th>
                <th className="py-2.5 px-3 text-right w-36">% SUPPLY</th>
                <th className="py-2.5 px-3 text-right">LINKS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f1f1f]">
              {normalizedHolders.map((h, i) => {
                const st = TAG_STYLES[h.tag];
                return (
                  <tr
                    key={h.address}
                    onMouseEnter={() => setHoveredAddr(h.address)}
                    onMouseLeave={() => setHoveredAddr(null)}
                    className="hover:bg-[#191919] transition-colors"
                  >
                    <td className="py-2.5 px-3 text-[#757575]">{i + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(h.address)}
                          className="text-[#f0f0f0] hover:text-[#04aef0] flex items-center gap-1 cursor-pointer"
                          title="Copy account address"
                        >
                          {shortAddr(h.address)}
                          {copiedAddr === h.address ? (
                            <Check className="w-3 h-3 text-[#bafa77]" />
                          ) : (
                            <Copy className="w-3 h-3 text-[#525252]" />
                          )}
                        </button>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase ${st.badge}`}
                        >
                          {h.label}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#bebebe]">
                      {formatTokens(h.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#a6a6a6]">
                      {formatUsd(h.usdValue)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 rounded-full bg-[#1f1f1f] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, h.pct)}%`,
                              backgroundColor: st.stroke,
                            }}
                          />
                        </div>
                        <span className="text-[#f0f0f0] w-12 text-right">
                          {h.pct.toFixed(2)}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 text-[10px]">
                        <a
                          href={getSolscanAccountUrl(h.address, activeNetwork)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#04aef0] hover:underline"
                          title="View on Solscan"
                        >
                          Solscan
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <a
                          href={getExplorerUrl('address', h.address, activeNetwork)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#a6a6a6] hover:text-white hover:underline"
                          title="View on Solana Explorer"
                        >
                          Exp
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
