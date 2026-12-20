'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Droplets,
  ExternalLink,
  Loader2,
  Lock,
  Rocket,
  Sparkles,
  Unlock,
  Wallet,
} from 'lucide-react';
import type {
  LeaderboardEntry,
  PrintrTokenRecord,
  StakingPositionRecord,
} from '@/types/printr';
import { FatChoiIcon, FeeModelBadge } from '@/components/brand/PrintrLogo';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { getExplorerUrl } from '@/lib/solana/constants';
import { buildClaimCreatorFeeTx } from '@/lib/solana/fees';

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

function formatTokens(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return val.toFixed(0);
}

function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatCountdown(unlocksAt: number): { label: string; unlocked: boolean } {
  const diff = unlocksAt - Date.now();
  if (diff <= 0) return { label: 'UNLOCKED', unlocked: true };
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  return { label: `${days}d ${hours}h left`, unlocked: false };
}

function ProfileDashboardInner() {
  const searchParams = useSearchParams();
  const queryAddress = searchParams.get('address');

  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { network, solPriceUsd } = usePrintrNetwork();

  const activeAddress = queryAddress || publicKey?.toBase58() || null;
  const isOwnWallet =
    Boolean(publicKey) && activeAddress === publicKey?.toBase58();

  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [airdropping, setAirdropping] = useState(false);
  const [airdropMsg, setAirdropMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
    sig?: string;
  } | null>(null);

  const [allTokens, setAllTokens] = useState<PrintrTokenRecord[]>([]);
  const [positions, setPositions] = useState<StakingPositionRecord[]>([]);
  const [pointsEntry, setPointsEntry] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDemoTokens, setShowDemoTokens] = useState(false);

  const [claimingMint, setClaimingMint] = useState<string | null>(null);
  const [busyPosId, setBusyPosId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
    sig?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const refreshBalance = useCallback(async () => {
    if (!publicKey || !isOwnWallet) {
      setSolBalance(null);
      return;
    }
    try {
      const lamports = await connection.getBalance(publicKey);
      setSolBalance(lamports / LAMPORTS_PER_SOL);
    } catch {
      setSolBalance(null);
    }
  }, [connection, publicKey, isOwnWallet]);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const [poolsRes, stakingRes, lbRes] = await Promise.all([
        fetch(`/api/pools?network=${network}`, { cache: 'no-store' }),
        fetch(
          activeAddress
            ? `/api/staking?owner=${encodeURIComponent(activeAddress)}`
            : '/api/staking',
          { cache: 'no-store' }
        ),
        fetch('/api/leaderboard', { cache: 'no-store' }),
      ]);

      if (poolsRes.ok) {
        const pd = await poolsRes.json();
        setAllTokens(Array.isArray(pd.tokens) ? pd.tokens : []);
      }
      if (stakingRes.ok) {
        const sd = await stakingRes.json();
        setPositions(Array.isArray(sd.positions) ? sd.positions : []);
      }
      if (lbRes.ok && activeAddress) {
        const ld = await lbRes.json();
        const found = (ld.pointsLeaderboard ?? []).find(
          (e: LeaderboardEntry) => e.address === activeAddress
        );
        setPointsEntry(found ?? null);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [network, activeAddress]);

  useEffect(() => {
    refreshBalance();
  }, [refreshBalance]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const createdTokens = useMemo(() => {
    if (!activeAddress) return showDemoTokens ? allTokens.slice(0, 4) : [];
    const mine = allTokens.filter((t) => t.creator === activeAddress);
    if (mine.length === 0 && showDemoTokens) {
      return allTokens.slice(0, 4);
    }
    return mine;
  }, [allTokens, activeAddress, showDemoTokens]);

  const openPositions = useMemo(
    () => positions.filter((p) => !p.closed),
    [positions]
  );

  const totalUnclaimedSol = createdTokens.reduce(
    (s, t) => s + t.unclaimedCreatorFeeQuote,
    0
  );
  const totalStakingRewardsSol = openPositions.reduce(
    (s, p) => s + p.claimableQuote,
    0
  );

  const handleDevnetAirdrop = async () => {
    setAirdropMsg(null);
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    if (network !== 'devnet') {
      setAirdropMsg({
        type: 'err',
        text: 'Switch network toggle in the navbar to DEVNET to request faucet SOL.',
      });
      return;
    }

    setAirdropping(true);
    try {
      const sig = await connection.requestAirdrop(
        publicKey,
        2 * LAMPORTS_PER_SOL
      );
      const latest = await connection.getLatestBlockhash('confirmed');
      await connection.confirmTransaction(
        { signature: sig, ...latest },
        'confirmed'
      );
      setAirdropMsg({
        type: 'ok',
        text: 'Airdropped +2.00 Devnet SOL to your wallet!',
        sig,
      });
      refreshBalance();
    } catch (err) {
      setAirdropMsg({
        type: 'err',
        text:
          err instanceof Error
            ? `${err.message} (Public Devnet RPC rate-limits frequent faucets — try faucet.solana.com if throttled.)`
            : 'Devnet faucet airdrop failed.',
      });
    } finally {
      setAirdropping(false);
    }
  };

  const handleClaimCreatorFees = async (token: PrintrTokenRecord) => {
    setActionBanner(null);

    if (token.isOnChain) {
      if (!connected || !publicKey) {
        setVisible(true);
        return;
      }
      setClaimingMint(token.mint);
      try {
        const tx = await buildClaimCreatorFeeTx({
          connection,
          poolAddress: token.poolAddress,
          creator: publicKey,
          receiver: publicKey,
        });
        const sig = await sendTransaction(tx, connection);
        const latest = await connection.getLatestBlockhash('confirmed');
        await connection.confirmTransaction(
          { signature: sig, ...latest },
          'confirmed'
        );
        setActionBanner({
          type: 'ok',
          text: `Claimed Meteora DBC creator SOL fees for $${token.symbol}!`,
          sig,
        });
        refreshBalance();
        loadDashboardData();
      } catch (err) {
        setActionBanner({
          type: 'err',
          text:
            err instanceof Error
              ? err.message
              : 'Creator fee claim failed on-chain.',
        });
      } finally {
        setClaimingMint(null);
      }
      return;
    }

    // Demo showcase token feedback
    setClaimingMint(token.mint);
    setTimeout(() => {
      setClaimingMint(null);
      setActionBanner({
        type: 'ok',
        text: `Demo Preview: On-chain launches claim ${token.unclaimedCreatorFeeQuote.toFixed(4)} ${token.quoteAsset} directly via Meteora DBC claimCreatorTradingFee! Launch a real token on /print to test live Devnet claims.`,
      });
    }, 500);
  };

  const handleStakingAction = async (
    positionId: string,
    action: 'claim' | 'unstake'
  ) => {
    setBusyPosId(positionId);
    setActionBanner(null);
    try {
      const res = await fetch('/api/staking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          positionId,
          owner: activeAddress ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${action}`);
      setActionBanner({
        type: 'ok',
        text:
          action === 'claim'
            ? 'Claimed PoB staking SOL rewards!'
            : 'Withdrew unlocked PoB position!',
      });
      loadDashboardData();
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Action failed',
      });
    } finally {
      setBusyPosId(null);
    }
  };

  const handleCopyAddr = () => {
    if (!activeAddress) return;
    navigator.clipboard?.writeText(activeAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f0f0f0] pb-16">
      {/* Header / Wallet Summary */}
      <div className="border-b border-[#2b2b2b] hero-magenta-glow">
        <div className="max-w-[1480px] mx-auto px-4 sm:px-8 py-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="shimmer-border rounded-xl p-[2px]">
                <div className="w-16 h-16 rounded-[10px] bg-[#101010] flex items-center justify-center">
                  <FatChoiIcon className="w-11 h-11" />
                </div>
              </div>
              <div>
                <div className="font-mono text-[11px] text-[#04aef0] uppercase tracking-widest">
                  PRINTR CREATOR &amp; BELIEVER DASHBOARD
                </div>
                <h1 className="font-monument text-xl sm:text-3xl font-bold text-white uppercase mt-0.5">
                  {activeAddress ? shortAddr(activeAddress) : 'CONNECT WALLET'}
                </h1>
                {activeAddress && (
                  <div className="flex items-center gap-3 mt-1.5 font-mono text-xs">
                    <button
                      type="button"
                      onClick={handleCopyAddr}
                      className="inline-flex items-center gap-1 text-[#a6a6a6] hover:text-white cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-[#bafa77]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copied ? 'COPIED' : 'COPY ADDRESS'}
                    </button>
                    <a
                      href={getExplorerUrl('address', activeAddress, network)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#04aef0] hover:underline"
                    >
                      EXPLORER
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons: Devnet Faucet Airdrop + Launch */}
            <div className="flex flex-wrap items-center gap-2.5">
              {!connected && (
                <button
                  type="button"
                  onClick={() => setVisible(true)}
                  className="px-4 py-2.5 rounded-md border border-[#04aef0] bg-[#04aef0]/15 hover:bg-[#04aef0]/25 font-mono text-xs font-bold text-[#04aef0] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Wallet className="w-4 h-4" />
                  CONNECT SOLANA WALLET
                </button>
              )}

              <button
                type="button"
                disabled={airdropping || network !== 'devnet'}
                onClick={handleDevnetAirdrop}
                className="px-4 py-2.5 rounded-md border border-[#00ff94]/50 bg-[#00ff94]/12 hover:bg-[#00ff94]/20 disabled:opacity-45 font-mono text-xs font-bold text-[#00ff94] inline-flex items-center gap-1.5 cursor-pointer"
                title={
                  network === 'devnet'
                    ? 'Request 2 Devnet SOL from Solana Faucet'
                    : 'Switch to Devnet for free faucet SOL'
                }
              >
                {airdropping ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Droplets className="w-4 h-4" />
                )}
                {airdropping
                  ? 'AIRDROPPING...'
                  : '1-CLICK DEVNET FAUCET (+2 SOL)'}
              </button>

              <Link
                href="/print"
                className="shimmer-conic-button rounded-md"
              >
                <span className="shimmer-conic-button-inner px-4 py-2.5 font-mono text-xs font-bold uppercase text-white inline-flex items-center gap-1.5">
                  <Rocket className="w-3.5 h-3.5 text-[#f8ec1d]" />
                  LAUNCH TOKEN
                </span>
              </Link>
            </div>
          </div>

          {airdropMsg && (
            <div
              className={`rounded-md border px-3.5 py-2.5 font-mono text-xs flex flex-wrap items-center justify-between gap-2 ${
                airdropMsg.type === 'ok'
                  ? 'border-[#00ff94]/50 bg-[#00ff94]/10 text-[#00ff94]'
                  : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
              }`}
            >
              <span>{airdropMsg.text}</span>
              {airdropMsg.sig && (
                <a
                  href={getExplorerUrl('tx', airdropMsg.sig, network)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#04aef0] hover:underline"
                >
                  View Tx <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 p-4">
              <div className="text-[10px] text-[#757575]">WALLET BALANCE ({network.toUpperCase()})</div>
              <div className="text-xl font-bold text-[#f0f0f0] mt-1">
                {solBalance !== null ? `${solBalance.toFixed(4)} SOL` : '— SOL'}
              </div>
              <div className="text-[11px] text-[#a6a6a6] mt-0.5">
                {solBalance !== null
                  ? `≈ $${(solBalance * solPriceUsd).toFixed(2)} USD`
                  : 'Connect wallet to view live RPC balance'}
              </div>
            </div>

            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 p-4">
              <div className="text-[10px] text-[#757575]">CLAIMABLE CREATOR FEES</div>
              <div className="text-xl font-bold text-[#f8ec1d] mt-1">
                {totalUnclaimedSol.toFixed(4)} SOL
              </div>
              <div className="text-[11px] text-[#757575] mt-0.5">
                Across {createdTokens.length} launched pools
              </div>
            </div>

            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 p-4">
              <div className="text-[10px] text-[#757575]">PoB STAKING REWARDS</div>
              <div className="text-xl font-bold text-[#bafa77] mt-1">
                {totalStakingRewardsSol.toFixed(4)} SOL
              </div>
              <div className="text-[11px] text-[#757575] mt-0.5">
                {openPositions.length} active lock positions
              </div>
            </div>

            <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]/90 p-4">
              <div className="text-[10px] text-[#757575]">$PRINT POINTS</div>
              <div className="text-xl font-bold text-[#ec6bff] mt-1">
                {pointsEntry ? pointsEntry.points.toLocaleString() : '0'} PTS
              </div>
              <div className="text-[11px] text-[#04aef0] mt-0.5">
                {pointsEntry
                  ? `Rank #${pointsEntry.rank} · ${pointsEntry.multiplierLabel}`
                  : 'Launch or trade to earn $PRINT'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1480px] mx-auto px-4 sm:px-8 pt-8 flex flex-col gap-8">
        {actionBanner && (
          <div
            className={`rounded-md border px-4 py-3 font-mono text-xs flex flex-wrap items-center justify-between gap-2 ${
              actionBanner.type === 'ok'
                ? 'border-[#4ec217]/50 bg-[#1a3102]/60 text-[#bafa77]'
                : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
            }`}
          >
            <span className="flex items-center gap-2">
              {actionBanner.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              {actionBanner.text}
            </span>
            {actionBanner.sig && (
              <a
                href={getExplorerUrl('tx', actionBanner.sig, network)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#04aef0] hover:underline"
              >
                Explorer <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {/* Created Tokens + Claim Creator SOL Fees */}
        <section className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2b2b2b] bg-[#151515] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-monument text-sm sm:text-base font-bold uppercase text-[#f0f0f0] flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#f8ec1d]" />
                CREATED TOKENS &amp; METEORA DBC FEE CLAIMS
              </h2>
              <p className="font-mono text-[11px] text-[#757575] mt-0.5">
                Harvest accrued trading fees directly to your Solana wallet via Meteora DBC{' '}
                <code className="text-[#04aef0] bg-[#191919] px-1.5 py-0.5 rounded border border-[#2b2b2b]">
                  claimCreatorTradingFee
                </code>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowDemoTokens((v) => !v)}
              className="px-3 py-1.5 rounded border border-[#2b2b2b] bg-[#101010] hover:border-[#3f3f3f] font-mono text-[11px] text-[#a6a6a6] hover:text-[#f0f0f0] cursor-pointer"
            >
              {showDemoTokens ? 'HIDE SHOWCASE POOLS' : 'PREVIEW SHOWCASE POOLS'}
            </button>
          </div>

          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-[#757575]">
              Loading creator pools...
            </div>
          ) : createdTokens.length === 0 ? (
            <div className="p-10 text-center font-mono text-xs text-[#757575] flex flex-col items-center gap-3">
              <Rocket className="w-7 h-7 text-[#525252]" />
              <p>
                {activeAddress
                  ? 'No Meteora DBC tokens launched by this wallet yet.'
                  : 'Connect your Solana wallet to manage launched tokens and claim SOL trading fees.'}
              </p>
              <div className="flex gap-2">
                <Link
                  href="/print"
                  className="shimmer-conic-button rounded-md"
                >
                  <span className="shimmer-conic-button-inner px-4 py-2 font-mono text-xs font-bold uppercase text-white">
                    PRINT YOUR FIRST TOKEN
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setShowDemoTokens(true)}
                  className="px-4 py-2 rounded border border-[#2b2b2b] bg-[#151515] text-[#bebebe] hover:text-white cursor-pointer"
                >
                  PREVIEW DEMO CREATOR UI
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#1f1f1f]">
              {createdTokens.map((t) => {
                const isClaiming = claimingMint === t.mint;
                return (
                  <div
                    key={t.mint}
                    className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#151515] transition-colors font-mono"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={t.image}
                        alt={t.name}
                        className="w-12 h-12 rounded object-cover border border-[#2b2b2b] bg-[#151515] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/trade/${t.mint}`}
                            className="text-sm font-bold text-[#f0f0f0] hover:text-[#04aef0] truncate"
                          >
                            {t.name}
                          </Link>
                          <span className="text-xs text-[#757575]">
                            ${t.symbol}
                          </span>
                          <FeeModelBadge model={t.feeSink} compact />
                          {t.isOnChain ? (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#00ff94]/15 text-[#00ff94] border border-[#00ff94]/35">
                              ON-CHAIN DBC
                            </span>
                          ) : (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#f8ec1d]/10 text-[#f8ec1d] border border-[#f8ec1d]/30">
                              DEMO
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#a6a6a6] mt-1 flex flex-wrap gap-3">
                          <span>MC {formatCompactUsd(t.marketCapUsd)}</span>
                          <span>24H VOL {formatCompactUsd(t.volume24hUsd)}</span>
                          <span className="text-[#04aef0]">
                            CURVE {t.curveProgressPct.toFixed(0)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-[10px] text-[#757575]">
                          UNCLAIMED FEES
                        </div>
                        <div className="text-sm font-bold text-[#f8ec1d]">
                          {t.unclaimedCreatorFeeQuote.toFixed(4)} {t.quoteAsset}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isClaiming}
                        onClick={() => handleClaimCreatorFees(t)}
                        className="px-3.5 py-2 rounded-md border border-[#f8ec1d]/50 bg-[#f8ec1d]/15 hover:bg-[#f8ec1d]/25 text-[#f8ec1d] text-xs font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isClaiming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        CLAIM CREATOR SOL FEES
                      </button>

                      <Link
                        href={`/trade/${t.mint}`}
                        className="p-2 rounded border border-[#2b2b2b] bg-[#151515] hover:bg-[#1f1f1f] text-[#bebebe]"
                        title="Open Trading Terminal"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Proof of Belief Staking Positions */}
        <section className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2b2b2b] bg-[#151515] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-monument text-sm sm:text-base font-bold uppercase text-[#f0f0f0] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#ec6bff]" />
                ACTIVE PROOF OF BELIEF STAKING POSITIONS
              </h2>
              <p className="font-mono text-[11px] text-[#757575] mt-0.5">
                App-Layer Companion Vault positions distributing Meteora DBC fee revenue
              </p>
            </div>
            <span className="font-mono text-xs text-[#ec6bff]">
              {openPositions.length} ACTIVE LOCKS
            </span>
          </div>

          {openPositions.length === 0 ? (
            <div className="p-10 text-center font-mono text-xs text-[#757575]">
              <Lock className="w-6 h-6 text-[#525252] mx-auto mb-2" />
              No active PoB staking positions found for this wallet. Visit any token&apos;s{' '}
              <Link href="/pulse" className="text-[#04aef0] hover:underline">
                Trading Terminal → STAKING (PoB)
              </Link>{' '}
              tab to lock tokens and earn SOL fee share.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#2b2b2b] bg-[#131313] text-[10px] text-[#757575] uppercase">
                    <th className="py-3 px-4">TOKEN</th>
                    <th className="py-3 px-4 text-right">STAKED AMOUNT</th>
                    <th className="py-3 px-4">LOCK TIER</th>
                    <th className="py-3 px-4">UNLOCK</th>
                    <th className="py-3 px-4 text-right">CLAIMABLE SOL</th>
                    <th className="py-3 px-4 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f1f1f]">
                  {openPositions.map((pos) => {
                    const cd = formatCountdown(pos.unlocksAt);
                    const isBusy = busyPosId === pos.id;
                    return (
                      <tr key={pos.id} className="hover:bg-[#191919]">
                        <td className="py-3 px-4">
                          <Link
                            href={`/trade/${pos.mint}`}
                            className="font-bold text-[#04aef0] hover:underline"
                          >
                            ${pos.symbol}
                          </Link>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-[#f0f0f0]">
                          {formatTokens(pos.amount)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-[#d1157a]/20 text-[#ec6bff] text-[10px]">
                            {pos.lockDays}d · {pos.multiplier}x
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] ${
                              cd.unlocked ? 'text-[#bafa77]' : 'text-[#a6a6a6]'
                            }`}
                          >
                            {cd.unlocked ? (
                              <Unlock className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            {cd.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-[#bafa77]">
                          {pos.claimableQuote.toFixed(4)} SOL
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy || pos.claimableQuote <= 0}
                              onClick={() => handleStakingAction(pos.id, 'claim')}
                              className="px-2.5 py-1 rounded border border-[#4ec217]/50 bg-[#1a3102]/60 text-[#bafa77] hover:bg-[#1a3102] disabled:opacity-40 text-[10px] font-bold cursor-pointer"
                            >
                              CLAIM
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || !cd.unlocked}
                              onClick={() => handleStakingAction(pos.id, 'unstake')}
                              className="px-2.5 py-1 rounded border border-[#2b2b2b] bg-[#151515] text-[#bebebe] hover:text-white disabled:opacity-40 text-[10px] font-bold cursor-pointer"
                            >
                              {cd.unlocked ? 'WITHDRAW' : 'LOCKED'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center font-mono text-xs text-[#757575]">
          Loading Creator Dashboard...
        </div>
      }
    >
      <ProfileDashboardInner />
    </Suspense>
  );
}
