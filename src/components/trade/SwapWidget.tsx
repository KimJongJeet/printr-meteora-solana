'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import {
  AlertCircle,
  ArrowDownUp,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  SlidersHorizontal,
  Sparkles,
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
const DEMO_TRADER_ADDR = 'DemoTrader111111111111111111111111111111111';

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
  const [demoTokenHolding, setDemoTokenHolding] = useState<number>(2_500_000);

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
    isRealTx?: boolean;
  } | null>(null);

  const quoteDecimals = getQuoteDecimals(token.quoteAsset);
  const quoteSymbol = token.quoteAsset;
  const quotePriceUsd = token.quoteAsset === 'USDC' ? 1 : solPriceUsd;
  const feeModelMeta = FEE_MODEL_INFO[token.feeSink] ?? FEE_MODEL_INFO.dev;

  // Fetch SOL balance when wallet connected
  useEffect(() => {
    let active = true;
    if (!publicKey) {
      setSolBalance(null);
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
    return () => {
      active = false;
    };
  }, [connection, publicKey, txResult]);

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
  const totalFeeRatio = totalFeeBps / 10_000;

  // Live On-Chain Quoting for Real DBC Pools
  useEffect(() => {
    if (!token.isOnChain || parsedInput <= 0) {
      setOnChainQuote(null);
      setQuoteError(null);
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
    token.isOnChain,
    token.poolAddress,
    parsedInput,
    side,
    slippageBps,
    quoteDecimals,
    connection,
  ]);

  // Simulated curve quote fallback (for Demo pools or while waiting)
  const simQuote = useMemo(() => {
    const unitPriceQuote = Math.max(
      token.priceQuote || token.priceUsd / Math.max(quotePriceUsd, 1),
      1e-10
    );
    const reserveQuote = Math.max(token.quoteReserve, 4);

    if (parsedInput <= 0) {
      return {
        amountOut: 0,
        minReceived: 0,
        priceImpactPct: 0,
        feeQuote: 0,
      };
    }

    if (side === 'buy') {
      const feeQuote = parsedInput * totalFeeRatio;
      const netQuote = Math.max(0, parsedInput - feeQuote);
      const impact = Math.min(28, (netQuote / (reserveQuote + netQuote)) * 100);
      const effectivePrice = unitPriceQuote * (1 + impact / 200);
      const amountOut = netQuote / effectivePrice;
      const minReceived = amountOut * (1 - slippageBps / 10_000);
      return { amountOut, minReceived, priceImpactPct: impact, feeQuote };
    } else {
      const grossQuote = parsedInput * unitPriceQuote;
      const impact = Math.min(28, (grossQuote / (reserveQuote + grossQuote)) * 100);
      const effectiveQuote = grossQuote * (1 - impact / 200);
      const feeQuote = effectiveQuote * totalFeeRatio;
      const amountOut = Math.max(0, effectiveQuote - feeQuote);
      const minReceived = amountOut * (1 - slippageBps / 10_000);
      return { amountOut, minReceived, priceImpactPct: impact, feeQuote };
    }
  }, [
    parsedInput,
    side,
    token.priceQuote,
    token.priceUsd,
    token.quoteReserve,
    quotePriceUsd,
    totalFeeRatio,
    slippageBps,
  ]);

  const activeAmountOut =
    token.isOnChain && onChainQuote ? onChainQuote.amountOutUi : simQuote.amountOut;
  const activeMinReceived =
    token.isOnChain && onChainQuote
      ? onChainQuote.minimumAmountOutUi
      : simQuote.minReceived;
  const activePriceImpact =
    token.isOnChain && onChainQuote
      ? onChainQuote.priceImpactPct
      : simQuote.priceImpactPct;

  const handleSwitchSide = (next: 'buy' | 'sell') => {
    setSide(next);
    setTxResult(null);
    setQuoteError(null);
    if (next === 'buy') {
      setAmountStr('0.5');
    } else {
      setAmountStr(String(Math.round(demoTokenHolding * 0.25)));
    }
  };

  const handleExecuteSwap = async () => {
    setTxResult(null);
    if (parsedInput <= 0) {
      setTxResult({ type: 'err', message: 'Enter an amount greater than 0.' });
      return;
    }

    // Real On-Chain Meteora DBC Execution
    if (token.isOnChain) {
      if (!connected || !publicKey) {
        setVisible(true);
        return;
      }

      setExecuting(true);
      try {
        // Refresh live quote right before building tx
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

        // Record verified trade to Printr pool registry & $PRINT points engine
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
          isRealTx: true,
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
      return;
    }

    // Demo Showcase Curve Execution
    setExecuting(true);
    try {
      const amountQuote = side === 'buy' ? parsedInput : activeAmountOut;
      const amountToken = side === 'buy' ? activeAmountOut : parsedInput;
      const trader = publicKey?.toBase58() ?? DEMO_TRADER_ADDR;

      const res = await fetch(`/api/pools/${token.mint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'trade',
          side,
          amountQuote,
          amountToken,
          trader,
          solPriceUsd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Simulated trade failed');
      }

      if (side === 'buy') {
        setDemoTokenHolding((prev) => prev + amountToken);
      } else {
        setDemoTokenHolding((prev) => Math.max(0, prev - amountToken));
      }

      const earnedPts = Math.max(1, Math.round(amountQuote * quotePriceUsd * 2));
      setTxResult({
        type: 'ok',
        message:
          side === 'buy'
            ? `Demo Buy filled: +${formatTokenAmt(amountToken)} $${token.symbol} (+${earnedPts} $PRINT pts)`
            : `Demo Sell filled: +${amountQuote.toFixed(4)} ${quoteSymbol} (+${earnedPts} $PRINT pts)`,
        signature: data.trade?.signature,
        isRealTx: false,
      });
      onTradeComplete(data.trade);
    } catch (err) {
      setTxResult({
        type: 'err',
        message: err instanceof Error ? err.message : 'Swap failed.',
      });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="border border-[#2b2b2b] rounded-lg bg-[#101010] overflow-hidden flex flex-col">
      {/* Demo Showcase Banner (for non-on-chain seeded pools) */}
      {token.isDemo && !token.isOnChain && (
        <div className="px-3 py-2 bg-[#f8ec1d]/10 border-b border-[#f8ec1d]/30 font-mono text-[10px] leading-relaxed text-[#fcf79c] flex items-start gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[#f8ec1d] shrink-0 mt-0.5" />
          <p>
            SHOWCASE DEMO CURVE —{' '}
            <Link href="/print" className="underline font-bold hover:text-white">
              Launch on /print
            </Link>{' '}
            for live Solana Devnet swaps.
          </p>
        </div>
      )}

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
          <span className="text-[#757575]">
            {token.isOnChain ? 'METEORA DBC LIVE SWAP' : 'INTERACTIVE CURVE SIMULATOR'}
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
                : `HOLDING: ${formatTokenAmt(demoTokenHolding)} $${token.symbol}`}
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
                    onClick={() =>
                      setAmountStr(
                        String(Math.max(1, Math.round((demoTokenHolding * pct) / 100)))
                      )
                    }
                    className="py-1 rounded border border-[#2b2b2b] bg-[#101010] text-[#a6a6a6] hover:text-[#fa7777] hover:border-[#fa7777]/40 transition-colors cursor-pointer"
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
            <span>You receive (est.)</span>
            {quoting && (
              <span className="flex items-center gap-1 text-[#04aef0]">
                <Loader2 className="w-3 h-3 animate-spin" />
                QUOTING...
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 font-mono">
            <span className="text-xl font-bold text-[#f0f0f0] truncate">
              {side === 'buy'
                ? formatTokenAmt(activeAmountOut)
                : activeAmountOut.toFixed(5)}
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
                {activePriceImpact.toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between text-[#757575]">
              <span>Min Received ({(slippageBps / 100).toFixed(1)}% slip)</span>
              <span className="text-[#bebebe]">
                {side === 'buy'
                  ? `${formatTokenAmt(activeMinReceived)} $${token.symbol}`
                  : `${activeMinReceived.toFixed(5)} ${quoteSymbol}`}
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
          disabled={executing || (token.isOnChain && quoting)}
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
            : token.isOnChain && !connected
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
            {txResult.signature && txResult.isRealTx && (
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
