'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Copy,
  ExternalLink,
  Printer,
  Sparkles,
  X,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import type {
  FeeSinkModel,
  LaunchProfileId,
  QuoteAssetSymbol,
  SolanaNetwork,
} from '@/types/printr';
import { PublicKey } from '@solana/web3.js';
import { FeeModelBadge } from '@/components/brand/PrintrLogo';
import { getExplorerUrl } from '@/lib/solana/constants';
import { deriveFeeRouterPda } from '@/lib/solana/printr-protocol';

export interface LaunchReceiptData {
  name: string;
  symbol: string;
  image: string;
  mint: string;
  poolAddress: string;
  configAddress: string;
  feeRouterPda?: string;
  launchRecordPda?: string;
  configSig: string;
  poolSig: string;
  network: SolanaNetwork;
  profileId: LaunchProfileId;
  feeSink: FeeSinkModel;
  quoteAsset: QuoteAssetSymbol;
  startingMcUsd: number;
  graduationMcUsd: number;
  curveTotalFeeBps: number;
  postGradTotalFeeBps: number;
  antiSniperEnabled: boolean;
  devBuyQuote?: number;
  createdAt: number;
}

interface PrintReceiptModalProps {
  receipt: LaunchReceiptData | null;
  onClose: () => void;
  onPrintAnother: () => void;
}

function shortAddr(addr: string, start = 6, end = 6): string {
  if (!addr || addr.length <= start + end + 3) return addr;
  return `${addr.slice(0, start)}...${addr.slice(-end)}`;
}

function formatUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function PrintReceiptModal({
  receipt,
  onClose,
  onPrintAnother,
}: PrintReceiptModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!receipt) return null;

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const printedAt = new Date(receipt.createdAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const feeRouterAddress = (() => {
    if (receipt.feeRouterPda) return receipt.feeRouterPda;
    try {
      return deriveFeeRouterPda(new PublicKey(receipt.mint))[0].toBase58();
    } catch {
      return null;
    }
  })();

  const onChainRows = [
    { key: 'mint', label: 'MINT ADDRESS', val: receipt.mint, type: 'address' as const },
    {
      key: 'pool',
      label: 'POOL ADDRESS',
      val: receipt.poolAddress,
      type: 'address' as const,
    },
    {
      key: 'config',
      label: 'CURVE CONFIG',
      val: receipt.configAddress,
      type: 'address' as const,
    },
    ...(feeRouterAddress
      ? [
          {
            key: 'feeRouter',
            label: 'FEE ROUTER',
            val: feeRouterAddress,
            type: 'address' as const,
          },
        ]
      : []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Token Launch Thermal Receipt"
    >
      <div className="relative w-full max-w-lg">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute -right-2 -top-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-[#3f3f3f] bg-[#191919] text-[#a6a6a6] transition hover:border-[#f0f0f0] hover:text-[#f0f0f0]"
          aria-label="Close receipt modal"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Thermal Printer Top Slot Bezel */}
        <div className="relative z-10 rounded-t-xl border border-[#3f3f3f] bg-[#191919] px-5 pb-3 pt-3.5 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Printer className="h-4 w-4 text-[#04aef0]" />
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#f0f0f0]">
                PRINTR THERMAL RECEIPT
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#04aef0]" />
              <span className="h-2 w-2 rounded-full bg-[#d1157a]" />
              <span className="h-2 w-2 rounded-full bg-[#f8ec1d]" />
              <span className="ml-1.5 rounded border border-[#00ff94]/40 bg-[#00ff94]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#00ff94]">
                {receipt.network === 'devnet' ? 'SOLANA DEVNET' : 'SOLANA MAINNET'}
              </span>
            </div>
          </div>
          {/* Dark Recessed Paper Slot */}
          <div className="mt-3 h-2.5 w-full rounded-full border border-[#2b2b2b] bg-[#050505] shadow-inner" />
        </div>

        {/* Receipt Paper Emergence Container */}
        <div className="receipt-slot-container -mt-1 max-h-[82vh] overflow-y-auto px-2 pb-2">
          <div className="receipt-emerge relative border-x border-b border-[#2b2b2b] bg-[#101010] px-5 pb-5 pt-4 shadow-2xl">
            {/* CMY Top Ink Bar */}
            <div className="mb-4 h-1 w-full rounded-full bg-gradient-to-r from-[#04aef0] via-[#d1157a] to-[#f8ec1d]" />

            {/* Token Header */}
            <div className="flex items-center gap-4 border-b border-dashed border-[#333333] pb-4">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-[#04aef0] bg-[#191919]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={receipt.image}
                  alt={receipt.name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-monument truncate text-lg font-extrabold uppercase text-[#f0f0f0]">
                    ${receipt.symbol}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-[#bafa77]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#bafa77]">
                    <Sparkles className="h-3 w-3" />
                    +500 $PRINT
                  </span>
                </div>
                <div className="truncate font-sans text-sm text-[#bebebe]">{receipt.name}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <FeeModelBadge model={receipt.feeSink} compact />
                  <span className="font-mono text-[10px] uppercase text-[#757575]">
                    PRINTED {printedAt}
                  </span>
                </div>
              </div>
            </div>

            {/* On-Chain Addresses */}
            <div className="space-y-2 border-b border-dashed border-[#333333] py-3.5 font-mono text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#757575]">
                ON-CHAIN PRINTR DEPLOYMENT
              </div>

              {onChainRows.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-2 rounded border border-[#222222] bg-[#151515] px-2.5 py-1.5"
                >
                  <span className="text-[10px] text-[#757575]">{row.label}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#f0f0f0]">{shortAddr(row.val, 6, 5)}</span>
                    <button
                      type="button"
                      onClick={() => copyValue(row.key, row.val)}
                      className="rounded p-1 text-[#a6a6a6] transition hover:bg-[#252525] hover:text-[#f0f0f0]"
                      title={`Copy ${row.label}`}
                    >
                      {copiedKey === row.key ? (
                        <Check className="h-3.5 w-3.5 text-[#bafa77]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <a
                      href={getExplorerUrl(row.type, row.val, receipt.network)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded p-1 text-[#04aef0] transition hover:bg-[#252525]"
                      title="View on Solana Explorer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>

            {/* Transaction Signatures */}
            <div className="space-y-1.5 border-b border-dashed border-[#333333] py-3.5 font-mono text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#757575]">
                CONFIRMED SOLANA SIGNATURES
              </div>
              <div className="flex items-center justify-between rounded border border-[#222222] bg-[#151515] px-2.5 py-1.5">
                <span className="text-[10px] text-[#a6a6a6]">1. CONFIG TX</span>
                <a
                  href={getExplorerUrl('tx', receipt.configSig, receipt.network)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#04aef0] hover:underline"
                >
                  {shortAddr(receipt.configSig, 8, 6)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex items-center justify-between rounded border border-[#222222] bg-[#151515] px-2.5 py-1.5">
                <span className="text-[10px] text-[#a6a6a6]">2. POOL + LAUNCH TX</span>
                <a
                  href={getExplorerUrl('tx', receipt.poolSig, receipt.network)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#bafa77] hover:underline"
                >
                  {shortAddr(receipt.poolSig, 8, 6)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            {/* Launch Profile & Economics Summary */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-b border-dashed border-[#333333] py-3.5 font-mono text-[11px]">
              <span className="text-[#757575]">LAUNCH PROFILE</span>
              <span className="text-right font-semibold uppercase text-[#f0f0f0]">
                {receipt.profileId}
              </span>
              <span className="text-[#757575]">CURVE RANGE</span>
              <span className="text-right text-[#f0f0f0]">
                {formatUsd(receipt.startingMcUsd)} → {formatUsd(receipt.graduationMcUsd)}
              </span>
              <span className="text-[#757575]">QUOTE ASSET</span>
              <span className="text-right text-[#f0f0f0]">{receipt.quoteAsset}</span>
              <span className="text-[#757575]">TOTAL CURVE / DEX FEE</span>
              <span className="text-right text-[#f8ec1d]">
                {(receipt.curveTotalFeeBps / 100).toFixed(2)}% /{' '}
                {(receipt.postGradTotalFeeBps / 100).toFixed(2)}%
              </span>
              <span className="text-[#757575]">ANTI-SNIPER DECAY</span>
              <span className="text-right text-[#bafa77]">
                {receipt.antiSniperEnabled ? '50% → BASE (120s)' : 'STANDARD'}
              </span>
              {receipt.devBuyQuote && receipt.devBuyQuote > 0 ? (
                <>
                  <span className="text-[#757575]">ATOMIC DEV BUY</span>
                  <span className="text-right text-[#04aef0]">
                    {receipt.devBuyQuote.toFixed(3)} {receipt.quoteAsset}
                  </span>
                </>
              ) : null}
            </div>

            {/* Verification Seal */}
            <div className="mt-3 flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#757575]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#00ff94]" />
              AUTO-GRADUATE TO LOCKED LP · IMMUTABLE ON SOLANA
            </div>

            {/* Primary CTA */}
            <div className="mt-4 flex flex-col gap-2">
              <Link
                href={`/trade/${receipt.mint}`}
                onClick={onClose}
                className="shimmer-conic-button group w-full"
              >
                <span className="shimmer-conic-button-inner px-4 py-3.5 font-mono text-xs font-bold uppercase tracking-wider">
                  OPEN TRADING TERMINAL
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
              <button
                type="button"
                onClick={onPrintAnother}
                className="w-full rounded-lg border border-[#2b2b2b] bg-[#151515] px-4 py-2.5 font-mono text-xs uppercase text-[#a6a6a6] transition hover:border-[#3f3f3f] hover:text-[#f0f0f0]"
              >
                [ PRINT ANOTHER TOKEN ]
              </button>
            </div>

            {/* Perforated Receipt Bottom Tear Edge */}
            <div className="pointer-events-none mt-4 flex justify-between overflow-hidden opacity-40">
              {Array.from({ length: 24 }).map((_, i) => (
                <span
                  key={i}
                  className="h-2 w-2 rotate-45 border-l border-t border-[#3f3f3f] bg-[#0a0a0a]"
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
