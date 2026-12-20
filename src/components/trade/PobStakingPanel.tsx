'use client';

import React, { useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import {
  Calculator,
  Clock,
  Coins,
  Lock,
  ShieldAlert,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  POB_LOCK_TIERS,
  type PrintrTokenRecord,
  type StakingLockDays,
  type StakingPositionRecord,
} from '@/types/printr';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';

interface PobStakingPanelProps {
  token: PrintrTokenRecord;
  positions: StakingPositionRecord[];
  onRefresh: () => void;
}

const DEMO_WALLET_FALLBACK = 'DemoBe1iever1111111111111111111111111111111';

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toFixed(0);
}

function formatCountdown(unlocksAt: number): { label: string; unlocked: boolean } {
  const diff = unlocksAt - Date.now();
  if (diff <= 0) return { label: 'UNLOCKED', unlocked: true };
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (days > 0) return { label: `${days}d ${hours}h left`, unlocked: false };
  return { label: `${hours}h ${mins}m left`, unlocked: false };
}

function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

export function PobStakingPanel({
  token,
  positions,
  onRefresh,
}: PobStakingPanelProps) {
  const { publicKey, connected } = useWallet();
  const { setVisible } = useWalletModal();
  const { solPriceUsd } = usePrintrNetwork();

  const [stakeAmountStr, setStakeAmountStr] = useState('500000');
  const [lockDays, setLockDays] = useState<StakingLockDays>(90);
  const [filterMine, setFilterMine] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyPositionId, setBusyPositionId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const activeOwner = publicKey?.toBase58() ?? (token.isDemo ? DEMO_WALLET_FALLBACK : null);

  const openPositions = useMemo(
    () => positions.filter((p) => !p.closed),
    [positions]
  );

  const totalStakedTokens = useMemo(
    () => openPositions.reduce((acc, p) => acc + p.amount, 0),
    [openPositions]
  );

  const totalWeightedStake = useMemo(() => {
    const fromPositions = openPositions.reduce((acc, p) => acc + p.weightedStake, 0);
    // Fallback baseline if pool has stakedSupplyPct seeded
    const baseline =
      (token.totalSupply * (token.stakedSupplyPct / 100)) * 1.45;
    return Math.max(fromPositions, baseline, 1);
  }, [openPositions, token.totalSupply, token.stakedSupplyPct]);

  const stakedSupplyPct = Math.max(
    token.stakedSupplyPct,
    (totalStakedTokens / Math.max(token.totalSupply, 1)) * 100
  );

  const customFeeRate =
    (token.isMigrated
      ? token.fees.customPostGradBps
      : token.fees.customCurveBps) / 10_000;
  const fees24hUsd =
    token.feeSink === 'stake_pool'
      ? Math.max(token.volume24hUsd * Math.max(customFeeRate, 0.004), 12)
      : token.volume24hUsd * customFeeRate;
  const fees24hSol = fees24hUsd / Math.max(solPriceUsd, 1);
  const totalFeesPaidSol = Math.max(
    token.totalFeesGeneratedQuote * 0.72,
    fees24hSol * 3.4
  );

  // Yield Calculator
  const selectedTier =
    POB_LOCK_TIERS.find((t) => t.days === lockDays) ?? POB_LOCK_TIERS[0];
  const parsedAmount = Math.max(0, Number(stakeAmountStr) || 0);
  const projectedWeightedStake = parsedAmount * selectedTier.multiplier;
  const projectedPoolSharePct =
    projectedWeightedStake > 0
      ? (projectedWeightedStake / (totalWeightedStake + projectedWeightedStake)) * 100
      : 0;
  const stakedUsdValue = parsedAmount * Math.max(token.priceUsd, 1e-8);
  const projectedDailyRewardUsd = (projectedPoolSharePct / 100) * fees24hUsd;
  const estApyPct =
    stakedUsdValue > 0
      ? Math.min(9999, ((projectedDailyRewardUsd * 365) / stakedUsdValue) * 100)
      : 0;

  const visiblePositions = useMemo(() => {
    if (!filterMine) return openPositions;
    if (!activeOwner) return [];
    return openPositions.filter((p) => p.owner === activeOwner);
  }, [openPositions, filterMine, activeOwner]);

  const handleStake = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    if (!connected && !token.isDemo) {
      setVisible(true);
      return;
    }
    if (parsedAmount <= 0) {
      setStatusMsg({ type: 'err', text: 'Enter a valid token amount to stake.' });
      return;
    }

    const owner = publicKey?.toBase58() ?? DEMO_WALLET_FALLBACK;
    setSubmitting(true);
    try {
      const res = await fetch('/api/staking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'stake',
          mint: token.mint,
          symbol: token.symbol,
          owner,
          amount: parsedAmount,
          lockDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Staking request failed');
      setStatusMsg({
        type: 'ok',
        text: `Staked ${formatCompact(parsedAmount)} $${token.symbol} for ${lockDays}d (${selectedTier.multiplier}x weight)!`,
      });
      onRefresh();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to stake tokens',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePositionAction = async (
    positionId: string,
    action: 'claim' | 'unstake'
  ) => {
    setBusyPositionId(positionId);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/staking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          positionId,
          owner: activeOwner ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${action}`);
      setStatusMsg({
        type: 'ok',
        text:
          action === 'claim'
            ? `Claimed SOL fee rewards for position ${positionId.slice(0, 8)}!`
            : `Withdrew unlocked principal + rewards!`,
      });
      onRefresh();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Action failed',
      });
    } finally {
      setBusyPositionId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Transparent Companion Vault Disclosure Banner */}
      <div className="rounded-lg border border-[#d1157a]/45 bg-[#d1157a]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-[#ec6bff] shrink-0" />
          <div className="font-mono text-xs">
            <span className="text-[#f0f0f0] font-bold tracking-wide">
              PRINTR COMPANION VAULT (APP-LAYER) — DISTRIBUTING METEORA DBC FEE BUDGET
            </span>
            <p className="text-[11px] text-[#bebebe] mt-0.5">
              Fees go to stakers, not creators — creators must also stake to earn a share. Lock weights (1.0x–2.5x) govern SOL fee distribution. No early unstaking permitted.
            </p>
          </div>
        </div>
        {token.feeSink !== 'stake_pool' && (
          <span className="font-mono text-[10px] px-2 py-1 rounded border border-[#f8ec1d]/40 bg-[#f8ec1d]/10 text-[#f8ec1d]">
            ACTIVE FEE MODEL: {token.feeSink.toUpperCase()}
          </span>
        )}
      </div>

      {/* Top 4 Telemetry Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">STAKED SUPPLY</div>
          <div className="text-lg font-bold text-[#f0f0f0] mt-1">
            {stakedSupplyPct.toFixed(2)}%
          </div>
          <div className="text-[10px] text-[#04aef0] mt-0.5">
            {formatCompact((token.totalSupply * stakedSupplyPct) / 100)} ${token.symbol}
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">24H FEES EARNED</div>
          <div className="text-lg font-bold text-[#bafa77] mt-1">
            {fees24hSol.toFixed(3)} SOL
          </div>
          <div className="text-[10px] text-[#a6a6a6] mt-0.5">
            ≈ ${fees24hUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })} USD
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">TOTAL FEES PAID</div>
          <div className="text-lg font-bold text-[#f0f0f0] mt-1">
            {totalFeesPaidSol.toFixed(2)} SOL
          </div>
          <div className="text-[10px] text-[#a6a6a6] mt-0.5">
            ≈ ${(totalFeesPaidSol * solPriceUsd).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">TOTAL WEIGHTED STAKE</div>
          <div className="text-lg font-bold text-[#ec6bff] mt-1">
            {formatCompact(totalWeightedStake)}
          </div>
          <div className="text-[10px] text-[#757575] mt-0.5">
            {openPositions.length} active lock positions
          </div>
        </div>
      </div>

      {/* Stake Form + Yield Calculator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <form
          onSubmit={handleStake}
          className="xl:col-span-6 rounded-lg border border-[#2b2b2b] bg-[#101010] p-4 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold text-[#f0f0f0] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#ec6bff]" />
              STAKE ${token.symbol} &amp; LOCK DURATION
            </span>
            <span className="font-mono text-[10px] text-[#757575]">
              UP TO 2.5x WEIGHT
            </span>
          </div>

          {/* Amount Input */}
          <div className="rounded-md border border-[#2b2b2b] bg-[#191919] p-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-[#757575] mb-1.5">
              <span>STAKE AMOUNT</span>
              <span>≈ ${stakedUsdValue.toFixed(2)} USD</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                step="any"
                value={stakeAmountStr}
                onChange={(e) => setStakeAmountStr(e.target.value)}
                placeholder="0"
                className="w-full bg-transparent font-mono text-xl font-bold text-[#f0f0f0] focus:outline-none"
              />
              <span className="font-mono text-xs px-2 py-1 rounded bg-[#101010] border border-[#2b2b2b] text-[#bebebe] shrink-0">
                ${token.symbol}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 mt-2.5 font-mono text-[10px]">
              {[100_000, 500_000, 1_000_000, 5_000_000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setStakeAmountStr(String(preset))}
                  className="py-1 rounded border border-[#2b2b2b] bg-[#101010] text-[#a6a6a6] hover:text-[#f0f0f0] hover:border-[#3f3f3f] transition-colors cursor-pointer"
                >
                  {formatCompact(preset)}
                </button>
              ))}
            </div>
          </div>

          {/* Lock Duration Selector Grid */}
          <div>
            <div className="font-mono text-[11px] text-[#a6a6a6] mb-2">
              SELECT FIXED LOCK PERIOD (MULTIPLIER)
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 font-mono">
              {POB_LOCK_TIERS.map((tier) => {
                const active = lockDays === tier.days;
                return (
                  <button
                    key={tier.days}
                    type="button"
                    onClick={() => setLockDays(tier.days)}
                    className={`rounded-md border px-2 py-2 text-center transition-all cursor-pointer ${
                      active
                        ? 'border-[#d1157a] bg-[#d1157a]/20 text-[#f0f0f0]'
                        : 'border-[#2b2b2b] bg-[#151515] text-[#757575] hover:border-[#3f3f3f] hover:text-[#bebebe]'
                    }`}
                  >
                    <div className="text-xs font-bold">{tier.days}d</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        active ? 'text-[#f8ec1d] font-bold' : 'text-[#a6a6a6]'
                      }`}
                    >
                      {tier.multiplier.toFixed(2).replace(/\.00$/, '.0')}x
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Yield Calculator Readout */}
          <div className="rounded-md border border-[#2b2b2b] bg-[#151515] p-3 font-mono text-xs flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#04aef0] font-semibold mb-1">
              <Calculator className="w-3.5 h-3.5" />
              INTERACTIVE YIELD CALCULATOR
            </div>
            <div className="flex justify-between">
              <span className="text-[#757575]">Weighted Stake</span>
              <span className="text-[#f0f0f0] font-semibold">
                {formatCompact(projectedWeightedStake)} ({selectedTier.multiplier}x)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#757575]">Projected Pool Share</span>
              <span className="text-[#04aef0] font-semibold">
                {projectedPoolSharePct.toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#757575]">Est. Daily Reward</span>
              <span className="text-[#bafa77]">
                {(projectedDailyRewardUsd / Math.max(solPriceUsd, 1)).toFixed(4)} SOL
                <span className="text-[#757575] ml-1">
                  (${projectedDailyRewardUsd.toFixed(2)})
                </span>
              </span>
            </div>
            <div className="flex justify-between border-t border-[#242424] pt-1.5 mt-0.5">
              <span className="text-[#a6a6a6]">Est. APY</span>
              <span className="text-[#bafa77] font-bold text-sm">
                {estApyPct.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#757575]">
            <ShieldAlert className="w-3.5 h-3.5 text-[#f8ec1d] shrink-0" />
            <span>
              Unlocks on{' '}
              {new Date(Date.now() + lockDays * 86_400_000).toLocaleDateString()}.
              Early unstaking is disabled by Proof of Belief rules.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-lg font-mono text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#04aef0] via-[#d1157a] to-[#f8ec1d] text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {submitting
              ? 'STAKING POSITION...'
              : connected
                ? `STAKE ${formatCompact(parsedAmount)} $${token.symbol} (${lockDays}D · ${selectedTier.multiplier}x)`
                : token.isDemo
                  ? `DEMO STAKE ${formatCompact(parsedAmount)} $${token.symbol}`
                  : 'CONNECT WALLET TO STAKE'}
          </button>

          {statusMsg && (
            <div
              className={`rounded border px-3 py-2 font-mono text-xs ${
                statusMsg.type === 'ok'
                  ? 'border-[#4ec217]/50 bg-[#1a3102]/60 text-[#bafa77]'
                  : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </form>

        {/* Active Positions Table */}
        <div className="xl:col-span-6 rounded-lg border border-[#2b2b2b] bg-[#101010] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#f0f0f0] flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-[#f8ec1d]" />
              ACTIVE PoB POSITIONS ({visiblePositions.length})
            </span>
            <div className="flex items-center rounded border border-[#2b2b2b] bg-[#151515] p-0.5 font-mono text-[10px]">
              <button
                type="button"
                onClick={() => setFilterMine(false)}
                className={`px-2 py-0.5 rounded-sm cursor-pointer ${
                  !filterMine
                    ? 'bg-[#2b2b2b] text-[#f0f0f0]'
                    : 'text-[#757575] hover:text-[#bebebe]'
                }`}
              >
                ALL
              </button>
              <button
                type="button"
                onClick={() => setFilterMine(true)}
                className={`px-2 py-0.5 rounded-sm cursor-pointer ${
                  filterMine
                    ? 'bg-[#2b2b2b] text-[#f0f0f0]'
                    : 'text-[#757575] hover:text-[#bebebe]'
                }`}
              >
                MY POSITIONS
              </button>
            </div>
          </div>

          {visiblePositions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center font-mono text-xs text-[#757575] border border-dashed border-[#2b2b2b] rounded-lg">
              <Lock className="w-6 h-6 text-[#525252] mb-2" />
              <p>No active Proof of Belief positions yet.</p>
              <p className="text-[11px] mt-1">
                Stake ${token.symbol} on the left to start earning SOL fee shares.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[420px] overflow-y-auto pr-1">
              {visiblePositions.map((pos) => {
                const cd = formatCountdown(pos.unlocksAt);
                const sharePct =
                  (pos.weightedStake / Math.max(totalWeightedStake, 1)) * 100;
                const isMine = activeOwner === pos.owner;
                const isBusy = busyPositionId === pos.id;

                return (
                  <div
                    key={pos.id}
                    className="rounded-md border border-[#2b2b2b] bg-[#151515] p-3 font-mono text-xs flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[#f0f0f0] font-bold">
                          {formatCompact(pos.amount)} ${pos.symbol}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#d1157a]/20 text-[#ec6bff] text-[10px]">
                          {pos.lockDays}d · {pos.multiplier}x
                        </span>
                        {isMine && (
                          <span className="px-1.5 py-0.5 rounded bg-[#04aef0]/20 text-[#04aef0] text-[10px]">
                            YOU
                          </span>
                        )}
                      </div>
                      <span
                        className={`flex items-center gap-1 text-[10px] ${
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
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#101010] rounded px-2.5 py-1.5 border border-[#1f1f1f]">
                      <div>
                        <div className="text-[9px] text-[#757575]">STAKER</div>
                        <div className="text-[#bebebe]">{shortAddr(pos.owner)}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#757575]">POOL SHARE</div>
                        <div className="text-[#04aef0]">{sharePct.toFixed(2)}%</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[9px] text-[#757575]">CLAIMABLE</div>
                        <div className="text-[#bafa77] font-semibold">
                          {pos.claimableQuote.toFixed(4)} SOL
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={isBusy || pos.claimableQuote <= 0}
                        onClick={() => handlePositionAction(pos.id, 'claim')}
                        className="flex-1 py-1.5 rounded border border-[#4ec217]/50 bg-[#1a3102]/50 text-[#bafa77] hover:bg-[#1a3102] disabled:opacity-40 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        {isBusy ? 'PROCESSING...' : 'CLAIM REWARDS'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !cd.unlocked}
                        onClick={() => handlePositionAction(pos.id, 'unstake')}
                        title={
                          cd.unlocked
                            ? 'Withdraw principal + rewards'
                            : 'Locked until unlock date'
                        }
                        className="flex-1 py-1.5 rounded border border-[#2b2b2b] bg-[#191919] text-[#bebebe] hover:border-[#3f3f3f] hover:text-[#f0f0f0] disabled:opacity-40 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        {cd.unlocked ? 'WITHDRAW' : 'LOCKED'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
