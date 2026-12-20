'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  Rocket,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { formatTokenPriceUsd } from '@/lib/format-price';
import type {
  BuybackBurnRecord,
  PrintrTokenRecord,
  StakingPositionRecord,
  TokenCommentRecord,
  TokenTradeRecord,
} from '@/types/printr';
import { AntiVampBadge, FeeModelBadge } from '@/components/brand/PrintrLogo';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { FEE_MODEL_INFO, LAUNCH_PROFILES, getExplorerUrl } from '@/lib/solana/constants';
import { buildGraduateToDammV2Tx } from '@/lib/solana/migrate';
import { BondingChart, type OhlcvBar } from '@/components/trade/BondingChart';
import { SwapWidget } from '@/components/trade/SwapWidget';
import { PobStakingPanel } from '@/components/trade/PobStakingPanel';
import { BuybackBurnPanel } from '@/components/trade/BuybackBurnPanel';
import { HoldersPanel } from '@/components/trade/HoldersPanel';

type TerminalTab = 'trades' | 'holders' | 'staking' | 'buyback' | 'comments';

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

function formatPriceUsd(val: number): string {
  return formatTokenPriceUsd(val);
}

function formatTokens(val: number): string {
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return val.toFixed(2);
}

function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 5)}...${addr.slice(-4)}`;
}

function timeAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export default function TradeTerminalPage() {
  const params = useParams<{ mint: string }>();
  const mint = params?.mint;

  const { connection } = useConnection();
  const { publicKey, connected, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { network } = usePrintrNetwork();

  const [token, setToken] = useState<PrintrTokenRecord | null>(null);
  const [trades, setTrades] = useState<TokenTradeRecord[]>([]);
  const [burns, setBurns] = useState<BuybackBurnRecord[]>([]);
  const [comments, setComments] = useState<TokenCommentRecord[]>([]);
  const [stakingPositions, setStakingPositions] = useState<
    StakingPositionRecord[]
  >([]);
  const [ohlcv, setOhlcv] = useState<OhlcvBar[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TerminalTab>('trades');
  const [flashTradeId, setFlashTradeId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [graduating, setGraduating] = useState(false);
  const [gradStatus, setGradStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
    sig?: string;
  } | null>(null);

  const fetchTokenBundle = useCallback(
    async (silent = false) => {
      if (!mint) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/pools/${mint}`, { cache: 'no-store' });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || 'Token not found');
        }
        const data = await res.json();
        setToken(data.token ?? null);
        setTrades(Array.isArray(data.trades) ? data.trades : []);
        setBurns(Array.isArray(data.burns) ? data.burns : []);
        setComments(Array.isArray(data.comments) ? data.comments : []);
        setStakingPositions(
          Array.isArray(data.stakingPositions) ? data.stakingPositions : []
        );
        setOhlcv(Array.isArray(data.ohlcv) ? data.ohlcv : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load token');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [mint]
  );

  useEffect(() => {
    fetchTokenBundle(false);
  }, [fetchTokenBundle]);

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleTradeComplete = (newTrade?: TokenTradeRecord) => {
    if (newTrade?.id) {
      setFlashTradeId(newTrade.id);
      setTimeout(() => setFlashTradeId(null), 2400);
    }
    fetchTokenBundle(true);
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !commentText.trim()) return;
    setPostingComment(true);
    try {
      const author =
        publicKey?.toBase58() ?? 'AnonBeliever111111111111111111111111111';
      const res = await fetch(`/api/pools/${token.mint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'comment',
          author,
          text: commentText.trim(),
        }),
      });
      if (res.ok) {
        setCommentText('');
        fetchTokenBundle(true);
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleGraduateToDammV2 = async () => {
    if (!token) return;
    setGradStatus(null);

    if (token.isOnChain) {
      if (!connected || !publicKey || !signTransaction) {
        setVisible(true);
        return;
      }
      setGraduating(true);
      try {
        const {
          transaction,
          firstPositionNftKeypair,
          secondPositionNftKeypair,
          dammV2PoolAddress,
        } = await buildGraduateToDammV2Tx({
          connection,
          poolAddress: token.poolAddress,
          payer: publicKey,
        });

        transaction.partialSign(
          firstPositionNftKeypair,
          secondPositionNftKeypair
        );
        const signed = await signTransaction(transaction);
        const sig = await connection.sendRawTransaction(signed.serialize());
        const latest = await connection.getLatestBlockhash('confirmed');
        await connection.confirmTransaction(
          { signature: sig, ...latest },
          'confirmed'
        );

        await fetch(`/api/pools/${token.mint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'graduate',
            signature: sig,
            dammV2PoolAddress,
            payer: publicKey.toBase58(),
          }),
        });

        setGradStatus({
          type: 'ok',
          text: 'Graduated to Meteora DAMM v2! Liquidity is now permanently locked on-chain.',
          sig,
        });
        fetchTokenBundle(true);
      } catch (err) {
        setGradStatus({
          type: 'err',
          text:
            err instanceof Error
              ? err.message
              : 'DAMM v2 migration failed.',
        });
      } finally {
        setGraduating(false);
      }
      return;
    }

    // Demo graduation
    setGraduating(true);
    try {
      const res = await fetch(`/api/pools/${token.mint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'graduate',
          dammV2PoolAddress: `DAMMv2${token.mint.slice(0, 32)}`,
        }),
      });
      if (!res.ok) throw new Error('Demo graduation failed');
      setGradStatus({
        type: 'ok',
        text: 'Demo pool migrated to Meteora DAMM v2 with permanently locked LP!',
      });
      fetchTokenBundle(true);
    } catch (err) {
      setGradStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Graduation failed',
      });
    } finally {
      setGraduating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center font-mono text-sm text-[#757575] gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#04aef0]" />
        HYDRATING METEORA DBC TERMINAL...
      </div>
    );
  }

  if (error || !token) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex flex-col items-center justify-center px-4 text-center font-mono gap-4">
        <div className="text-lg text-[#fa7777] font-bold">
          {error || 'Token not found'}
        </div>
        <p className="text-xs text-[#757575] max-w-md">
          Mint <span className="text-[#bebebe]">{mint}</span> was not found in the Printr registry or Solana RPC.
        </p>
        <div className="flex gap-3">
          <Link
            href="/"
            className="px-4 py-2 rounded border border-[#2b2b2b] bg-[#151515] text-xs text-[#f0f0f0] hover:bg-[#1f1f1f]"
          >
            ← BACK TO EXPLORE
          </Link>
          <Link
            href="/print"
            className="shimmer-conic-button rounded-md"
          >
            <span className="shimmer-conic-button-inner px-4 py-2 font-mono text-xs font-bold uppercase text-white">
              LAUNCH NEW TOKEN
            </span>
          </Link>
        </div>
      </div>
    );
  }

  const remainingQuoteToGrad = Math.max(
    0,
    token.migrationQuoteThreshold - token.quoteReserve
  );
  const canGraduate = token.curveProgressPct >= 100 && !token.isMigrated;
  const profileInfo = LAUNCH_PROFILES[token.profileId] ?? LAUNCH_PROFILES.memecoin;
  const feeInfo = FEE_MODEL_INFO[token.feeSink] ?? FEE_MODEL_INFO.dev;
  const isUp = token.change24hPct >= 0;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f0f0f0] pb-16">
      <div className="w-full max-w-[2560px] mx-auto px-4 sm:px-6 pt-4 flex flex-col gap-4">
        {/* Back Breadcrumb */}
        <div className="flex items-center justify-between gap-2 font-mono text-xs">
          <Link
            href="/pulse"
            className="inline-flex items-center gap-1.5 text-[#757575] hover:text-[#f0f0f0] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>[ BACK TO PULSE ]</span>
          </Link>
          <button
            type="button"
            onClick={() => fetchTokenBundle(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#2b2b2b] bg-[#151515] text-[#a6a6a6] hover:text-[#f0f0f0] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            SYNC RPC
          </button>
        </div>

        {/* Token Header Card */}
        <header className="rounded-lg border border-[#2b2b2b] bg-[#101010] p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Identity */}
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={token.image}
                alt={token.name}
                className="w-16 h-16 sm:w-20 sm:h-20 aspect-square rounded-md object-cover border border-[#2b2b2b] bg-[#151515] shrink-0"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-monument text-lg sm:text-2xl font-bold text-[#f0f0f0] uppercase tracking-tight truncate">
                    {token.name}
                  </h1>
                  <span className="font-mono text-sm font-bold text-[#04aef0]">
                    ${token.symbol}
                  </span>
                  {token.isMigrated ? (
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#00ff94]/15 text-[#00ff94] border border-[#00ff94]/40">
                      GRADUATED · METEORA DAMM V2
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#191919] text-[#a6a6a6] border border-[#2b2b2b]">
                      BONDING CURVE
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <FeeModelBadge model={token.feeSink} />
                  <AntiVampBadge
                    active={token.antiVampActive}
                    expiresAt={token.antiVampExpiresAt}
                    volume24hUsd={token.volume24hUsd}
                  />
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-[#2b2b2b] bg-[#151515] text-[#a6a6a6] uppercase">
                    {profileInfo.name} Profile
                  </span>
                </div>
              </div>
            </div>

            {/* Live Price & KPI Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 font-mono">
              <div>
                <div className="text-[10px] text-[#757575]">PRICE (USD)</div>
                <div className="text-base sm:text-lg font-bold text-[#f0f0f0]">
                  {formatPriceUsd(token.priceUsd)}
                </div>
                <div
                  className={`text-xs font-semibold ${
                    isUp ? 'text-[#bafa77]' : 'text-[#fa7777]'
                  }`}
                >
                  {isUp ? '+' : ''}
                  {token.change24hPct.toFixed(2)}% (24h)
                </div>
              </div>

              <div>
                <div className="text-[10px] text-[#757575]">MARKET CAP</div>
                <div className="text-base sm:text-lg font-bold text-[#f0f0f0]">
                  {formatCompactUsd(token.marketCapUsd)}
                </div>
                <div className="text-[11px] text-[#757575]">
                  GRAD {formatCompactUsd(token.graduationMcUsd)}
                </div>
              </div>

              <div>
                <div className="text-[10px] text-[#757575]">24H VOLUME</div>
                <div className="text-base sm:text-lg font-bold text-[#04aef0]">
                  {formatCompactUsd(token.volume24hUsd)}
                </div>
                <div className="text-[11px] text-[#757575]">
                  {token.txns24h.toLocaleString()} txns
                </div>
              </div>

              <div>
                <div className="text-[10px] text-[#757575]">RESERVE / STAKED</div>
                <div className="text-base sm:text-lg font-bold text-[#f8ec1d]">
                  {token.quoteReserve.toFixed(2)} {token.quoteAsset}
                </div>
                <div className="text-[11px] text-[#ec6bff]">
                  {token.stakedSupplyPct.toFixed(1)}% PoB Staked
                </div>
              </div>
            </div>
          </div>

          {/* CMY Bonding Curve Progress Bar + Permissionless Graduation CTA */}
          <div className="flex flex-col gap-2 pt-3 border-t border-[#1f1f1f]">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
              <span className="text-[#bebebe] font-semibold">
                METEORA DBC BONDING PROGRESS:{' '}
                <span className="text-[#f0f0f0]">
                  {token.curveProgressPct.toFixed(1)}%
                </span>
              </span>
              <span className="text-[#a6a6a6]">
                {token.isMigrated
                  ? '100% Migrated to Meteora DAMM v2 (Locked LP)'
                  : `${remainingQuoteToGrad.toFixed(2)} ${token.quoteAsset} left to DAMM v2 graduation`}
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[#191919] border border-[#2b2b2b] overflow-hidden">
              <div
                className="h-full rounded-full shimmer-progress-gradient transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(2, token.curveProgressPct))}%` }}
              />
            </div>

            {/* Prominent Permissionless Graduate to Meteora DAMM v2 Button */}
            {canGraduate && (
              <div className="mt-2 rounded-lg border border-[#00ff94]/50 bg-[#00ff94]/10 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="font-mono">
                  <div className="text-xs font-bold text-[#00ff94] flex items-center gap-1.5">
                    <Rocket className="w-4 h-4" />
                    BONDING CURVE COMPLETE — READY FOR METEORA DAMM V2 MIGRATION!
                  </div>
                  <p className="text-[11px] text-[#bebebe] mt-0.5">
                    Anyone can permissionlessly trigger migration (`migrateToDammV2`) to lock LP permanently on Meteora DAMM v2.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={graduating}
                  onClick={handleGraduateToDammV2}
                  className="shimmer-conic-button rounded-md cursor-pointer disabled:opacity-50"
                >
                  <span className="shimmer-conic-button-inner px-5 py-2.5 font-mono text-xs font-bold uppercase text-white inline-flex items-center gap-2">
                    {graduating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Rocket className="w-4 h-4 text-[#00ff94]" />
                    )}
                    {graduating
                      ? 'MIGRATING TO DAMM V2...'
                      : 'GRADUATE TO METEORA DAMM V2'}
                  </span>
                </button>
              </div>
            )}

            {gradStatus && (
              <div
                className={`rounded border px-3 py-2 font-mono text-xs flex items-center justify-between gap-2 ${
                  gradStatus.type === 'ok'
                    ? 'border-[#00ff94]/50 bg-[#00ff94]/10 text-[#00ff94]'
                    : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
                }`}
              >
                <span>{gradStatus.text}</span>
                {gradStatus.sig && (
                  <a
                    href={getExplorerUrl('tx', gradStatus.sig, network)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#04aef0] hover:underline shrink-0"
                  >
                    Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Pool Status Strip */}
        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleCopy('mint', token.mint)}
              className="inline-flex items-center gap-1.5 text-[#a6a6a6] hover:text-[#f0f0f0] cursor-pointer"
            >
              <span className="text-[#757575]">MINT CA:</span>
              <span className="text-[#f0f0f0]">{shortAddr(token.mint)}</span>
              {copiedKey === 'mint' ? (
                <Check className="w-3.5 h-3.5 text-[#bafa77]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#525252]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy('pool', token.poolAddress)}
              className="inline-flex items-center gap-1.5 text-[#a6a6a6] hover:text-[#f0f0f0] cursor-pointer"
            >
              <span className="text-[#757575]">DBC POOL:</span>
              <span className="text-[#04aef0]">{shortAddr(token.poolAddress)}</span>
              {copiedKey === 'pool' ? (
                <Check className="w-3.5 h-3.5 text-[#bafa77]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#525252]" />
              )}
            </button>

            {token.dammV2PoolAddress && (
              <button
                type="button"
                onClick={() => handleCopy('damm', token.dammV2PoolAddress!)}
                className="inline-flex items-center gap-1.5 text-[#a6a6a6] hover:text-[#f0f0f0] cursor-pointer"
              >
                <span className="text-[#757575]">DAMM V2:</span>
                <span className="text-[#00ff94]">
                  {shortAddr(token.dammV2PoolAddress)}
                </span>
                {copiedKey === 'damm' ? (
                  <Check className="w-3.5 h-3.5 text-[#bafa77]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#525252]" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                token.network === 'mainnet-beta'
                  ? 'border-[#04aef0]/40 bg-[#04aef0]/15 text-[#04aef0]'
                  : 'border-[#00ff94]/40 bg-[#00ff94]/10 text-[#00ff94]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              SOLANA {token.network.toUpperCase()}
            </span>

            <a
              href={getExplorerUrl('address', token.poolAddress, token.network)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#a6a6a6] hover:text-[#04aef0]"
            >
              SOLANA EXPLORER
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* 2fr / 1fr Main Trading Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_400px] gap-5 items-start">
          {/* LEFT COLUMN (2fr): Chart + Tabbed Bottom Panel */}
          <div className="flex flex-col gap-5 min-w-0">
            <BondingChart token={token} ohlcv={ohlcv} trades={trades} />

            {/* Tabbed Bottom Panel */}
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-hidden">
              <div className="flex items-center overflow-x-auto border-b border-[#2b2b2b] bg-[#151515] font-mono text-xs">
                {(
                  [
                    { id: 'trades', label: `TRADES (${trades.length})` },
                    { id: 'holders', label: `HOLDERS (${token.holdersCount})` },
                    {
                      id: 'staking',
                      label: `STAKING (PoB)`,
                      highlight: token.feeSink === 'stake_pool',
                    },
                    {
                      id: 'buyback',
                      label: `BUYBACK & BURN (${burns.length})`,
                      highlight: token.feeSink === 'buyback',
                    },
                    { id: 'comments', label: `COMMENTS (${comments.length})` },
                  ] as { id: TerminalTab; label: string; highlight?: boolean }[]
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-4 py-3 font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#04aef0] text-[#f0f0f0] bg-[#101010]'
                          : 'border-transparent text-[#757575] hover:text-[#bebebe]'
                      }`}
                    >
                      {tab.label}
                      {tab.highlight && (
                        <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-[#e84393]" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="p-4">
                {/* TRADES TAB */}
                {activeTab === 'trades' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#2b2b2b] text-[10px] text-[#757575] uppercase">
                          <th className="py-2 px-2">TIME</th>
                          <th className="py-2 px-2">TYPE</th>
                          <th className="py-2 px-2 text-right">USD</th>
                          <th className="py-2 px-2 text-right">${token.symbol}</th>
                          <th className="py-2 px-2 text-right">{token.quoteAsset}</th>
                          <th className="py-2 px-2">TRADER</th>
                          <th className="py-2 px-2 text-right">TX</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1f1f1f]">
                        {trades.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="py-10 text-center text-[#757575]"
                            >
                              No trades yet — place the first swap on the right!
                            </td>
                          </tr>
                        ) : (
                          trades.map((tr) => {
                            const isFlash = flashTradeId === tr.id;
                            const flashClass = isFlash
                              ? tr.side === 'buy'
                                ? 'new-trade-row-buy'
                                : 'new-trade-row-sell'
                              : '';

                            return (
                              <tr
                                key={tr.id}
                                className={`hover:bg-[#191919] transition-colors ${flashClass}`}
                              >
                                <td className="py-2.5 px-2 text-[#757575] whitespace-nowrap">
                                  {timeAgo(tr.timestamp)}
                                </td>
                                <td className="py-2.5 px-2">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                      tr.side === 'buy'
                                        ? 'bg-[#bafa77]/15 text-[#bafa77]'
                                        : 'bg-[#fa7777]/15 text-[#fa7777]'
                                    }`}
                                  >
                                    {tr.side}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 text-right text-[#f0f0f0] font-semibold">
                                  ${tr.usdValue.toFixed(2)}
                                </td>
                                <td className="py-2.5 px-2 text-right text-[#bebebe]">
                                  {formatTokens(tr.amountToken)}
                                </td>
                                <td
                                  className={`py-2.5 px-2 text-right font-semibold ${
                                    tr.side === 'buy'
                                      ? 'text-[#bafa77]'
                                      : 'text-[#fa7777]'
                                  }`}
                                >
                                  {tr.amountQuote.toFixed(4)}
                                </td>
                                <td className="py-2.5 px-2 text-[#a6a6a6]">
                                  {shortAddr(tr.trader)}
                                </td>
                                <td className="py-2.5 px-2 text-right">
                                  {token.isOnChain ? (
                                    <a
                                      href={getExplorerUrl(
                                        'tx',
                                        tr.signature,
                                        token.network
                                      )}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[#04aef0] hover:underline"
                                    >
                                      {shortAddr(tr.signature)}
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  ) : (
                                    <span className="text-[#525252]">
                                      {shortAddr(tr.signature)}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* HOLDERS TAB */}
                {activeTab === 'holders' && (
                  <HoldersPanel
                    token={token}
                    trades={trades}
                    stakingPositions={stakingPositions}
                  />
                )}

                {/* STAKING (PoB) TAB */}
                {activeTab === 'staking' && (
                  <PobStakingPanel
                    token={token}
                    positions={stakingPositions}
                    onRefresh={() => fetchTokenBundle(true)}
                  />
                )}

                {/* BUYBACK & BURN TAB */}
                {activeTab === 'buyback' && (
                  <BuybackBurnPanel
                    token={token}
                    burns={burns}
                    onRefresh={() => fetchTokenBundle(true)}
                  />
                )}

                {/* COMMENTS TAB */}
                {activeTab === 'comments' && (
                  <div className="flex flex-col gap-4">
                    <form
                      onSubmit={handlePostComment}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        maxLength={280}
                        placeholder={`Drop alpha or Proof of Belief thesis on $${token.symbol}...`}
                        className="flex-1 rounded-md border border-[#2b2b2b] bg-[#191919] px-3 py-2.5 font-mono text-xs text-[#f0f0f0] placeholder:text-[#525252] focus:outline-none focus:border-[#04aef0]"
                      />
                      <button
                        type="submit"
                        disabled={postingComment || !commentText.trim()}
                        className="px-4 py-2.5 rounded-md bg-[#04aef0] text-black font-mono text-xs font-bold uppercase hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        POST
                      </button>
                    </form>

                    <div className="flex flex-col gap-2.5">
                      {comments.length === 0 ? (
                        <div className="py-10 text-center font-mono text-xs text-[#757575] border border-dashed border-[#2b2b2b] rounded-lg">
                          <MessageSquare className="w-5 h-5 mx-auto mb-2 text-[#525252]" />
                          No community comments yet. Be the first believer!
                        </div>
                      ) : (
                        comments.map((c) => (
                          <div
                            key={c.id}
                            className="rounded-md border border-[#2b2b2b] bg-[#151515] p-3 font-mono text-xs"
                          >
                            <div className="flex items-center justify-between text-[11px] mb-1.5">
                              <span className="text-[#04aef0] font-semibold">
                                {shortAddr(c.author)}
                                {c.author === token.creator && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#f8ec1d]/15 text-[#f8ec1d] text-[9px]">
                                    CREATOR
                                  </span>
                                )}
                              </span>
                              <span className="text-[#757575]">
                                {timeAgo(c.timestamp)}
                              </span>
                            </div>
                            <p className="text-[#dddddd] leading-relaxed">
                              {c.text}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN (400px): SwapWidget + Token Economics Card */}
          <aside className="flex flex-col gap-5 w-full">
            <SwapWidget token={token} onTradeComplete={handleTradeComplete} />

            {/* Token Economics & Fee Routing Card */}
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] p-4 flex flex-col gap-3 font-mono text-xs">
              <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-2.5">
                <span className="font-bold text-[#f0f0f0] uppercase tracking-wider">
                  TOKEN ECONOMICS &amp; ROUTING
                </span>
                <span className="text-[10px] text-[#00ff94] flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  100% LOCKED LP
                </span>
              </div>

              {token.description && (
                <p className="text-[#a6a6a6] text-[11px] leading-relaxed">
                  {token.description}
                </p>
              )}

              <div className="flex flex-col gap-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#757575]">Total Supply</span>
                  <span className="text-[#f0f0f0] font-semibold">
                    {token.totalSupply.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Curve / DAMM v2 LP Ratio</span>
                  <span className="text-[#04aef0]">
                    {token.supplyOnCurvePct}% Curve / {100 - token.supplyOnCurvePct}% LP
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Launch Profile</span>
                  <span className="text-[#f0f0f0] uppercase">
                    {profileInfo.name} ({formatCompactUsd(token.startingMcUsd)} →{' '}
                    {formatCompactUsd(token.graduationMcUsd)})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Fee Routing Model</span>
                  <span style={{ color: feeInfo.accentHex }} className="font-semibold">
                    {feeInfo.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Execution Layer</span>
                  <span className="text-[#bebebe] text-right max-w-[200px]">
                    {feeInfo.executionLayer}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Anti-Sniper Decay</span>
                  <span className="text-[#bafa77]">
                    {token.fees.antiSniperEnabled
                      ? `${token.fees.antiSniperStartBps / 100}% → floor (${token.fees.antiSniperDurationSec}s)`
                      : 'Standard Flat DBC'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Creator</span>
                  <Link
                    href={`/profile?address=${token.creator}`}
                    className="text-[#04aef0] hover:underline"
                  >
                    {shortAddr(token.creator)}
                  </Link>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#757575]">Anti-Vamp Cooldown</span>
                  <span
                    className={
                      token.antiVampActive ? 'text-[#00ff94] font-semibold' : 'text-[#a6a6a6]'
                    }
                  >
                    {token.antiVampActive
                      ? 'ACTIVE (48h Lock)'
                      : `${formatCompactUsd(token.volume24hUsd)} / $100K`}
                  </span>
                </div>
              </div>

              {/* Social Links */}
              {token.socials &&
                (token.socials.website ||
                  token.socials.twitter ||
                  token.socials.telegram ||
                  token.socials.github) && (
                  <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[#1f1f1f]">
                    {token.socials.website && (
                      <a
                        href={token.socials.website}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#2b2b2b] bg-[#151515] text-[10px] text-[#bebebe] hover:text-white"
                      >
                        <Globe className="w-3 h-3" /> WEB
                      </a>
                    )}
                    {token.socials.twitter && (
                      <a
                        href={token.socials.twitter}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#2b2b2b] bg-[#151515] text-[10px] text-[#bebebe] hover:text-white"
                      >
                        X / TWITTER
                      </a>
                    )}
                    {token.socials.telegram && (
                      <a
                        href={token.socials.telegram}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#2b2b2b] bg-[#151515] text-[10px] text-[#bebebe] hover:text-white"
                      >
                        TELEGRAM
                      </a>
                    )}
                    {token.socials.github && (
                      <a
                        href={token.socials.github}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#2b2b2b] bg-[#151515] text-[10px] text-[#bebebe] hover:text-white"
                      >
                        GITHUB
                      </a>
                    )}
                  </div>
                )}

              {/* Quick Tab Shortcuts */}
              <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#1f1f1f] text-[10px]">
                <button
                  type="button"
                  onClick={() => setActiveTab('staking')}
                  className="py-1.5 rounded border border-[#2b2b2b] bg-[#151515] hover:border-[#04aef0]/50 text-[#a6a6a6] hover:text-[#f0f0f0] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3 text-[#04aef0]" /> PoB
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('buyback')}
                  className="py-1.5 rounded border border-[#2b2b2b] bg-[#151515] hover:border-[#d1157a]/50 text-[#a6a6a6] hover:text-[#f0f0f0] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Flame className="w-3 h-3 text-[#e84393]" /> BURN
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('holders')}
                  className="py-1.5 rounded border border-[#2b2b2b] bg-[#151515] hover:border-[#bafa77]/50 text-[#a6a6a6] hover:text-[#f0f0f0] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Users className="w-3 h-3 text-[#bafa77]" /> MAP
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
