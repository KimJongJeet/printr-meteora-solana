'use client';

import React, { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import {
  AlertCircle,
  ArrowDownUp,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  Rocket,
  SlidersHorizontal,
} from 'lucide-react';
import type { PrintrTokenRecord, TokenTradeRecord } from '@/types/printr';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import {
  FEE_MODEL_INFO,
  getExplorerUrl,
  getQuoteDecimals,
} from '@/lib/solana/constants';
import {
  buildDbcSwapTx,
  quoteDbcSwap,
  type DbcSwapQuoteSummary,
} from '@/lib/solana/trade';

interface SwapWidgetProps {
  token: PrintrTokenRecord;
  onTradeComplete: (newTrade?: TokenTradeRecord) => void;
}

const BUY_PRESETS = [0.1, 0.5, 1, 5];
const SELL_PCT_PRESETS = [25, 50, 75, 100];
const SLIPPAGE_OPTIONS = [50, 100, 300, 500]; // bps: 0.5%, 1%, 3%, 5%

function formatTokenAmt(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(3)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(2)}K`;
  if (val >= 1) return val.toFixed(2);
  return val.toFixed(6);
}

export function SwapWidget({ token, onTradeComplete }: SwapWidgetProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { network, solPriceUsd } = usePrintrNetwork();

  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [amountStr, setAmountStr] = useState<string>('0.5');
  const [slippageBps, setSlippageBps] = useState<number>(100);
  const [showSlippage, setShowSlippage] = useState<boolean>(false);

  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokenBalance, setTokenBalance] = useState<number | null>(null);

  const [onChainQuote, setOnChainQuote] = useState<DbcSwapQuoteSummary | null>(
    null
  );
  const [quoting, setQuoting] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [executing, setExecuting] = useState<boolean>(false);
  const [txResult, setTxResult] = useState<{
    type: 'ok' | 'err';
    message: string;
    signature?: string;
  } | null>(null);

  const quoteDecimals = getQuoteDecimals(token.quoteAsset);
  const quoteSymbol = token.quoteAsset;
  const quotePriceUsd = token.quoteAsset === 'USDC' ? 1 : solPriceUsd;
  const feeModelMeta = FEE_MODEL_INFO[token.feeSink] ?? FEE_MODEL_INFO.dev;

  // Fetch live SOL & SPL token balances when wallet is connected
  useEffect(() => {
    let active = true;
    if (!publicKey) {
      setSolBalance(null);
      setTokenBalance(null);
      return;
    }

    connection
      .getBalance(publicKey)
      .then((lamports) => {
        if (active) setSolBalance(lamports / LAMPORTS_PER_SOL);
      })
      .catch(() => {
        if (active) setSolBalance(null);
      });

    try {
      const mintPk = new PublicKey(token.mint);
      connection
        .getParsedTokenAccountsByOwner(publicKey, { mint: mintPk })
        .then((res) => {
          if (!active) return;
          const total = res.value.reduce((acc, item) => {
            const parsed = item.account.data.parsed as {
              info?: { tokenAmount?: { uiAmount?: number | null } };
            };
            const uiAmt = parsed?.info?.tokenAmount?.uiAmount ?? 0;
            return acc + (Number.isFinite(uiAmt) ? uiAmt : 0);
          }, 0);
          setTokenBalance(total);
        })
        .catch(() => {
          if (active) setTokenBalance(null);
        });
    } catch {
      if (active) setTokenBalance(null);
    }

    return () => {
      active = false;
    };
  }, [connection, publicKey, token.mint, txResult]);

  const parsedInput = Math.max(0, Number(amountStr) || 0);

  // 3-Layer Fee Schedule
  const platformFeeBps = token.isMigrated
    ? token.fees.platformPostGradBps
    : token.fees.platformCurveBps;
  const dynamicFeeBps = token.isMigrated
    ? token.fees.meteoraDynamicPostGradBps
    : token.fees.meteoraDynamicCurveBps;
  const customFeeBps = token.isMigrated
    ? token.fees.customPostGradBps
    : token.fees.customCurveBps;
  const totalFeeBps = platformFeeBps + dynamicFeeBps + customFeeBps;

  // Live On-Chain Meteora DBC Quoting (pre-graduation only)
  useEffect(() => {
    if (token.isMigrated || parsedInput <= 0) {
      setOnChainQuote(null);
      setQuoteError(null);
      setQuoting(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      setQuoteError(null);
      try {
        const q = await quoteDbcSwap({
          connection,
          poolAddress: token.poolAddress,
          amountIn: parsedInput,
          swapBaseForQuote: side === 'sell',
          slippageBps,
          quoteDecimals,
          baseDecimals: 6,
        });
        if (!cancelled) {
          setOnChainQuote(q);
        }
      } catch (err) {
        if (!cancelled) {
          setOnChainQuote(null);
          setQuoteError(
            err instanceof Error
              ? err.message
              : 'Unable to fetch on-chain Meteora DBC quote.'
          );
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    token.isMigrated,
    token.poolAddress,
    parsedInput,
    side,
    slippageBps,
    quoteDecimals,
    connection,
  ]);

  // Post-Graduation: Meteora DAMM v2 & Jupiter External Swap Panel
  if (token.isMigrated) {
    const jupiterUrl = `https://jup.ag/swap/SOL-${token.mint}`;
    const meteoraDammUrl = `https://app.meteora.ag/dammv2/${token.dammV2PoolAddress ?? ''}`;

    return (
      <div className="border border-[#00ff94]/40 rounded-lg bg-[#101010] overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-[#00ff94]/10 border-b border-[#00ff94]/30 flex items-center justify-between gap-2 font-mono">
          <div className="flex items-center gap-2 text-xs font-bold text-[#00ff94] uppercase">
            <Rocket className="w-4 h-4 shrink-0" />
            <span>GRADUATED TO METEORA DAMM V2</span>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#00ff94]/15 border border-[#00ff94]/40 text-[10px] font-bold text-[#00ff94]">
            LP LOCKED
          </span>
        </div>

        <div className="p-4 flex flex-col gap-4 font-mono">
          <p className="text-xs text-[#bebebe] leading-relaxed">
            <strong className="text-[#f0f0f0]">${token.symbol}</strong> completed its Meteora
            Dynamic Bonding Curve and migrated liquidity permanently to{' '}
            <span className="text-[#00ff94] font-semibold">Meteora DAMM v2</span>. Bonding curve
            swaps are closed — trade live DEX liquidity below.
          </p>

          <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 text-[11px] flex flex-col gap-1.5">
            <div className="flex justify-between text-[#757575]">
              <span>Post-Grad Total Fee</span>
              <span className="text-[#f0f0f0] font-semibold">
                {(totalFeeBps / 100).toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between text-[#757575]">
              <span>Custom Fee Routing</span>
              <span style={{ color: feeModelMeta.accentHex }} className="font-semibold">
                {feeModelMeta.shortName} ({(customFeeBps / 100).toFixed(2)}%)
              </span>
            </div>
            {token.dammV2PoolAddress && (
              <div className="flex justify-between text-[#757575] pt-1 border-t border-[#242424]">
                <span>DAMM v2 Pool</span>
                <span className="text-[#00ff94] font-semibold">
                  {token.dammV2PoolAddress.slice(0, 6)}...{token.dammV2PoolAddress.slice(-4)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5">
            <a
              href={jupiterUrl}
              target="_blank"
              rel="noreferrer"
              className="shimmer-conic-button rounded-lg w-full text-center"
            >
              <span className="shimmer-conic-button-inner px-4 py-3 font-mono text-xs font-bold uppercase text-white inline-flex items-center justify-center gap-2">
                <span>TRADE ON JUPITER</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#00ff94]" />
              </span>
            </a>

            <a
              href={meteoraDammUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full py-3 px-4 rounded-lg border border-[#04aef0]/50 bg-[#04aef0]/12 hover:bg-[#04aef0]/20 text-[#04aef0] font-mono text-xs font-bold uppercase transition-colors inline-flex items-center justify-center gap-2"
            >
              <span>VIEW DAMM V2 POOL ON METEORA</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  const activeAmountOut = onChainQuote ? onChainQuote.amountOutUi : 0;
  const activeMinReceived = onChainQuote ? onChainQuote.minimumAmountOutUi : 0;
  const activePriceImpact = onChainQuote ? onChainQuote.priceImpactPct : 0;

  const handleSwitchSide = (next: 'buy' | 'sell') => {
    setSide(next);
    setTxResult(null);
    setQuoteError(null);
    setOnChainQuote(null);
    if (next === 'buy') {
      setAmountStr('0.5');
    } else if (tokenBalance && tokenBalance > 0) {
      setAmountStr(String(Number((tokenBalance * 0.25).toFixed(4))));
    } else {
      setAmountStr('');
    }
  };

  const handleExecuteSwap = async () => {
    setTxResult(null);

    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }

    if (parsedInput <= 0) {
      setTxResult({ type: 'err', message: 'Enter an amount greater than 0.' });
      return;
    }

    setExecuting(true);
    try {
      // Refresh live on-chain quote right before building transaction
      const freshQuote = await quoteDbcSwap({
        connection,
        poolAddress: token.poolAddress,
        amountIn: parsedInput,
        swapBaseForQuote: side === 'sell',
        slippageBps,
        quoteDecimals,
        baseDecimals: 6,
      });

      const tx = await buildDbcSwapTx({
        connection,
        poolAddress: token.poolAddress,
        owner: publicKey,
        amountIn: freshQuote.amountInRaw,
        minimumAmountOut: freshQuote.minimumAmountOutRaw,
        swapBaseForQuote: side === 'sell',
      });

      const signature = await sendTransaction(tx, connection);
      const latest = await connection.getLatestBlockhash('confirmed');
      await connection.confirmTransaction(
        { signature, ...latest },
        'confirmed'
      );

      const amountQuote =
        side === 'buy' ? freshQuote.amountInUi : freshQuote.amountOutUi;
      const amountToken =
        side === 'buy' ? freshQuote.amountOutUi : freshQuote.amountInUi;

      // Record verified on-chain trade to Printr pool registry & $PRINT points engine
      const recRes = await fetch(`/api/pools/${token.mint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'trade',
          side,
          amountQuote,
          amountToken,
          trader: publicKey.toBase58(),
          signature,
          solPriceUsd,
          network,
        }),
      });
      const recData = await recRes.json().catch(() => ({}));

      setTxResult({
        type: 'ok',
        message:
          side === 'buy'
            ? `Bought ${formatTokenAmt(amountToken)} $${token.symbol} on-chain!`
            : `Sold ${formatTokenAmt(amountToken)} $${token.symbol} for ${amountQuote.toFixed(4)} ${quoteSymbol}!`,
        signature,
      });
      onTradeComplete(recData.trade);
    } catch (err) {
      setTxResult({
        type: 'err',
        message:
          err instanceof Error
            ? err.message
            : 'On-chain Meteora DBC swap failed.',
      });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="border border-[#2b2b2b] rounded-lg bg-[#101010] overflow-hidden flex flex-col">
      {/* Split BUY / SELL Top Tabs */}
      <div className="grid grid-cols-2 h-12 border-b border-[#2b2b2b] font-mono text-sm font-bold">
        <button
          type="button"
          onClick={() => handleSwitchSide('buy')}
          className={`transition-colors cursor-pointer ${
            side === 'buy'
              ? 'bg-[#bafa77]/20 text-[#bafa77] border-b-2 border-[#bafa77]'
              : 'bg-[#151515] text-[#757575] hover:text-[#bebebe]'
          }`}
        >
          BUY
        </button>
        <button
          type="button"
          onClick={() => handleSwitchSide('sell')}
          className={`transition-colors cursor-pointer border-l border-[#2b2b2b] ${
            side === 'sell'
              ? 'bg-[#fa7777]/20 text-[#fa7777] border-b-2 border-[#fa7777]'
              : 'bg-[#151515] text-[#757575] hover:text-[#bebebe]'
          }`}
        >
          SELL
        </button>
      </div>

      {/* Body */}
      <div className="p-4 flex flex-col gap-3.5">
        {/* Slippage Header */}
        <div className="flex items-center justify-between font-mono text-[11px]">
          <span className="text-[#00ff94] flex items-center gap-1.5 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00ff94]" />
            METEORA DBC LIVE SWAP
          </span>
          <button
            type="button"
            onClick={() => setShowSlippage((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#2b2b2b] bg-[#151515] text-[#a6a6a6] hover:text-[#f0f0f0] cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            SLIPPAGE {(slippageBps / 100).toFixed(1)}%
          </button>
        </div>

        {/* Slippage Pill Selector */}
        {showSlippage && (
          <div className="grid grid-cols-4 gap-1.5 font-mono text-[11px] bg-[#151515] p-2 rounded border border-[#2b2b2b]">
            {SLIPPAGE_OPTIONS.map((bps) => (
              <button
                key={bps}
                type="button"
                onClick={() => setSlippageBps(bps)}
                className={`py-1 rounded border transition-colors cursor-pointer ${
                  slippageBps === bps
                    ? 'border-[#04aef0] bg-[#04aef0]/20 text-[#04aef0] font-bold'
                    : 'border-[#2b2b2b] bg-[#101010] text-[#757575] hover:text-[#f0f0f0]'
                }`}
              >
                {(bps / 100).toFixed(1)}%
              </button>
            ))}
          </div>
        )}

        {/* YOU PAY Box */}
        <div className="rounded-lg border border-[#2b2b2b] bg-[#191919] p-3">
          <div className="flex items-center justify-between font-mono text-[11px] text-[#757575] mb-2">
            <span>You pay</span>
            <span>
              {side === 'buy'
                ? solBalance !== null
                  ? `BAL: ${solBalance.toFixed(3)} ${quoteSymbol}`
                  : `≈ $${(parsedInput * quotePriceUsd).toFixed(2)}`
                : tokenBalance !== null
                  ? `BAL: ${formatTokenAmt(tokenBalance)} $${token.symbol}`
                  : connected
                    ? `BAL: 0 $${token.symbol}`
                    : 'CONNECT WALLET'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <input
              type="number"
              min="0"
              step="any"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent font-mono text-2xl font-bold text-[#f0f0f0] focus:outline-none placeholder:text-[#525252]"
            />

            {/* .shimmer-border Token Selector Pill */}
            <div className="shimmer-border rounded-md p-[1.5px] shrink-0">
              <div className="flex items-center gap-1.5 rounded-[5px] bg-[#0a0a0a] px-2.5 py-1.5 font-mono text-xs font-bold text-[#f0f0f0]">
                {side === 'buy' ? (
                  <>
                    <span className="w-4 h-4 rounded-full bg-gradient-to-tr from-[#9945FF] to-[#14F195] inline-block" />
                    <span>{quoteSymbol}</span>
                  </>
                ) : (
                  <>
                    <img
                      src={token.image}
                      alt={token.symbol}
                      className="w-4 h-4 rounded-full object-cover"
                    />
                    <span>${token.symbol}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Quick Preset Buttons */}
          <div className="grid grid-cols-4 gap-1.5 mt-3 font-mono text-[11px]">
            {side === 'buy'
              ? BUY_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountStr(String(amt))}
                    className="py-1 rounded border border-[#2b2b2b] bg-[#101010] text-[#a6a6a6] hover:text-[#bafa77] hover:border-[#bafa77]/40 transition-colors cursor-pointer"
                  >
                    {amt} {quoteSymbol}
                  </button>
                ))
              : SELL_PCT_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={!tokenBalance || tokenBalance <= 0}
                    onClick={() => {
                      if (!tokenBalance || tokenBalance <= 0) return;
                      const amt = (tokenBalance * pct) / 100;
                      setAmountStr(
                        pct === 100
                          ? String(tokenBalance)
                          : String(Number(amt.toFixed(6)))
                      );
                    }}
                    className="py-1 rounded border border-[#2b2b2b] bg-[#101010] text-[#a6a6a6] hover:text-[#fa7777] hover:border-[#fa7777]/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {pct}%
                  </button>
                ))}
          </div>
        </div>

        {/* Center Swap Direction Toggle */}
        <div className="flex justify-center -my-1.5 z-10">
          <button
            type="button"
            onClick={() => handleSwitchSide(side === 'buy' ? 'sell' : 'buy')}
            className="w-7 h-7 rounded-full border border-[#2b2b2b] bg-[#151515] hover:bg-[#1f1f1f] text-[#a6a6a6] hover:text-[#f0f0f0] flex items-center justify-center transition-colors cursor-pointer"
            title="Flip buy / sell"
          >
            <ArrowDownUp className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* YOU RECEIVE Box */}
        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3">
          <div className="flex items-center justify-between font-mono text-[11px] text-[#757575] mb-1.5">
            <span>You receive (on-chain quote)</span>
            {quoting && (
              <span className="flex items-center gap-1 text-[#04aef0]">
                <Loader2 className="w-3 h-3 animate-spin" />
                QUOTING...
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 font-mono">
            <span className="text-xl font-bold text-[#f0f0f0] truncate">
              {onChainQuote
                ? side === 'buy'
                  ? formatTokenAmt(activeAmountOut)
                  : activeAmountOut.toFixed(5)
                : parsedInput > 0 && quoting
                  ? '...'
                  : '0'}
            </span>
            <span className="text-xs font-bold text-[#bebebe] shrink-0">
              {side === 'buy' ? `$${token.symbol}` : quoteSymbol}
            </span>
          </div>
        </div>

        {/* Transparent 3-Layer Fee Breakdown */}
        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3 font-mono text-[11px] flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] text-[#a6a6a6] font-semibold border-b border-[#242424] pb-1.5 mb-0.5">
            <span className="flex items-center gap-1">
              <Info className="w-3 h-3 text-[#04aef0]" />
              TRANSPARENT 3-LAYER FEE BREAKDOWN
            </span>
            <span className="text-[#f0f0f0]">
              {(totalFeeBps / 100).toFixed(2)}% TOTAL
            </span>
          </div>

          <div className="flex justify-between text-[#757575]">
            <span>1. Platform Fee</span>
            <span className="text-[#bebebe]">
              {(platformFeeBps / 100).toFixed(2)}%
            </span>
          </div>
          <div className="flex justify-between text-[#757575]">
            <span>2. Meteora DBC Dynamic Fee</span>
            <span className="text-[#bebebe]">
              {(dynamicFeeBps / 100).toFixed(2)}%
            </span>
          </div>
          <div className="flex justify-between text-[#757575]">
            <span>
              3. Custom Fee →{' '}
              <span style={{ color: feeModelMeta.accentHex }}>
                {feeModelMeta.shortName}
              </span>
            </span>
            <span className="text-[#f0f0f0] font-semibold">
              {(customFeeBps / 100).toFixed(2)}%
            </span>
          </div>

          <div className="border-t border-[#242424] pt-1.5 mt-0.5 flex flex-col gap-1">
            <div className="flex justify-between text-[#757575]">
              <span>Price Impact</span>
              <span
                className={
                  activePriceImpact > 5
                    ? 'text-[#fa7777] font-semibold'
                    : activePriceImpact > 2
                      ? 'text-[#f8ec1d]'
                      : 'text-[#bafa77]'
                }
              >
                {onChainQuote ? `${activePriceImpact.toFixed(2)}%` : '—'}
              </span>
            </div>
            <div className="flex justify-between text-[#757575]">
              <span>Min Received ({(slippageBps / 100).toFixed(1)}% slip)</span>
              <span className="text-[#bebebe]">
                {onChainQuote
                  ? side === 'buy'
                    ? `${formatTokenAmt(activeMinReceived)} $${token.symbol}`
                    : `${activeMinReceived.toFixed(5)} ${quoteSymbol}`
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Quote Error */}
        {quoteError && (
          <div className="rounded border border-[#f83b3b]/40 bg-[#550808]/50 px-3 py-2 font-mono text-[11px] text-[#fa7777] flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{quoteError}</span>
          </div>
        )}

        {/* Primary CTA */}
        <button
          type="button"
          disabled={executing || (connected && quoting)}
          onClick={handleExecuteSwap}
          className={`w-full py-3.5 rounded-lg font-mono text-sm font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 ${
            side === 'buy'
              ? 'bg-[#bafa77] text-[#0a0a0a] hover:bg-[#c8fb90]'
              : 'bg-[#fa7777] text-[#0a0a0a] hover:bg-[#fb9090]'
          }`}
        >
          {executing && <Loader2 className="w-4 h-4 animate-spin" />}
          {executing
            ? 'CONFIRMING SWAP...'
            : !connected
              ? 'CONNECT WALLET TO TRADE'
              : side === 'buy'
                ? `BUY $${token.symbol}`
                : `SELL $${token.symbol}`}
        </button>

        {/* Transaction Result Banner */}
        {txResult && (
          <div
            className={`rounded-md border px-3 py-2.5 font-mono text-xs flex flex-col gap-1 ${
              txResult.type === 'ok'
                ? 'border-[#4ec217]/50 bg-[#1a3102]/60 text-[#bafa77]'
                : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
            }`}
          >
            <div className="flex items-start gap-1.5">
              {txResult.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{txResult.message}</span>
            </div>
            {txResult.signature && (
              <a
                href={getExplorerUrl('tx', txResult.signature, network)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#04aef0] hover:underline ml-5"
              >
                View on Solana Explorer
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
