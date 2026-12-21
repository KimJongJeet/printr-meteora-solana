'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Rocket,
  Search,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import type { FeeSinkModel, PrintrTokenRecord } from '@/types/printr';
import { AntiVampBadge, FeeModelBadge } from '@/components/brand/PrintrLogo';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { getQuoteDecimals } from '@/lib/solana/constants';
import { buildDbcSwapTx, quoteDbcSwap } from '@/lib/solana/trade';

const FEE_FILTERS: { id: 'all' | FeeSinkModel; label: string }[] = [
  { id: 'all', label: 'All Models' },
  { id: 'stake_pool', label: 'PoB Staking' },
  { id: 'buyback', label: 'Buyback & Burn' },
  { id: 'liquidity_pool', label: 'LP Compound' },
  { id: 'dev', label: 'Creator' },
  { id: 'none', label: '0% Fee' },
];

const QUICK_BUY_PRESETS = [0.1, 0.25, 0.5, 1];

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

function formatAge(createdAt: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - createdAt) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

function shortAddr(addr: string): string {
  if (addr.length <= 10) return addr;
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

function CircularProgressAvatar({
  src,
  alt,
  pct,
  graduated,
}: {
  src: string;
  alt: string;
  pct: number;
  graduated: boolean;
}) {
  const r = 30;
  const circ = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, pct));
  const dashOffset = circ * (1 - clamped / 100);

  return (
    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
      <svg className="absolute inset-0 w-16 h-16 -rotate-90" viewBox="0 0 68 68">
        <defs>
          <linearGradient id="pulseRingCmy" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#04aef0" />
            <stop offset="50%" stopColor="#d1157a" />
            <stop offset="100%" stopColor="#f8ec1d" />
          </linearGradient>
        </defs>
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke="#222222"
          strokeWidth="3"
        />
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke={graduated ? '#00ff94' : 'url(#pulseRingCmy)'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <img
        src={src}
        alt={alt}
        className="w-[52px] h-[52px] rounded-full object-cover bg-[#151515] border border-[#2b2b2b]"
      />
    </div>
  );
}

interface PulseCardProps {
  token: PrintrTokenRecord;
  quickBuyAmount: number;
  buyingMint: string | null;
  flashedMint: string | null;
  onQuickBuy: (token: PrintrTokenRecord) => void;
}

function PulseCard({
  token,
  quickBuyAmount,
  buyingMint,
  flashedMint,
  onQuickBuy,
}: PulseCardProps) {
  const isBuying = buyingMint === token.mint;
  const isFlashed = flashedMint === token.mint;

  return (
    <div
      className={`min-h-[100px] rounded-md border border-[#2b2b2b] bg-[#151515] hover:border-[#3f3f3f] transition-colors flex overflow-hidden ${
        isFlashed ? 'new-trade-row-buy' : ''
      }`}
    >
      {/* Left + Center Content */}
      <div className="flex-1 min-w-0 p-2.5 flex items-center gap-2.5">
        <Link href={`/trade/${token.mint}`} className="shrink-0">
          <CircularProgressAvatar
            src={token.image}
            alt={token.name}
            pct={token.curveProgressPct}
            graduated={token.isMigrated}
          />
        </Link>

        <div className="min-w-0 flex-1 flex flex-col justify-between gap-1">
          {/* Row 1: Name, $SYMBOL, Age */}
          <div className="flex items-center justify-between gap-1.5">
            <Link
              href={`/trade/${token.mint}`}
              className="flex items-center gap-1.5 min-w-0 group"
            >
              <span className="font-mono text-xs font-bold text-[#f0f0f0] group-hover:text-[#04aef0] truncate">
                {token.name}
              </span>
              <span className="font-mono text-[11px] text-[#757575] shrink-0">
                ${token.symbol}
              </span>
            </Link>
            <span className="font-mono text-[10px] text-[#757575] shrink-0">
              {formatAge(token.createdAt)}
            </span>
          </div>

          {/* Row 2: Badges */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <FeeModelBadge model={token.feeSink} compact />
            {token.antiVampActive && (
              <AntiVampBadge
                active={token.antiVampActive}
                expiresAt={token.antiVampExpiresAt}
              />
            )}
            {token.isOnChain && (
              <span className="font-mono text-[9px] px-1 py-0.5 rounded bg-[#00ff94]/15 text-[#00ff94] border border-[#00ff94]/30">
                {token.isMigrated ? 'LOCKED LP' : 'BONDING CURVE'}
              </span>
            )}
          </div>

          {/* Row 3: Compact Metrics */}
          <div className="flex items-center gap-3 font-mono text-[10px] text-[#a6a6a6]">
            <span>
              MC{' '}
              <strong className="text-[#f0f0f0]">
                {formatCompactUsd(token.marketCapUsd)}
              </strong>
            </span>
            <span>
              V{' '}
              <strong className="text-[#04aef0]">
                {formatCompactUsd(token.volume24hUsd)}
              </strong>
            </span>
            <span>
              <strong
                className={
                  token.isMigrated
                    ? 'text-[#00ff94]'
                    : token.curveProgressPct >= 80
                      ? 'text-[#f8ec1d]'
                      : 'text-[#ec6bff]'
                }
              >
                {token.isMigrated
                  ? 'GRADUATED'
                  : `${token.curveProgressPct.toFixed(0)}%`}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Stacked Right-Side 2-Button Action Strip */}
      <div className="w-[88px] shrink-0 border-l border-[#2b2b2b] flex flex-col font-mono text-[10px] font-bold">
        <button
          type="button"
          disabled={isBuying}
          onClick={() => onQuickBuy(token)}
          className={`flex-1 border-b border-[#2b2b2b] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer disabled:opacity-50 ${
            token.isMigrated
              ? 'bg-[#00ff94]/12 hover:bg-[#00ff94]/25 text-[#00ff94]'
              : 'bg-[#bafa77]/15 hover:bg-[#bafa77]/30 text-[#bafa77]'
          }`}
          title={
            token.isMigrated
              ? `Graduated to locked DEX pool — open $${token.symbol} terminal`
              : `On-chain Quick Buy ${quickBuyAmount} ${token.quoteAsset}`
          }
        >
          {isBuying ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : token.isMigrated ? (
            <>
              <span className="inline-flex items-center gap-0.5">
                <Rocket className="w-3 h-3" />
                LOCKED LP
              </span>
              <span className="text-[9px] text-[#f0f0f0]/80">JUPITER</span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-0.5">
                <Zap className="w-3 h-3" />
                BUY
              </span>
              <span className="text-[9px] text-[#f0f0f0]/80">
                {quickBuyAmount} {token.quoteAsset}
              </span>
            </>
          )}
        </button>

        <Link
          href={`/trade/${token.mint}`}
          className="flex-1 bg-[#101010] hover:bg-[#1f1f1f] text-[#bebebe] hover:text-[#f0f0f0] flex items-center justify-center gap-1 transition-colors"
        >
          <span>TRADE</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}

export default function PulsePage() {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { network, solPriceUsd } = usePrintrNetwork();
  const solPriceRef = useRef(solPriceUsd);
  solPriceRef.current = solPriceUsd;

  const [tokens, setTokens] = useState<PrintrTokenRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [liveRefresh, setLiveRefresh] = useState(true);

  const [quickBuyStr, setQuickBuyStr] = useState('0.25');
  const [feeFilter, setFeeFilter] = useState<'all' | FeeSinkModel>('all');
  const [colSearch, setColSearch] = useState({
    new: '',
    almost: '',
    graduated: '',
  });

  const [buyingMint, setBuyingMint] = useState<string | null>(null);
  const [flashedMint, setFlashedMint] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const quickBuyAmt = Math.max(0.01, Number(quickBuyStr) || 0.25);

  const loadPools = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(
          `/api/pools?network=${network}&sort=newest&solPriceUsd=${solPriceRef.current}`,
          {
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.tokens)) {
          setTokens(data.tokens);
        }
      } catch {
        // ignore transient network glitches
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [network]
  );

  useEffect(() => {
    loadPools(false);
  }, [loadPools]);

  useEffect(() => {
    if (!liveRefresh) return;
    const id = window.setInterval(() => loadPools(true), 12_000);
    return () => window.clearInterval(id);
  }, [liveRefresh, loadPools]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const handleQuickBuy = async (token: PrintrTokenRecord) => {
    // Already-graduated DAMM v2 tokens route to the trading terminal
    if (token.isMigrated) {
      router.push(`/trade/${token.mint}`);
      return;
    }

    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }

    setBuyingMint(token.mint);
    try {
      const quoteDecimals = getQuoteDecimals(token.quoteAsset);
      const q = await quoteDbcSwap({
        connection,
        poolAddress: token.poolAddress,
        amountIn: quickBuyAmt,
        swapBaseForQuote: false,
        slippageBps: 200,
        quoteDecimals,
        baseDecimals: 6,
      });
      const tx = await buildDbcSwapTx({
        connection,
        poolAddress: token.poolAddress,
        owner: publicKey,
        amountIn: q.amountInRaw,
        minimumAmountOut: q.minimumAmountOutRaw,
        swapBaseForQuote: false,
      });
      const sig = await sendTransaction(tx, connection);
      const latest = await connection.getLatestBlockhash('confirmed');
      await connection.confirmTransaction(
        { signature: sig, ...latest },
        'confirmed'
      );
      await fetch(`/api/pools/${token.mint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'trade',
          side: 'buy',
          amountQuote: q.amountInUi,
          amountToken: q.amountOutUi,
          trader: publicKey.toBase58(),
          signature: sig,
          solPriceUsd,
          network,
        }),
      });
      showToast(
        'ok',
        `On-chain Quick Buy filled: ${quickBuyAmt} ${token.quoteAsset} → $${token.symbol}!`
      );

      setFlashedMint(token.mint);
      setTimeout(() => setFlashedMint(null), 2200);
      loadPools(true);
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : 'On-chain Quick Buy failed'
      );
    } finally {
      setBuyingMint(null);
    }
  };

  const columns = useMemo(() => {
    const byModel =
      feeFilter === 'all'
        ? tokens
        : tokens.filter((t) => t.feeSink === feeFilter);

    const matchSearch = (t: PrintrTokenRecord, q: string) => {
      if (!q.trim()) return true;
      const needle = q.trim().toLowerCase();
      return (
        t.name.toLowerCase().includes(needle) ||
        t.symbol.toLowerCase().includes(needle) ||
        t.mint.toLowerCase().includes(needle)
      );
    };

    const newlyCreated = byModel
      .filter((t) => !t.isMigrated && t.curveProgressPct < 75)
      .filter((t) => matchSearch(t, colSearch.new))
      .sort((a, b) => b.createdAt - a.createdAt);

    const almostGraduated = byModel
      .filter((t) => !t.isMigrated && t.curveProgressPct >= 75)
      .filter((t) => matchSearch(t, colSearch.almost))
      .sort((a, b) => b.curveProgressPct - a.curveProgressPct);

    const graduated = byModel
      .filter((t) => t.isMigrated)
      .filter((t) => matchSearch(t, colSearch.graduated))
      .sort((a, b) => b.marketCapUsd - a.marketCapUsd);

    return { newlyCreated, almostGraduated, graduated };
  }, [tokens, feeFilter, colSearch]);

  return (
    <div className="bg-[#0a0a0a] text-[#f0f0f0] lg:h-[calc(100dvh-82px)] flex flex-col gap-3 px-4 py-3 overflow-hidden">
      {/* Top Quick-Buy & Filter Toolbar */}
      <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 pr-2 border-r border-[#2b2b2b]">
            <Zap className="w-4 h-4 text-[#f8ec1d]" />
            <span className="font-monument text-sm font-bold uppercase text-white tracking-tight">
              PRINTR PULSE
            </span>
          </div>

          {/* Quick Buy SOL Amount Input + Presets */}
          <div className="flex items-center gap-1.5 rounded-md border border-[#2b2b2b] bg-[#191919] px-2.5 py-1 font-mono text-xs">
            <span className="text-[#757575] text-[10px]">QUICK BUY:</span>
            <input
              type="number"
              min="0.01"
              step="0.05"
              value={quickBuyStr}
              onChange={(e) => setQuickBuyStr(e.target.value)}
              className="w-14 bg-transparent text-[#bafa77] font-bold focus:outline-none text-right"
            />
            <span className="text-[#a6a6a6] text-[10px]">SOL</span>
            <div className="hidden sm:flex items-center gap-1 ml-1 pl-1.5 border-l border-[#2b2b2b]">
              {QUICK_BUY_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setQuickBuyStr(String(p))}
                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                    Number(quickBuyStr) === p
                      ? 'bg-[#bafa77]/20 text-[#bafa77]'
                      : 'text-[#757575] hover:text-[#f0f0f0]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Connected Wallet Pill */}
          <button
            type="button"
            onClick={() => setVisible(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#2b2b2b] bg-[#191919] hover:border-[#04aef0]/50 px-3 py-1.5 font-mono text-xs text-[#bebebe] cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5 text-[#00ff94]" />
            {connected && publicKey
              ? shortAddr(publicKey.toBase58())
              : 'CONNECT SOL WALLET'}
          </button>
        </div>

        {/* Fee Model Filter Chips & Live Toggle */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          {FEE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFeeFilter(f.id)}
              className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                feeFilter === f.id
                  ? 'border-[#04aef0] bg-[#04aef0]/15 text-[#f0f0f0] font-semibold'
                  : 'border-[#2b2b2b] bg-[#151515] text-[#757575] hover:text-[#bebebe]'
              }`}
            >
              {f.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setLiveRefresh((v) => !v)}
            className={`ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded border cursor-pointer ${
              liveRefresh
                ? 'border-[#00ff94]/40 bg-[#00ff94]/10 text-[#00ff94]'
                : 'border-[#2b2b2b] bg-[#151515] text-[#757575]'
            }`}
          >
            {liveRefresh ? (
              <Pause className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            {liveRefresh ? 'LIVE' : 'PAUSED'}
          </button>

          <button
            type="button"
            onClick={() => loadPools(true)}
            className="p-1.5 rounded border border-[#2b2b2b] bg-[#151515] text-[#a6a6a6] hover:text-white cursor-pointer"
            title="Refresh feed"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Quick Buy Toast */}
      {toast && (
        <div
          className={`rounded-md border px-3.5 py-2 font-mono text-xs flex items-center gap-2 shrink-0 ${
            toast.type === 'ok'
              ? 'border-[#4ec217]/50 bg-[#1a3102]/70 text-[#bafa77]'
              : 'border-[#f83b3b]/50 bg-[#550808]/70 text-[#fa7777]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* 3-Column Live Kanban Board */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-3 gap-3">
        {(
          [
            {
              key: 'new' as const,
              title: 'NEWLY CREATED',
              accent: '#04aef0',
              icon: <Sparkles className="w-4 h-4 text-[#04aef0]" />,
              list: columns.newlyCreated,
            },
            {
              key: 'almost' as const,
              title: 'ALMOST GRADUATED',
              accent: '#f8ec1d',
              icon: <Flame className="w-4 h-4 text-[#f8ec1d]" />,
              list: columns.almostGraduated,
            },
            {
              key: 'graduated' as const,
              title: 'GRADUATED',
              accent: '#00ff94',
              icon: <Rocket className="w-4 h-4 text-[#00ff94]" />,
              list: columns.graduated,
            },
          ]
        ).map((col) => (
          <section
            key={col.key}
            className="rounded-lg border border-[#2b2b2b] bg-[#101010] flex flex-col min-h-[360px] xl:min-h-0 overflow-hidden"
          >
            {/* Column Header + Inline Filter Input */}
            <div className="p-3 border-b border-[#2b2b2b] bg-[#151515] flex flex-col gap-2.5 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {col.icon}
                  <h2 className="font-mono text-sm font-bold uppercase tracking-wider text-[#f0f0f0]">
                    {col.title}
                  </h2>
                </div>
                <span
                  className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#101010] border border-[#2b2b2b]"
                  style={{ color: col.accent }}
                >
                  {col.list.length}
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#757575] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={colSearch[col.key]}
                  onChange={(e) =>
                    setColSearch((prev) => ({
                      ...prev,
                      [col.key]: e.target.value,
                    }))
                  }
                  placeholder="Filter..."
                  className="w-full h-9 rounded-md border border-[#2b2b2b] bg-[#101010] pl-8 pr-3 font-mono text-xs text-[#f0f0f0] placeholder:text-[#525252] focus:outline-none focus:border-[#04aef0]"
                />
              </div>
            </div>

            {/* Scrollable Pulse Cards */}
            <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2.5">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-[100px] rounded-md border border-[#2b2b2b] bg-[#151515] animate-pulse"
                  />
                ))
              ) : col.list.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center font-mono text-xs text-[#757575]">
                  <p>No matching tokens in {col.title.toLowerCase()}.</p>
                </div>
              ) : (
                col.list.map((t) => (
                  <PulseCard
                    key={t.mint}
                    token={t}
                    quickBuyAmount={quickBuyAmt}
                    buyingMint={buyingMint}
                    flashedMint={flashedMint}
                    onQuickBuy={handleQuickBuy}
                  />
                ))
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
