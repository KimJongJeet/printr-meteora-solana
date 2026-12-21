'use client';

import React, { useMemo, useState, useId } from 'react';
import { formatTokenPriceUsd } from '@/lib/format-price';
import type { QuoteAssetSymbol } from '@/types/printr';
import { ShieldAlert, Sparkles, TrendingUp } from 'lucide-react';

export interface CurvePreviewChartProps {
  startingMcUsd: number;
  graduationMcUsd: number;
  startingMcQuote: number;
  graduationMcQuote: number;
  supplyOnCurvePct: number; // 60..90
  totalSupply: number;
  quoteAsset: QuoteAssetSymbol;
  solPriceUsd: number;
  devBuyPct?: number; // 0..69
  antiSniperEnabled: boolean;
  baseFeeBps: number; // e.g., 80..200
  antiSniperStartBps?: number; // default 5000 (50%)
  antiSniperDurationSec?: number; // default 120
  devnetFastTest?: boolean;
}

interface CurvePoint {
  supplyPct: number; // 0..supplyOnCurvePct
  u: number; // 0..1 normalized progress along curve
  marketCapUsd: number;
  marketCapQuote: number;
  priceUsd: number;
  quoteRaised: number;
}

function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}K`;
  return `$${value.toFixed(2)}`;
}

function formatQuote(value: number, asset: QuoteAssetSymbol): string {
  if (!Number.isFinite(value) || value <= 0) return `0 ${asset}`;
  if (asset === 'USDC') {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M USDC`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K USDC`;
    return `${value.toFixed(2)} USDC`;
  }
  if (value >= 1000) return `${value.toFixed(0)} SOL`;
  if (value >= 10) return `${value.toFixed(1)} SOL`;
  return `${value.toFixed(2)} SOL`;
}

function formatPriceUsd(price: number): string {
  return formatTokenPriceUsd(price);
}

export function CurvePreviewChart({
  startingMcUsd,
  graduationMcUsd,
  startingMcQuote,
  graduationMcQuote,
  supplyOnCurvePct,
  totalSupply,
  quoteAsset,
  solPriceUsd,
  devBuyPct = 0,
  antiSniperEnabled,
  baseFeeBps,
  antiSniperStartBps = 5000,
  antiSniperDurationSec = 120,
  devnetFastTest = false,
}: CurvePreviewChartProps) {
  const uid = useId().replace(/:/g, '');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const safeStartUsd = Math.max(10, startingMcUsd);
  const safeGradUsd = Math.max(safeStartUsd * 1.25, graduationMcUsd);
  const safeStartQuote = Math.max(0.05, startingMcQuote);
  const safeGradQuote = Math.max(safeStartQuote * 1.25, graduationMcQuote);
  const safeCurvePct = Math.min(95, Math.max(50, supplyOnCurvePct));
  const reservedLpPct = 100 - safeCurvePct;
  const safeSupply = Math.max(1, totalSupply);

  // Constant-product Meteora DBC curve points: MC(u) = MC0 / (1 - k * u)^2
  const { points, totalQuoteToGraduate, estDammV2LpUsd, liqToMcPct } = useMemo(() => {
    const k = 1 - Math.sqrt(safeStartQuote / safeGradQuote);
    const totalQuote = (safeCurvePct / 100) * Math.sqrt(safeStartQuote * safeGradQuote);
    const steps = 40;
    const pts: CurvePoint[] = [];

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const supplyPct = u * safeCurvePct;
      const denom = Math.max(0.0001, 1 - k * u);
      const mult = 1 / (denom * denom);
      const marketCapQuote = safeStartQuote * mult;
      const marketCapUsd = safeStartUsd * mult;
      const priceUsd = marketCapUsd / safeSupply;
      const quoteRaised = totalQuote * ((u * (1 - k)) / denom);

      pts.push({
        supplyPct,
        u,
        marketCapUsd,
        marketCapQuote,
        priceUsd,
        quoteRaised,
      });
    }

    const quoteUsdValue =
      quoteAsset === 'SOL' ? totalQuote * Math.max(1, solPriceUsd) : totalQuote;
    const reservedTokensUsd = (reservedLpPct / 100) * safeGradUsd;
    const estLpUsd = quoteUsdValue + reservedTokensUsd;
    const ratioPct = safeGradUsd > 0 ? (estLpUsd / safeGradUsd) * 100 : 0;

    return {
      points: pts,
      totalQuoteToGraduate: totalQuote,
      estDammV2LpUsd: estLpUsd,
      liqToMcPct: ratioPct,
    };
  }, [
    safeStartQuote,
    safeGradQuote,
    safeStartUsd,
    safeGradUsd,
    safeCurvePct,
    reservedLpPct,
    safeSupply,
    quoteAsset,
    solPriceUsd,
  ]);

  // SVG layout dimensions
  const width = 640;
  const height = 220;
  const pad = { top: 20, right: 20, bottom: 32, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const xScale = (pct: number) => pad.left + (Math.min(100, Math.max(0, pct)) / 100) * plotW;
  const maxY = safeGradUsd * 1.12;
  const yScale = (mcUsd: number) =>
    pad.top + plotH - (Math.min(maxY, Math.max(0, mcUsd)) / maxY) * plotH;

  const linePath = useMemo(() => {
    return points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.supplyPct).toFixed(2)} ${yScale(p.marketCapUsd).toFixed(2)}`)
      .join(' ');
  }, [points, maxY]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const last = points[points.length - 1];
    const first = points[0];
    return `${linePath} L ${xScale(last.supplyPct).toFixed(2)} ${(pad.top + plotH).toFixed(2)} L ${xScale(first.supplyPct).toFixed(2)} ${(pad.top + plotH).toFixed(2)} Z`;
  }, [linePath, points]);

  // Dev initial buy point on curve
  const devPoint = useMemo(() => {
    const clampedPct = Math.min(safeCurvePct, Math.max(0, devBuyPct));
    if (clampedPct <= 0.01) return null;
    const u = clampedPct / safeCurvePct;
    const k = 1 - Math.sqrt(safeStartQuote / safeGradQuote);
    const denom = Math.max(0.0001, 1 - k * u);
    const mult = 1 / (denom * denom);
    const marketCapUsd = safeStartUsd * mult;
    const marketCapQuote = safeStartQuote * mult;
    const quoteRaised = totalQuoteToGraduate * ((u * (1 - k)) / denom);
    return {
      supplyPct: clampedPct,
      marketCapUsd,
      marketCapQuote,
      quoteRaised,
      x: xScale(clampedPct),
      y: yScale(marketCapUsd),
    };
  }, [devBuyPct, safeCurvePct, safeStartQuote, safeGradQuote, safeStartUsd, totalQuoteToGraduate, maxY]);

  // Anti-sniper exponential decay mini-curve
  const decayPath = useMemo(() => {
    const w = 260;
    const h = 44;
    const startFee = Math.max(baseFeeBps, antiSniperStartBps);
    const endFee = Math.max(25, baseFeeBps);
    const ratio = endFee / startFee;
    const segs = 24;
    const coords: string[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      // Exponential decay matching Meteora FeeSchedulerExponential
      const feeBps = startFee * Math.pow(ratio, t);
      const x = 4 + t * (w - 8);
      const y = h - 5 - ((feeBps - endFee) / Math.max(1, startFee - endFee)) * (h - 10);
      coords.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return coords.join(' ');
  }, [baseFeeBps, antiSniperStartBps]);

  const gradX = xScale(safeCurvePct);
  const gradY = yScale(safeGradUsd);

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => safeGradUsd * f);
  const xTicks = [0, 20, 40, 60, safeCurvePct, 100].filter(
    (v, idx, arr) => arr.indexOf(v) === idx
  );

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const pct = ((relX - pad.left) / plotW) * 100;
    if (pct < 0 || pct > safeCurvePct) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.round((pct / safeCurvePct) * (points.length - 1));
    setHoverIdx(Math.min(points.length - 1, Math.max(0, idx)));
  };

  return (
    <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] p-4">
      {/* Header Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[#04aef0]" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#f0f0f0]">
            Bonding Curve Simulator
          </span>
          {devnetFastTest && (
            <span className="rounded border border-[#00ff94]/40 bg-[#00ff94]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#00ff94]">
              DEVNET FAST-TEST
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#a6a6a6]">
          <span>
            START:{' '}
            <strong className="text-[#f0f0f0]">
              {formatCompactUsd(safeStartUsd)}
            </strong>{' '}
            <span className="text-[#757575]">
              ({formatQuote(safeStartQuote, quoteAsset)})
            </span>
          </span>
          <span className="text-[#525252]">→</span>
          <span>
            GRAD:{' '}
            <strong className="text-[#f8ec1d]">
              {formatCompactUsd(safeGradUsd)}
            </strong>{' '}
            <span className="text-[#757575]">
              ({formatQuote(safeGradQuote, quoteAsset)})
            </span>
          </span>
        </div>
      </div>

      {/* Main SVG Visualizer */}
      <div className="relative w-full overflow-hidden rounded border border-[#222222] bg-[#0a0a0a]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={`cmy-stroke-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#04aef0" />
              <stop offset="50%" stopColor="#d1157a" />
              <stop offset="100%" stopColor="#f8ec1d" />
            </linearGradient>
            <linearGradient id={`cmy-fill-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d1157a" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#04aef0" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#0a0a0a" stopOpacity="0.0" />
            </linearGradient>
            <pattern
              id={`lp-hatch-${uid}`}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="8" stroke="#262626" strokeWidth="2" />
            </pattern>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Labels */}
          {yTicks.map((val, i) => {
            const y = yScale(val);
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#1c1c1c"
                  strokeDasharray={i === yTicks.length - 1 ? '3 3' : undefined}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#757575"
                  fontSize="10"
                  fontFamily="var(--font-geist-mono), monospace"
                >
                  {formatCompactUsd(val)}
                </text>
              </g>
            );
          })}

          {/* Reserved DAMM v2 LP Zone (supplyOnCurvePct% -> 100%) */}
          <rect
            x={gradX}
            y={pad.top}
            width={Math.max(0, xScale(100) - gradX)}
            height={plotH}
            fill={`url(#lp-hatch-${uid})`}
          />
          <rect
            x={gradX}
            y={pad.top}
            width={Math.max(0, xScale(100) - gradX)}
            height={plotH}
            fill="#04aef0"
            fillOpacity="0.04"
          />

          {/* Reserved DEX LP Label */}
          {xScale(100) - gradX > 46 && (
            <g>
              <text
                x={gradX + (xScale(100) - gradX) / 2}
                y={pad.top + plotH / 2 - 6}
                textAnchor="middle"
                fill="#04aef0"
                fontSize="9"
                fontWeight="700"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {xScale(100) - gradX > 86 ? 'RESERVED DEX LP' : 'DEX LP'}
              </text>
              <text
                x={gradX + (xScale(100) - gradX) / 2}
                y={pad.top + plotH / 2 + 8}
                textAnchor="middle"
                fill="#a6a6a6"
                fontSize="9"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {reservedLpPct}% LOCKED
              </text>
            </g>
          )}

          {/* Area & Bonding Curve Path */}
          <path d={areaPath} fill={`url(#cmy-fill-${uid})`} />
          <path
            d={linePath}
            fill="none"
            stroke={`url(#cmy-stroke-${uid})`}
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* DAMM v2 Migration Threshold Dashed Vertical Line */}
          <line
            x1={gradX}
            y1={pad.top}
            x2={gradX}
            y2={pad.top + plotH}
            stroke="#f8ec1d"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <circle cx={gradX} cy={gradY} r="4.5" fill="#f8ec1d" stroke="#0a0a0a" strokeWidth="1.5" />
          <g transform={`translate(${Math.min(gradX - 4, width - pad.right - 98)}, ${pad.top + 4})`}>
            <rect
              x="-88"
              y="0"
              width="86"
              height="16"
              rx="3"
              fill="#191919"
              stroke="#f8ec1d"
              strokeOpacity="0.6"
            />
            <text
              x="-45"
              y="11"
              textAnchor="middle"
              fill="#f8ec1d"
              fontSize="8.5"
              fontWeight="700"
              fontFamily="var(--font-geist-mono), monospace"
            >
              GRADUATE {safeCurvePct}%
            </text>
          </g>

          {/* Optional Developer Initial Buy Marker */}
          {devPoint && (
            <g>
              <line
                x1={devPoint.x}
                y1={devPoint.y}
                x2={devPoint.x}
                y2={pad.top + plotH}
                stroke="#bafa77"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <circle
                cx={devPoint.x}
                cy={devPoint.y}
                r="4.5"
                fill="#bafa77"
                stroke="#0a0a0a"
                strokeWidth="1.5"
              />
              <rect
                x={Math.min(devPoint.x + 6, gradX - 96)}
                y={Math.max(pad.top + 22, devPoint.y - 18)}
                width="90"
                height="16"
                rx="3"
                fill="#1a3102"
                stroke="#bafa77"
                strokeOpacity="0.7"
              />
              <text
                x={Math.min(devPoint.x + 51, gradX - 51)}
                y={Math.max(pad.top + 33, devPoint.y - 7)}
                textAnchor="middle"
                fill="#bafa77"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="var(--font-geist-mono), monospace"
              >
                DEV BUY {devPoint.supplyPct.toFixed(1)}%
              </text>
            </g>
          )}

          {/* Hover Crosshair */}
          {activePoint && (
            <g>
              <line
                x1={xScale(activePoint.supplyPct)}
                y1={pad.top}
                x2={xScale(activePoint.supplyPct)}
                y2={pad.top + plotH}
                stroke="#f0f0f0"
                strokeOpacity="0.35"
                strokeDasharray="2 2"
              />
              <circle
                cx={xScale(activePoint.supplyPct)}
                cy={yScale(activePoint.marketCapUsd)}
                r="5"
                fill="#04aef0"
                stroke="#f0f0f0"
                strokeWidth="2"
              />
            </g>
          )}

          {/* X-Axis Baseline & Labels */}
          <line
            x1={pad.left}
            y1={pad.top + plotH}
            x2={width - pad.right}
            y2={pad.top + plotH}
            stroke="#2b2b2b"
          />
          {xTicks.map((pct) => (
            <text
              key={pct}
              x={xScale(pct)}
              y={height - 10}
              textAnchor="middle"
              fill={pct === safeCurvePct ? '#f8ec1d' : '#757575'}
              fontSize="10"
              fontWeight={pct === safeCurvePct ? '700' : '400'}
              fontFamily="var(--font-geist-mono), monospace"
            >
              {pct}%
            </text>
          ))}
        </svg>

        {/* Interactive Hover Tooltip Overlay */}
        {activePoint && (
          <div className="pointer-events-none absolute left-3 top-3 rounded border border-[#3f3f3f] bg-[#151515]/95 px-3 py-2 font-mono text-[11px] shadow-xl backdrop-blur">
            <div className="mb-1 flex items-center justify-between gap-4 border-b border-[#2b2b2b] pb-1">
              <span className="text-[#a6a6a6]">SUPPLY SOLD</span>
              <span className="font-bold text-[#04aef0]">{activePoint.supplyPct.toFixed(1)}%</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
              <span className="text-[#757575]">MCAP (USD)</span>
              <span className="text-right font-semibold text-[#f0f0f0]">
                {formatCompactUsd(activePoint.marketCapUsd)}
              </span>
              <span className="text-[#757575]">MCAP ({quoteAsset})</span>
              <span className="text-right text-[#bebebe]">
                {formatQuote(activePoint.marketCapQuote, quoteAsset)}
              </span>
              <span className="text-[#757575]">PRICE</span>
              <span className="text-right text-[#bebebe]">{formatPriceUsd(activePoint.priceUsd)}</span>
              <span className="text-[#757575]">RAISED</span>
              <span className="text-right text-[#bafa77]">
                {formatQuote(activePoint.quoteRaised, quoteAsset)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Curve Telemetry Strip */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded border border-[#222222] bg-[#151515] px-2.5 py-2">
          <div className="font-mono text-[10px] uppercase text-[#757575]">To Graduate</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[#f0f0f0]">
            {formatQuote(totalQuoteToGraduate, quoteAsset)}
          </div>
        </div>
        <div className="rounded border border-[#222222] bg-[#151515] px-2.5 py-2">
          <div className="font-mono text-[10px] uppercase text-[#757575]">Reserved DEX LP</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[#04aef0]">
            {formatCompactUsd(estDammV2LpUsd)}
          </div>
        </div>
        <div className="rounded border border-[#222222] bg-[#151515] px-2.5 py-2">
          <div className="font-mono text-[10px] uppercase text-[#757575]">Liq / MC Ratio</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[#f8ec1d]">
            {liqToMcPct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded border border-[#222222] bg-[#151515] px-2.5 py-2">
          <div className="font-mono text-[10px] uppercase text-[#757575]">LP Allocation</div>
          <div className="mt-0.5 font-mono text-xs font-bold text-[#bafa77]">
            {reservedLpPct}% Locked
          </div>
        </div>
      </div>

      {/* Anti-Sniper Exponential Fee Decay Mini-Curve */}
      {antiSniperEnabled && (
        <div className="mt-3 flex flex-col gap-2 rounded border border-[#d1157a]/35 bg-[#d1157a]/5 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#ec6bff]">
              <ShieldAlert className="h-3.5 w-3.5" />
              Anti-Sniper Exponential Decay Active
            </div>
            <p className="font-mono text-[11px] text-[#a6a6a6]">
              Starts at{' '}
              <span className="font-semibold text-[#fa7777]">
                {(antiSniperStartBps / 100).toFixed(0)}%
              </span>{' '}
              at block 0 → decays exponentially to{' '}
              <span className="font-semibold text-[#bafa77]">
                {(baseFeeBps / 100).toFixed(2)}%
              </span>{' '}
              over <span className="text-[#f0f0f0]">{antiSniperDurationSec}s</span>.
            </p>
            <div className="inline-flex items-center gap-1 rounded bg-[#191919] px-1.5 py-0.5 font-mono text-[10px] text-[#bafa77]">
              <Sparkles className="h-3 w-3" />
              Creator First Buy Protection: Atomic dev buy skips sniper tax
            </div>
          </div>

          <div className="shrink-0 rounded border border-[#2b2b2b] bg-[#0a0a0a] p-2">
            <svg viewBox="0 0 260 44" className="h-11 w-56">
              <defs>
                <linearGradient id={`decay-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fa7777" />
                  <stop offset="45%" stopColor="#d1157a" />
                  <stop offset="100%" stopColor="#bafa77" />
                </linearGradient>
              </defs>
              <line x1="4" y1="39" x2="256" y2="39" stroke="#222" />
              <path
                d={decayPath}
                fill="none"
                stroke={`url(#decay-grad-${uid})`}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <text x="6" y="11" fill="#fa7777" fontSize="8.5" fontFamily="monospace">
                {(antiSniperStartBps / 100).toFixed(0)}% (t=0s)
              </text>
              <text
                x="254"
                y="33"
                textAnchor="end"
                fill="#bafa77"
                fontSize="8.5"
                fontFamily="monospace"
              >
                {(baseFeeBps / 100).toFixed(2)}% (t={antiSniperDurationSec}s)
              </text>
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
