'use client';

import React, { useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Flame,
  Info,
  Loader2,
  Wallet,
  Zap,
} from 'lucide-react';
import type { BuybackBurnRecord, PrintrTokenRecord } from '@/types/printr';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { getExplorerUrl, getQuoteDecimals } from '@/lib/solana/constants';
import { buildBuybackAndBurnTx } from '@/lib/solana/trade';

interface BuybackBurnPanelProps {
  token: PrintrTokenRecord;
  burns: BuybackBurnRecord[];
  onRefresh: () => void;
}

function formatTokens(val: number): string {
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return val.toFixed(0);
}

function shortStr(s: string): string {
  if (s.length <= 12) return s;
  return `${s.slice(0, 5)}...${s.slice(-4)}`;
}

export function BuybackBurnPanel({
  token,
  burns,
  onRefresh,
}: BuybackBurnPanelProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const { network, solPriceUsd } = usePrintrNetwork();

  const [burning, setBurning] = useState(false);
  const [status, setStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
    sig?: string;
  } | null>(null);

  const totalQuoteBoughtBack = useMemo(
    () => burns.reduce((s, b) => s + b.quoteSpent, 0),
    [burns]
  );
  const totalUsdBoughtBack = useMemo(
    () =>
      burns.reduce(
        (s, b) => s + (b.usdValue || b.quoteSpent * solPriceUsd),
        0
      ),
    [burns, solPriceUsd]
  );
  const totalBurnedTokens = Math.max(
    token.totalBurnedTokens,
    burns.reduce((s, b) => s + b.tokensBurned, 0)
  );
  const burnedPct =
    token.totalSupply > 0 ? (totalBurnedTokens / token.totalSupply) * 100 : 0;

  const isCreator =
    connected && Boolean(publicKey) && publicKey?.toBase58() === token.creator;
  const hasUnclaimedFees = token.unclaimedCreatorFeeQuote > 0;

  const handleAtomicBuybackBurn = async () => {
    setStatus(null);

    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }

    if (!isCreator) {
      setStatus({
        type: 'err',
        text: `Only the pool creator wallet (${shortStr(token.creator)}) can claim Meteora DBC creator fees and execute atomic Buyback & Burn.`,
      });
      return;
    }

    if (token.isMigrated) {
      setStatus({
        type: 'err',
        text: 'This token has graduated to Meteora DAMM v2. Bonding curve buyback swaps are closed post-graduation.',
      });
      return;
    }

    setBurning(true);
    try {
      const quoteDecimals = getQuoteDecimals(token.quoteAsset);
      const res = await buildBuybackAndBurnTx({
        connection,
        poolAddress: token.poolAddress,
        creator: publicKey,
        baseMint: token.mint,
        slippageBps: 250,
        quoteDecimals,
        baseDecimals: 6,
      });

      const sig = await sendTransaction(res.transaction, connection);
      const latest = await connection.getLatestBlockhash('confirmed');
      await connection.confirmTransaction(
        { signature: sig, ...latest },
        'confirmed'
      );

      await fetch(`/api/pools/${token.mint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'burn',
          quoteSpent: res.quoteSpentUi,
          tokensBurned: res.estimatedTokensBurnedUi,
          signature: sig,
          executor: publicKey.toBase58(),
          solPriceUsd,
          network,
        }),
      });

      setStatus({
        type: 'ok',
        text: `Atomic Buyback & Burn confirmed! Spent ${res.quoteSpentUi.toFixed(4)} ${token.quoteAsset} and burned ~${formatTokens(res.estimatedTokensBurnedUi)} $${token.symbol}.`,
        sig,
      });
      onRefresh();
    } catch (err) {
      setStatus({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Atomic Buyback & Burn failed on-chain.',
      });
    } finally {
      setBurning(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header Banner */}
      <div className="rounded-lg border border-[#d1157a]/45 bg-[#d1157a]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Flame className="w-5 h-5 text-[#ff79be] shrink-0 mt-0.5" />
          <div className="font-mono">
            <div className="text-xs font-bold text-[#f0f0f0]">
              SOLANA ATOMIC BUYBACK &amp; BURN FLYWHEEL
            </div>
            <p className="text-[11px] text-[#bebebe] mt-0.5">
              1-click Solana transaction chains{' '}
              <span className="text-[#04aef0]">claimCreatorTradingFee</span> →{' '}
              <span className="text-[#bafa77]">Meteora DBC swap2</span> →{' '}
              <span className="text-[#fa7777]">SPL Token createBurnInstruction</span> to
              permanently shrink supply.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={burning || (connected && (!isCreator || token.isMigrated))}
          onClick={handleAtomicBuybackBurn}
          className="shimmer-conic-button rounded-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          <span className="shimmer-conic-button-inner px-4 py-2.5 font-mono text-xs font-bold uppercase text-white inline-flex items-center gap-1.5">
            {burning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : !connected ? (
              <Wallet className="w-3.5 h-3.5 text-[#04aef0]" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-[#f8ec1d]" />
            )}
            {burning
              ? 'EXECUTING BURN...'
              : !connected
                ? 'CONNECT CREATOR WALLET'
                : '1-CLICK ATOMIC BUYBACK & BURN'}
          </span>
        </button>
      </div>

      {/* Contextual Wallet / Creator / Zero-Fees Guidance */}
      {!connected ? (
        <div className="rounded-md border border-[#04aef0]/35 bg-[#04aef0]/10 px-3.5 py-2.5 font-mono text-[11px] text-[#bebebe] flex items-start gap-2">
          <Info className="w-4 h-4 text-[#04aef0] shrink-0 mt-0.5" />
          <span>
            Connect the pool creator wallet (
            <span className="text-[#f0f0f0] font-semibold">{shortStr(token.creator)}</span>) to
            harvest accrued Meteora DBC creator fees and execute an atomic on-chain Buyback &amp;
            Burn.
          </span>
        </div>
      ) : !isCreator ? (
        <div className="rounded-md border border-[#f8ec1d]/35 bg-[#f8ec1d]/10 px-3.5 py-2.5 font-mono text-[11px] text-[#fcf79c] flex items-start gap-2">
          <Info className="w-4 h-4 text-[#f8ec1d] shrink-0 mt-0.5" />
          <span>
            Connected wallet ({shortStr(publicKey?.toBase58() ?? '')}) is not the pool creator (
            <span className="text-white font-semibold">{shortStr(token.creator)}</span>). Only the
            creator wallet can invoke{' '}
            <code className="text-[#04aef0]">claimCreatorTradingFee</code>.
          </span>
        </div>
      ) : token.isMigrated ? (
        <div className="rounded-md border border-[#00ff94]/35 bg-[#00ff94]/10 px-3.5 py-2.5 font-mono text-[11px] text-[#bebebe] flex items-start gap-2">
          <Info className="w-4 h-4 text-[#00ff94] shrink-0 mt-0.5" />
          <span>
            This pool has graduated to Meteora DAMM v2. Bonding curve buyback swaps are closed;
            claim any remaining DBC creator fees from your Creator Profile.
          </span>
        </div>
      ) : !hasUnclaimedFees ? (
        <div className="rounded-md border border-[#2b2b2b] bg-[#151515] px-3.5 py-2.5 font-mono text-[11px] text-[#a6a6a6] flex items-start gap-2">
          <Info className="w-4 h-4 text-[#f8ec1d] shrink-0 mt-0.5" />
          <span>
            Unclaimed creator fees currently read{' '}
            <strong className="text-[#f8ec1d]">
              0.0000 {token.quoteAsset}
            </strong>
            . Creator fees accrue automatically on every bonding curve trade — you can still click
            above to verify live on-chain fee metrics before signing.
          </span>
        </div>
      ) : null}

      {status && (
        <div
          className={`rounded-md border px-3.5 py-2.5 font-mono text-xs flex flex-col gap-1 ${
            status.type === 'ok'
              ? 'border-[#4ec217]/50 bg-[#1a3102]/60 text-[#bafa77]'
              : 'border-[#f83b3b]/50 bg-[#550808]/60 text-[#fa7777]'
          }`}
        >
          <div className="flex items-center gap-2">
            {status.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
          {status.sig && (
            <a
              href={getExplorerUrl('tx', status.sig, network)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#04aef0] hover:underline ml-6"
            >
              Verify Burn Tx on Solana Explorer
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3.5">
          <div className="text-[10px] text-[#757575]">TOTAL BOUGHT BACK</div>
          <div className="text-lg font-bold text-[#04aef0] mt-1">
            {totalQuoteBoughtBack.toFixed(3)} {token.quoteAsset}
          </div>
          <div className="text-[11px] text-[#a6a6a6] mt-0.5">
            ≈ $
            {totalUsdBoughtBack.toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}{' '}
            USD
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3.5">
          <div className="text-[10px] text-[#757575]">TOTAL TOKENS BURNED</div>
          <div className="text-lg font-bold text-[#ff79be] mt-1">
            {formatTokens(totalBurnedTokens)} ${token.symbol}
          </div>
          <div className="text-[11px] text-[#fa7777] mt-0.5">
            {burnedPct.toFixed(3)}% of total supply destroyed
          </div>
        </div>

        <div className="rounded-lg border border-[#2b2b2b] bg-[#151515] p-3.5">
          <div className="text-[10px] text-[#757575]">UNCLAIMED FEE BUDGET</div>
          <div className="text-lg font-bold text-[#f8ec1d] mt-1">
            {token.unclaimedCreatorFeeQuote.toFixed(4)} {token.quoteAsset}
          </div>
          <div className="text-[11px] text-[#757575] mt-0.5">
            {burns.length} verified burn execution{burns.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Burn Transaction Log */}
      <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] overflow-x-auto">
        <table className="w-full text-left font-mono text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#2b2b2b] bg-[#151515] text-[10px] text-[#757575] uppercase">
              <th className="py-2.5 px-3">TIME</th>
              <th className="py-2.5 px-3 text-right">SPENT ({token.quoteAsset})</th>
              <th className="py-2.5 px-3 text-right">TOKENS BURNED</th>
              <th className="py-2.5 px-3 text-right">USD VALUE</th>
              <th className="py-2.5 px-3">EXECUTOR</th>
              <th className="py-2.5 px-3 text-right">TX</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1f1f1f]">
            {burns.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#757575]">
                  No on-chain buyback &amp; burn transactions recorded yet.
                </td>
              </tr>
            ) : (
              burns.map((b) => (
                <tr key={b.id} className="hover:bg-[#191919] transition-colors">
                  <td className="py-2.5 px-3 text-[#a6a6a6] whitespace-nowrap">
                    {new Date(b.timestamp).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#04aef0] font-semibold">
                    {b.quoteSpent.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#ff79be] font-bold">
                    🔥 {formatTokens(b.tokensBurned)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#bebebe]">
                    ${(b.usdValue || b.quoteSpent * solPriceUsd).toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-[#757575]">
                    {shortStr(b.executor)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <a
                      href={getExplorerUrl('tx', b.signature, network)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#04aef0] hover:underline"
                    >
                      {shortStr(b.signature)}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
