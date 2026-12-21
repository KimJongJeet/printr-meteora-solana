'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  POB_LOCK_TIERS,
  type PrintrTokenRecord,
  type StakingLockDays,
  type StakingPositionRecord,
} from '@/types/printr';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { getExplorerUrl } from '@/lib/solana/constants';
import {
  buildClaimPobRewardsTx,
  buildDepositRewardsTx,
  buildInitializeStakePoolTx,
  buildStakeTokensTx,
  buildUnstakeTokensTx,
  computePendingRewardsLamports,
  derivePobPoolPdas,
  fetchOnChainPositionsForPool,
  fetchOnChainStakePoolState,
  generateOnChainPositionId,
  getPobProgramId,
  isOnChainPobConfigured,
  POB_REFERENCE_PROGRAM_ID,
  type OnChainStakePoolState,
  type OnChainStakePositionState,
} from '@/lib/solana/pob-staking';
import {
  buildRouteFeesToPobTx,
  deriveFeeRouterPda,
  isPrintrProtocolConfigured,
} from '@/lib/solana/printr-protocol';

interface PobStakingPanelProps {
  token: PrintrTokenRecord;
  positions: StakingPositionRecord[];
  onRefresh: () => void;
}

interface DisplayPosition extends StakingPositionRecord {
  isOnChainPosition?: boolean;
  onChainPositionId?: bigint;
  onChainAddress?: string;
}

const DEMO_WALLET_FALLBACK = 'DemoBe1iever1111111111111111111111111111111';
const DEFAULT_TOKEN_DECIMALS = 6;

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

function toRawTokenAmount(uiAmount: number, decimals: number): bigint {
  const factor = 10 ** decimals;
  return BigInt(Math.max(0, Math.round(uiAmount * factor)));
}

function fromRawTokenAmount(raw: bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

export function PobStakingPanel({
  token,
  positions,
  onRefresh,
}: PobStakingPanelProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { network, solPriceUsd } = usePrintrNetwork();

  const [stakeAmountStr, setStakeAmountStr] = useState('500000');
  const [lockDays, setLockDays] = useState<StakingLockDays>(90);
  const [filterMine, setFilterMine] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [initializingPool, setInitializingPool] = useState(false);
  const [depositingRewards, setDepositingRewards] = useState(false);
  const [routingFees, setRoutingFees] = useState(false);
  const [depositSolStr, setDepositSolStr] = useState('0.05');
  const [busyPositionId, setBusyPositionId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
    txSig?: string;
  } | null>(null);

  // On-chain Proof-of-Belief vault state
  const configuredProgramId = useMemo(() => getPobProgramId(network), [network]);
  const protocolConfigured = useMemo(() => isPrintrProtocolConfigured(network), [network]);
  const liveAnchorMode = Boolean(isOnChainPobConfigured(network) && token.isOnChain);

  const pdaBundle = useMemo(() => {
    try {
      return derivePobPoolPdas(
        token.mint,
        configuredProgramId ?? POB_REFERENCE_PROGRAM_ID
      );
    } catch {
      return null;
    }
  }, [token.mint, configuredProgramId]);

  const feeRouterPda = useMemo(() => {
    try {
      return deriveFeeRouterPda(
        new PublicKey(token.mint),
        configuredProgramId ?? undefined
      )[0];
    } catch {
      return null;
    }
  }, [token.mint, configuredProgramId]);

  const [onChainPool, setOnChainPool] = useState<OnChainStakePoolState | null>(
    null
  );
  const [onChainPositions, setOnChainPositions] = useState<
    OnChainStakePositionState[]
  >([]);
  const [loadingOnChain, setLoadingOnChain] = useState(false);
  const [tokenDecimals, setTokenDecimals] = useState(DEFAULT_TOKEN_DECIMALS);

  const refreshOnChainState = useCallback(async () => {
    if (!liveAnchorMode || !configuredProgramId) {
      setOnChainPool(null);
      setOnChainPositions([]);
      return;
    }
    setLoadingOnChain(true);
    try {
      const [poolState, mintInfo] = await Promise.all([
        fetchOnChainStakePoolState(connection, token.mint, configuredProgramId),
        connection
          .getParsedAccountInfo(new PublicKey(token.mint), 'confirmed')
          .catch(() => null),
      ]);

      const parsedData = mintInfo?.value?.data;
      if (
        parsedData &&
        typeof parsedData === 'object' &&
        'parsed' in parsedData &&
        typeof parsedData.parsed?.info?.decimals === 'number'
      ) {
        setTokenDecimals(parsedData.parsed.info.decimals);
      }

      setOnChainPool(poolState);
      if (poolState) {
        const chainPos = await fetchOnChainPositionsForPool(
          connection,
          token.mint,
          configuredProgramId
        );
        setOnChainPositions(chainPos);
      } else {
        setOnChainPositions([]);
      }
    } catch {
      // RPC transient failure — keep previous snapshot
    } finally {
      setLoadingOnChain(false);
    }
  }, [liveAnchorMode, configuredProgramId, connection, token.mint]);

  useEffect(() => {
    void refreshOnChainState();
  }, [refreshOnChainState]);

  const handleCopy = (label: string, value: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(value);
    setCopiedKey(label);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === label ? null : prev));
    }, 1500);
  };

  const activeOwner =
    publicKey?.toBase58() ?? (token.isDemo ? DEMO_WALLET_FALLBACK : null);

  // Merge on-chain Anchor positions (when in live mode) with Neon-persisted positions
  const openPositions: DisplayPosition[] = useMemo(() => {
    if (liveAnchorMode && onChainPool && onChainPositions.length > 0) {
      return onChainPositions
        .filter((p) => !p.closed)
        .map((p) => {
          const pendingLamports = computePendingRewardsLamports(p, onChainPool);
          const validDays = (
            [7, 14, 30, 60, 90, 180].includes(p.lockDays) ? p.lockDays : 30
          ) as StakingLockDays;
          return {
            id: `pda-${p.positionId.toString()}`,
            mint: token.mint,
            symbol: token.symbol,
            owner: p.owner.toBase58(),
            amount: fromRawTokenAmount(p.amountRaw, tokenDecimals),
            lockDays: validDays,
            multiplier: p.multiplierBps / 100,
            weightedStake: fromRawTokenAmount(p.weightedStakeRaw, tokenDecimals),
            createdAt: p.createdAtSec * 1000,
            unlocksAt: p.unlocksAtSec * 1000,
            claimableQuote: Number(pendingLamports) / LAMPORTS_PER_SOL,
            claimedQuote: Number(p.claimedLamports) / LAMPORTS_PER_SOL,
            closed: p.closed,
            isOnChainPosition: true,
            onChainPositionId: p.positionId,
            onChainAddress: p.address.toBase58(),
          };
        });
    }
    return positions.filter((p) => !p.closed);
  }, [
    liveAnchorMode,
    onChainPool,
    onChainPositions,
    positions,
    token.mint,
    token.symbol,
    tokenDecimals,
  ]);

  const totalStakedTokens = useMemo(() => {
    if (liveAnchorMode && onChainPool) {
      return fromRawTokenAmount(onChainPool.totalStakedRaw, tokenDecimals);
    }
    return openPositions.reduce((acc, p) => acc + p.amount, 0);
  }, [liveAnchorMode, onChainPool, openPositions, tokenDecimals]);

  const totalWeightedStake = useMemo(() => {
    if (liveAnchorMode && onChainPool && onChainPool.totalWeightedStakeRaw > 0n) {
      return fromRawTokenAmount(onChainPool.totalWeightedStakeRaw, tokenDecimals);
    }
    const fromPositions = openPositions.reduce(
      (acc, p) => acc + p.weightedStake,
      0
    );
    const baseline = token.totalSupply * (token.stakedSupplyPct / 100) * 1.45;
    return Math.max(fromPositions, baseline, 1);
  }, [
    liveAnchorMode,
    onChainPool,
    openPositions,
    token.totalSupply,
    token.stakedSupplyPct,
    tokenDecimals,
  ]);

  const stakedSupplyPct = Math.max(
    liveAnchorMode && onChainPool ? 0 : token.stakedSupplyPct,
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
  const totalFeesPaidSol =
    liveAnchorMode && onChainPool
      ? onChainPool.totalRewardsDepositedSol
      : Math.max(token.totalFeesGeneratedQuote * 0.72, fees24hSol * 3.4);

  // Yield Calculator
  const selectedTier =
    POB_LOCK_TIERS.find((t) => t.days === lockDays) ?? POB_LOCK_TIERS[0];
  const parsedAmount = Math.max(0, Number(stakeAmountStr) || 0);
  const projectedWeightedStake = parsedAmount * selectedTier.multiplier;
  const projectedPoolSharePct =
    projectedWeightedStake > 0
      ? (projectedWeightedStake /
          (totalWeightedStake + projectedWeightedStake)) *
        100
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

  // 1-Click On-Chain Anchor Pool Initialization
  const handleInitializeOnChainPool = async () => {
    setStatusMsg(null);
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    if (!configuredProgramId) return;

    setInitializingPool(true);
    try {
      const { transaction, blockhash, lastValidBlockHeight, pdas } =
        await buildInitializeStakePoolTx({
          connection,
          mint: token.mint,
          payer: publicKey,
          programId: configuredProgramId,
        });

      const sig = await sendTransaction(transaction, connection);
      await connection.confirmTransaction(
        { signature: sig, blockhash, lastValidBlockHeight },
        'confirmed'
      );

      setStatusMsg({
        type: 'ok',
        text: `Initialized on-chain staking pool ${shortAddr(pdas.stakePool.toBase58())}!`,
        txSig: sig,
      });
      await refreshOnChainState();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to initialize on-chain staking pool',
      });
    } finally {
      setInitializingPool(false);
    }
  };

  // Permissionless crank: route accrued SOL fees from Fee Router PDA into Reward Vault PDA
  const handleRouteFeesToStakers = async () => {
    setStatusMsg(null);
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    if (!protocolConfigured) return;

    setRoutingFees(true);
    try {
      const tx = await buildRouteFeesToPobTx({
        connection,
        mint: new PublicKey(token.mint),
        cranker: publicKey,
        programId: configuredProgramId ?? undefined,
      });
      let blockhash = tx.recentBlockhash;
      let lastValidBlockHeight = tx.lastValidBlockHeight;
      if (!blockhash || lastValidBlockHeight === undefined) {
        const latest = await connection.getLatestBlockhash('confirmed');
        blockhash = latest.blockhash;
        lastValidBlockHeight = latest.lastValidBlockHeight;
        tx.recentBlockhash = blockhash;
        tx.lastValidBlockHeight = lastValidBlockHeight;
      }
      if (!tx.feePayer) {
        tx.feePayer = publicKey;
      }

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(
        {
          signature: sig,
          blockhash,
          lastValidBlockHeight,
        },
        'confirmed'
      );

      setStatusMsg({
        type: 'ok',
        text: 'Routed accrued SOL fees from Fee Router into the staker reward vault!',
        txSig: sig,
      });
      await refreshOnChainState();
      onRefresh();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to route fees to stakers',
      });
    } finally {
      setRoutingFees(false);
    }
  };

  // Deposit SOL Rewards into On-Chain RewardVault PDA
  const handleDepositRewards = async () => {
    setStatusMsg(null);
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    if (!configuredProgramId) return;

    const solAmt = Number(depositSolStr);
    if (!Number.isFinite(solAmt) || solAmt <= 0) {
      setStatusMsg({ type: 'err', text: 'Enter a valid SOL amount to deposit.' });
      return;
    }

    setDepositingRewards(true);
    try {
      const lamports = BigInt(Math.max(1, Math.round(solAmt * LAMPORTS_PER_SOL)));
      const { transaction, blockhash, lastValidBlockHeight } =
        await buildDepositRewardsTx({
          connection,
          mint: token.mint,
          depositor: publicKey,
          lamports,
          programId: configuredProgramId,
        });

      const sig = await sendTransaction(transaction, connection);
      await connection.confirmTransaction(
        { signature: sig, blockhash, lastValidBlockHeight },
        'confirmed'
      );

      setStatusMsg({
        type: 'ok',
        text: `Deposited ${solAmt} SOL fee rewards into the staking reward vault!`,
        txSig: sig,
      });
      await refreshOnChainState();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to deposit SOL rewards on-chain',
      });
    } finally {
      setDepositingRewards(false);
    }
  };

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
      let txSig: string | undefined;

      if (liveAnchorMode && configuredProgramId && publicKey) {
        if (!onChainPool) {
          throw new Error(
            'On-chain staking pool is not initialized yet. Click "INITIALIZE ON-CHAIN STAKE POOL" first.'
          );
        }
        const positionId = generateOnChainPositionId();
        const amountRaw = toRawTokenAmount(parsedAmount, tokenDecimals);
        const { transaction, blockhash, lastValidBlockHeight } =
          await buildStakeTokensTx({
            connection,
            mint: token.mint,
            owner: publicKey,
            amountRaw,
            lockDays,
            positionId,
            programId: configuredProgramId,
          });

        txSig = await sendTransaction(transaction, connection);
        await connection.confirmTransaction(
          { signature: txSig, blockhash, lastValidBlockHeight },
          'confirmed'
        );
      }

      // Sync receipt / persist position in Neon companion registry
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
          txSignature: txSig,
        }),
      });
      const data = await res.json();
      if (!res.ok && !txSig) {
        throw new Error(data.error || 'Staking request failed');
      }

      setStatusMsg({
        type: 'ok',
        text: txSig
          ? `Staked ${formatCompact(parsedAmount)} $${token.symbol} on-chain (${lockDays}d · ${selectedTier.multiplier}x)!`
          : `Staked ${formatCompact(parsedAmount)} $${token.symbol} for ${lockDays}d (${selectedTier.multiplier}x weight)!`,
        txSig,
      });
      await refreshOnChainState();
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
    pos: DisplayPosition,
    action: 'claim' | 'unstake'
  ) => {
    setBusyPositionId(pos.id);
    setStatusMsg(null);
    try {
      let txSig: string | undefined;

      if (
        liveAnchorMode &&
        configuredProgramId &&
        pos.isOnChainPosition &&
        pos.onChainPositionId !== undefined
      ) {
        if (!connected || !publicKey) {
          setVisible(true);
          return;
        }
        const built =
          action === 'claim'
            ? await buildClaimPobRewardsTx({
                connection,
                mint: token.mint,
                owner: publicKey,
                positionId: pos.onChainPositionId,
                programId: configuredProgramId,
              })
            : await buildUnstakeTokensTx({
                connection,
                mint: token.mint,
                owner: publicKey,
                positionId: pos.onChainPositionId,
                programId: configuredProgramId,
              });

        txSig = await sendTransaction(built.transaction, connection);
        await connection.confirmTransaction(
          {
            signature: txSig,
            blockhash: built.blockhash,
            lastValidBlockHeight: built.lastValidBlockHeight,
          },
          'confirmed'
        );

        // Best-effort sync to companion API if matching position exists
        await fetch('/api/staking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            positionId: pos.id,
            owner: publicKey.toBase58(),
            txSignature: txSig,
          }),
        }).catch(() => undefined);

        setStatusMsg({
          type: 'ok',
          text:
            action === 'claim'
              ? `Claimed on-chain SOL rewards for position #${pos.onChainPositionId.toString().slice(-6)}!`
              : `Withdrew unlocked SPL principal + SOL rewards on-chain!`,
          txSig,
        });
        await refreshOnChainState();
        onRefresh();
        return;
      }

      const res = await fetch('/api/staking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          positionId: pos.id,
          owner: activeOwner ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${action}`);
      setStatusMsg({
        type: 'ok',
        text:
          action === 'claim'
            ? `Claimed SOL fee rewards for position ${pos.id.slice(0, 8)}!`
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
      {/* Execution Mode & Anchor PDA Status Banner */}
      <div
        className={`rounded-lg border px-4 py-3 flex flex-col gap-3 ${
          liveAnchorMode
            ? 'border-[#04aef0]/50 bg-[#04aef0]/10'
            : 'border-[#d1157a]/45 bg-[#d1157a]/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {liveAnchorMode ? (
              <ShieldCheck className="w-4 h-4 text-[#04aef0] shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#ec6bff] shrink-0" />
            )}
            <div className="font-mono text-xs">
              <span className="text-[#f0f0f0] font-bold tracking-wide">
                {liveAnchorMode
                  ? 'PROOF OF BELIEF STAKING · ON-CHAIN VAULT'
                  : 'PROOF OF BELIEF STAKING · PRINTR V2'}
              </span>
              <p className="text-[11px] text-[#bebebe] mt-0.5">
                Fees go to stakers, not creators — creators must also stake to
                earn a share. Lock weights (1.0x–2.5x) govern SOL fee
                distribution. No early unstaking permitted.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {token.feeSink !== 'stake_pool' && (
              <span className="font-mono text-[10px] px-2 py-1 rounded border border-[#f8ec1d]/40 bg-[#f8ec1d]/10 text-[#f8ec1d]">
                ACTIVE FEE MODEL: {token.feeSink.toUpperCase()}
              </span>
            )}
            <button
              type="button"
              onClick={() => setInspectorOpen((prev) => !prev)}
              className="font-mono text-[10px] px-2.5 py-1 rounded border border-[#2b2b2b] bg-[#101010] text-[#bebebe] hover:text-[#f0f0f0] hover:border-[#3f3f3f] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Layers className="w-3 h-3 text-[#04aef0]" />
              VAULT DETAILS
              {inspectorOpen ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {/* Always-visible Derived Anchor PDAs strip */}
        {pdaBundle && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-[#2b2b2b]/80 font-mono text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[#757575]">STAKE POOL PDA:</span>
              <a
                href={getExplorerUrl(
                  'address',
                  pdaBundle.stakePool.toBase58(),
                  network
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#04aef0] hover:underline flex items-center gap-1"
              >
                {shortAddr(pdaBundle.stakePool.toBase58())}
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() =>
                  handleCopy('pool', pdaBundle.stakePool.toBase58())
                }
                className="text-[#757575] hover:text-[#f0f0f0] cursor-pointer"
                title="Copy StakePool PDA"
              >
                {copiedKey === 'pool' ? (
                  <Check className="w-3 h-3 text-[#bafa77]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[#757575]">REWARD VAULT PDA:</span>
              <a
                href={getExplorerUrl(
                  'address',
                  pdaBundle.rewardVault.toBase58(),
                  network
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#bafa77] hover:underline flex items-center gap-1"
              >
                {shortAddr(pdaBundle.rewardVault.toBase58())}
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() =>
                  handleCopy('reward', pdaBundle.rewardVault.toBase58())
                }
                className="text-[#757575] hover:text-[#f0f0f0] cursor-pointer"
                title="Copy RewardVault PDA"
              >
                {copiedKey === 'reward' ? (
                  <Check className="w-3 h-3 text-[#bafa77]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </div>

            {liveAnchorMode && (
              <div className="ml-auto flex items-center gap-2">
                {loadingOnChain ? (
                  <span className="text-[10px] text-[#a6a6a6] flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    SYNCING RPC...
                  </span>
                ) : onChainPool ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#1a3102] border border-[#4ec217]/50 text-[#bafa77]">
                      POOL ACTIVE · {onChainPool.rewardVaultBalanceSol.toFixed(4)}{' '}
                      SOL VAULT
                    </span>
                    {protocolConfigured && (
                      <button
                        type="button"
                        disabled={
                          routingFees || onChainPool.totalWeightedStakeRaw === 0n
                        }
                        onClick={handleRouteFeesToStakers}
                        title={
                          onChainPool.totalWeightedStakeRaw === 0n
                            ? 'Requires at least one active stake position'
                            : 'Sweep accrued SOL from Fee Router PDA into the Reward Vault'
                        }
                        className="text-[10px] px-2.5 py-1 rounded border border-[#04aef0]/60 bg-[#04aef0]/15 text-[#04aef0] font-bold hover:bg-[#04aef0]/25 disabled:opacity-40 flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Zap className="w-3 h-3" />
                        {routingFees ? 'ROUTING FEES...' : 'ROUTE FEES TO STAKERS'}
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={initializingPool}
                    onClick={handleInitializeOnChainPool}
                    className="text-[10px] px-2.5 py-1 rounded bg-[#04aef0] text-black font-bold hover:opacity-90 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                  >
                    <PlusCircle className="w-3 h-3" />
                    {initializingPool
                      ? 'INITIALIZING...'
                      : 'INITIALIZE ON-CHAIN STAKE POOL'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Collapsible Staking Vault Addresses */}
        {inspectorOpen && pdaBundle && (
          <div className="rounded-md border border-[#2b2b2b] bg-[#101010] p-3 font-mono text-[11px] flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242424] pb-2">
              <span className="text-[#f0f0f0] font-bold">
                STAKING VAULT ADDRESSES
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded border border-[#04aef0]/40 bg-[#04aef0]/10 text-[#04aef0]">
                {liveAnchorMode
                  ? `ON-CHAIN VAULT (${network.toUpperCase()})`
                  : `PRINTR V2 VAULT (${network.toUpperCase()})`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {[
                {
                  key: 'program',
                  label: 'STAKING PROGRAM',
                  seed: 'Printr Proof of Belief Program',
                  value: pdaBundle.programId.toBase58(),
                },
                {
                  key: 'stakePool',
                  label: 'STAKE POOL PDA',
                  seed: 'Token staking pool account',
                  value: pdaBundle.stakePool.toBase58(),
                },
                {
                  key: 'stakeVault',
                  label: 'SPL STAKE VAULT PDA',
                  seed: 'Locked token custody vault',
                  value: pdaBundle.stakeVault.toBase58(),
                },
                {
                  key: 'rewardVault',
                  label: 'SOL REWARD VAULT PDA',
                  seed: 'Accrued SOL fee distribution vault',
                  value: pdaBundle.rewardVault.toBase58(),
                },
                ...(feeRouterPda
                  ? [
                      {
                        key: 'feeRouter',
                        label: 'FEE ROUTER PDA',
                        seed: 'Immutable on-chain fee routing vault',
                        value: feeRouterPda.toBase58(),
                      },
                    ]
                  : []),
              ].map((item) => (
                <div
                  key={item.key}
                  className="rounded border border-[#242424] bg-[#151515] px-2.5 py-2 flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#a6a6a6]">{item.label}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(item.key, item.value)}
                        className="text-[#757575] hover:text-[#f0f0f0] cursor-pointer"
                        title={`Copy ${item.label}`}
                      >
                        {copiedKey === item.key ? (
                          <Check className="w-3 h-3 text-[#bafa77]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <a
                        href={getExplorerUrl('address', item.value, network)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#04aef0] hover:underline"
                        title="Open in Solana Explorer"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                  <div className="text-[#f0f0f0] text-[10px] break-all">
                    {item.value}
                  </div>
                  <div className="text-[9px] text-[#757575]">{item.seed}</div>
                </div>
              ))}
            </div>

            {liveAnchorMode && onChainPool && (
              <div className="flex flex-col gap-2.5 pt-2 border-t border-[#242424]">
                {protocolConfigured && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#242424]/70">
                    <div className="text-[10px] text-[#a6a6a6]">
                      PERMISSIONLESS FEE ROUTER CRANK (SWEEPS FEE ROUTER SOL INTO
                      STAKER REWARD VAULT):
                    </div>
                    <button
                      type="button"
                      disabled={
                        routingFees || onChainPool.totalWeightedStakeRaw === 0n
                      }
                      onClick={handleRouteFeesToStakers}
                      title={
                        onChainPool.totalWeightedStakeRaw === 0n
                          ? 'Requires at least one active stake position'
                          : 'Sweep accrued SOL from Fee Router PDA into the Reward Vault'
                      }
                      className="px-2.5 py-1 rounded border border-[#04aef0]/60 bg-[#04aef0]/15 text-[#04aef0] hover:bg-[#04aef0]/25 disabled:opacity-40 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3 h-3" />
                      {routingFees ? 'ROUTING FEES...' : 'ROUTE FEES TO STAKERS'}
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] text-[#a6a6a6]">
                    DEPOSIT SOL FEES DIRECTLY INTO REWARD VAULT PDA (DISTRIBUTES TO{' '}
                    {onChainPool.openPositions.toString()} STAKERS):
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0.001"
                      step="0.01"
                      value={depositSolStr}
                      onChange={(e) => setDepositSolStr(e.target.value)}
                      className="w-24 rounded border border-[#2b2b2b] bg-[#191919] px-2 py-1 text-xs text-[#f0f0f0] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        depositingRewards || onChainPool.totalWeightedStakeRaw === 0n
                      }
                      onClick={handleDepositRewards}
                      className="px-2.5 py-1 rounded border border-[#4ec217]/50 bg-[#1a3102]/70 text-[#bafa77] hover:bg-[#1a3102] disabled:opacity-40 text-[10px] font-bold cursor-pointer"
                    >
                      {depositingRewards ? 'DEPOSITING...' : 'DEPOSIT SOL REWARDS'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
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
            {formatCompact((token.totalSupply * stakedSupplyPct) / 100)} $
            {token.symbol}
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">
            24H FEES EARNED
          </div>
          <div className="text-lg font-bold text-[#bafa77] mt-1">
            {fees24hSol.toFixed(3)} SOL
          </div>
          <div className="text-[10px] text-[#a6a6a6] mt-0.5">
            ≈ ${fees24hUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}{' '}
            USD
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">
            {liveAnchorMode && onChainPool
              ? 'ON-CHAIN REWARDS DEPOSITED'
              : 'TOTAL FEES PAID'}
          </div>
          <div className="text-lg font-bold text-[#f0f0f0] mt-1">
            {totalFeesPaidSol.toFixed(3)} SOL
          </div>
          <div className="text-[10px] text-[#a6a6a6] mt-0.5">
            ≈ $
            {(totalFeesPaidSol * solPriceUsd).toLocaleString(undefined, {
              maximumFractionDigits: 0,
            })}
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono">
          <div className="text-[10px] text-[#757575] uppercase">
            TOTAL WEIGHTED STAKE
          </div>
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
                {formatCompact(projectedWeightedStake)} ({selectedTier.multiplier}
                x)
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
                {(projectedDailyRewardUsd / Math.max(solPriceUsd, 1)).toFixed(4)}{' '}
                SOL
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
              {new Date(
                Date.now() + lockDays * 86_400_000
              ).toLocaleDateString()}
              . Early unstaking is disabled by Proof of Belief rules.
            </span>
          </div>

          {liveAnchorMode && !onChainPool ? (
            <button
              type="button"
              disabled={initializingPool}
              onClick={handleInitializeOnChainPool}
              className="w-full py-3 rounded-lg font-mono text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#04aef0] via-[#d1157a] to-[#f8ec1d] text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {initializingPool
                ? 'INITIALIZING ON-CHAIN STAKE POOL...'
                : connected
                  ? 'INITIALIZE ON-CHAIN STAKE POOL'
                  : 'CONNECT WALLET TO INITIALIZE POOL'}
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-lg font-mono text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#04aef0] via-[#d1157a] to-[#f8ec1d] text-black hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {submitting
                ? liveAnchorMode
                  ? 'SIGNING STAKE TRANSACTION...'
                  : 'STAKING POSITION...'
                : connected
                  ? liveAnchorMode
                    ? `STAKE ON-CHAIN ${formatCompact(parsedAmount)} $${token.symbol} (${lockDays}D · ${selectedTier.multiplier}x)`
                    : `STAKE ${formatCompact(parsedAmount)} $${token.symbol} (${lockDays}D · ${selectedTier.multiplier}x)`
                  : token.isDemo
                    ? `DEMO STAKE ${formatCompact(parsedAmount)} $${token.symbol}`
                    : 'CONNECT WALLET TO STAKE'}
            </button>
          )}

          {statusMsg && (
            <div
              className={`rounded border px-3 py-2 font-mono text-xs flex flex-wrap items-center justify-between gap-2 ${
                statusMsg.type === 'ok'
                  ? 'border-[#4ec217]/50 bg-[#1a3102]/60 text-[#bafa77]'
                  : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
              }`}
            >
              <span>{statusMsg.text}</span>
              {statusMsg.txSig && (
                <a
                  href={getExplorerUrl('tx', statusMsg.txSig, network)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[#04aef0] flex items-center gap-1 shrink-0"
                >
                  VIEW TX
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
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
                Stake ${token.symbol} on the left to start earning SOL fee
                shares.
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
                        {pos.isOnChainPosition && pos.onChainAddress && (
                          <a
                            href={getExplorerUrl(
                              'address',
                              pos.onChainAddress,
                              network
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-1.5 py-0.5 rounded bg-[#04aef0]/15 text-[#04aef0] text-[10px] hover:underline flex items-center gap-0.5"
                          >
                            PDA
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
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
                        <div className="text-[#bebebe]">
                          {shortAddr(pos.owner)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#757575]">
                          POOL SHARE
                        </div>
                        <div className="text-[#04aef0]">
                          {sharePct.toFixed(2)}%
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[9px] text-[#757575]">
                          CLAIMABLE
                        </div>
                        <div className="text-[#bafa77] font-semibold">
                          {pos.claimableQuote.toFixed(4)} SOL
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          pos.claimableQuote <= 0 ||
                          (pos.isOnChainPosition && !isMine)
                        }
                        onClick={() => handlePositionAction(pos, 'claim')}
                        className="flex-1 py-1.5 rounded border border-[#4ec217]/50 bg-[#1a3102]/50 text-[#bafa77] hover:bg-[#1a3102] disabled:opacity-40 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        {isBusy ? 'PROCESSING...' : 'CLAIM REWARDS'}
                      </button>
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          !cd.unlocked ||
                          (pos.isOnChainPosition && !isMine)
                        }
                        onClick={() => handlePositionAction(pos, 'unstake')}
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
