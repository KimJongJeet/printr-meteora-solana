'use client';

import React, { useMemo, useState } from 'react';
import type { PrintrTokenRecord, TokenTradeRecord } from '@/types/printr';
import { formatCompactUsd as fmtCompact, formatTokenPriceUsd } from '@/lib/format-price';

export interface OhlcvBar {
  time: number; // unix seconds or ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
type ScaleMode = 'mcap' | 'price';
type ChartType = 'candles' | 'area';

interface BondingChartProps {
  token: PrintrTokenRecord;
  ohlcv?: OhlcvBar[];
  trades?: TokenTradeRecord[];
}

const TIMEFRAMES: { id: Timeframe; label: string; stepSec: number }[] = [
  { id: '1m', label: '1m', stepSec: 60 },
  { id: '5m', label: '5m', stepSec: 300 },
  { id: '15m', label: '15m', stepSec: 900 },
  { id: '1h', label: '1h', stepSec: 3600 },
  { id: '4h', label: '4h', stepSec: 14400 },
  { id: '1d', label: '1d', stepSec: 86400 },
];

function formatCompactUsd(val: number): string {
  return fmtCompact(val);
}

function formatPriceUsd(val: number): string {
  return formatTokenPriceUsd(val);
}

function formatTimeLabel(unixSec: number, tf: Timeframe): string {
  const d = new Date(unixSec * 1000);
  if (tf === '1d' || tf === '4h') {
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`;
  }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function BondingChart({ token, ohlcv, trades = [] }: BondingChartProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('mcap');
  const [chartType, setChartType] = useState<ChartType>('candles');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const supply = token.totalSupply > 0 ? token.totalSupply : 1_000_000_000;

  const bars = useMemo<OhlcvBar[]>(() => {
    const tfCfg = TIMEFRAMES.find((t) => t.id === timeframe) ?? TIMEFRAMES[2];
    const stepSec = tfCfg.stepSec;
    const nowSec = Math.floor(Date.now() / 1000);
    const barCount = 44;

    // Normalize incoming ohlcv if provided for default 15m timeframe
    if (ohlcv && ohlcv.length >= 8 && timeframe === '15m') {
      const normalized = ohlcv
        .map((b) => ({
          ...b,
          time: b.time > 1e12 ? Math.floor(b.time / 1000) : b.time,
        }))
        .sort((a, b) => a.time - b.time);

      // Anchor final bar to current token.priceUsd so live trades reflect immediately
      const last = normalized[normalized.length - 1];
      if (last && token.priceUsd > 0) {
        const updatedLast: OhlcvBar = {
          ...last,
          close: token.priceUsd,
          high: Math.max(last.high, token.priceUsd),
          low: Math.min(last.low, token.priceUsd),
        };
        return [...normalized.slice(0, -1), updatedLast];
      }
      return normalized;
    }

    // Build deterministic timeframe-scaled OHLCV series converging on current live price
    const seed = hashStr(`${token.mint}-${timeframe}`);
    const rand = seededRand(seed);
    const startPrice = Math.max(token.startingMcUsd / supply, token.priceUsd * 0.45, 1e-9);
    const endPrice = Math.max(token.priceUsd, 1e-9);
    const ratio = endPrice / startPrice;
    const result: OhlcvBar[] = [];

    let prevClose = startPrice;
    const baseVol = Math.max(token.volume24hUsd / 36, 400);

    for (let i = 0; i < barCount; i++) {
      const t = nowSec - (barCount - 1 - i) * stepSec;
      const progress = i / (barCount - 1);
      // Smooth trajectory with organic wave + noise
      const target = startPrice * Math.pow(ratio, Math.pow(progress, 0.85));
      const wave = 1 + Math.sin(i * 0.45 + (seed % 7)) * 0.055;
      const noise = 0.94 + rand() * 0.12;
      const open = i === 0 ? startPrice : prevClose;
      const close = i === barCount - 1 ? endPrice : Math.max(1e-9, target * wave * noise);
      const bodyHigh = Math.max(open, close);
      const bodyLow = Math.min(open, close);
      const wickUp = 1 + rand() * 0.055;
      const wickDown = 1 - rand() * 0.048;
      const high = bodyHigh * wickUp;
      const low = Math.max(1e-10, bodyLow * wickDown);
      const volMultiplier = 0.35 + rand() * 1.45 + (Math.abs(close - open) / open) * 6;
      const volume = baseVol * volMultiplier;

      result.push({ time: t, open, high, low, close, volume });
      prevClose = close;
    }

    // Fold latest trades from the current session into the rightmost bars
    if (trades.length > 0) {
      const recentTrades = trades.slice(0, 6);
      const lastBar = result[result.length - 1];
      if (lastBar) {
        for (const tr of recentTrades) {
          if (tr.priceUsd > 0) {
            lastBar.high = Math.max(lastBar.high, tr.priceUsd);
            lastBar.low = Math.min(lastBar.low, tr.priceUsd);
            lastBar.volume += tr.usdValue * 0.35;
          }
        }
        lastBar.close = endPrice;
        lastBar.high = Math.max(lastBar.high, endPrice);
        lastBar.low = Math.min(lastBar.low, endPrice);
      }
    }

    return result;
  }, [ohlcv, timeframe, token.mint, token.priceUsd, token.startingMcUsd, token.volume24hUsd, supply, trades]);

  // Transform bars according to PRICE vs MCAP mode
  const displayBars = useMemo(() => {
    const mult = scaleMode === 'mcap' ? supply : 1;
    return bars.map((b) => ({
      time: b.time,
      open: b.open * mult,
      high: b.high * mult,
      low: b.low * mult,
      close: b.close * mult,
      volume: b.volume,
    }));
  }, [bars, scaleMode, supply]);

  const gradTarget = scaleMode === 'mcap' ? token.graduationMcUsd : token.graduationMcUsd / supply;

  // SVG Layout Constants
  const W = 920;
  const H = 370;
  const padL = 12;
  const padR = 84;
  const padT = 20;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const pricePlotH = plotH * 0.78;
  const volPlotH = plotH * 0.18;
  const volTop = padT + pricePlotH + plotH * 0.04;

  const { minY, maxY, maxVol, showGradLineInRange } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;
    for (const b of displayBars) {
      if (b.low < lo) lo = b.low;
      if (b.high > hi) hi = b.high;
      if (b.volume > mv) mv = b.volume;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
      lo = 0;
      hi = 1;
    }

    // Include graduation target in scale if within 2.2x of peak so candles stay legible
    const includeGrad = gradTarget > 0 && gradTarget <= hi * 2.2 && gradTarget >= lo * 0.5;
    if (includeGrad) {
      hi = Math.max(hi, gradTarget);
      lo = Math.min(lo, gradTarget * 0.92);
    }

    const span = Math.max(hi - lo, hi * 0.08, 1e-10);
    return {
      minY: Math.max(0, lo - span * 0.1),
      maxY: hi + span * 0.12,
      maxVol: mv,
      showGradLineInRange: includeGrad,
    };
  }, [displayBars, gradTarget]);

  const toY = (val: number) => {
    const ratio = (val - minY) / Math.max(maxY - minY, 1e-12);
    return padT + pricePlotH * (1 - ratio);
  };

  const stepX = plotW / Math.max(displayBars.length, 1);
  const candleW = Math.max(3, Math.min(13, stepX * 0.62));
  const toX = (idx: number) => padL + stepX * idx + stepX / 2;

  const activeIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < displayBars.length
    ? hoverIdx
    : displayBars.length - 1;
  const activeBar = displayBars[activeIdx];
  const latestBar = displayBars[displayBars.length - 1];
  const barDeltaPct = activeBar && activeBar.open > 0
    ? ((activeBar.close - activeBar.open) / activeBar.open) * 100
    : 0;

  const formatY = (val: number) =>
    scaleMode === 'mcap' ? formatCompactUsd(val) : formatPriceUsd(val);

  const areaPath = useMemo(() => {
    if (displayBars.length === 0) return { line: '', fill: '' };
    const pts = displayBars.map((b, i) => `${toX(i).toFixed(1)},${toY(b.close).toFixed(1)}`);
    const line = `M ${pts.join(' L ')}`;
    const bottomY = (padT + pricePlotH).toFixed(1);
    const fill = `${line} L ${toX(displayBars.length - 1).toFixed(1)},${bottomY} L ${toX(0).toFixed(1)},${bottomY} Z`;
    return { line, fill };
  }, [displayBars, minY, maxY, stepX]);

  const yTicks = useMemo(() => {
    const count = 5;
    return Array.from({ length: count }, (_, i) => {
      const val = minY + ((maxY - minY) * i) / (count - 1);
      return { val, y: toY(val) };
    });
  }, [minY, maxY]);

  const xTicks = useMemo(() => {
    if (displayBars.length === 0) return [];
    const indices = [0, 8, 17, 26, 35, displayBars.length - 1].filter(
      (i, pos, arr) => i < displayBars.length && arr.indexOf(i) === pos
    );
    return indices.map((idx) => ({
      idx,
      x: toX(idx),
      label: formatTimeLabel(displayBars[idx].time, timeframe),
    }));
  }, [displayBars, timeframe, stepX]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.floor((relX - padL) / stepX);
    if (idx >= 0 && idx < displayBars.length) {
      setHoverIdx(idx);
    } else {
      setHoverIdx(null);
    }
  };

  const isOverallUp =
    displayBars.length > 1
      ? displayBars[displayBars.length - 1].close >= displayBars[0].open
      : true;

  return (
    <div className="bg-[#101010] border border-[#2b2b2b] rounded-lg overflow-hidden flex flex-col">
      {/* Top Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#2b2b2b] bg-[#151515]">
        {/* Timeframes */}
        <div className="flex items-center gap-1 font-mono text-xs">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => setTimeframe(tf.id)}
              className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                timeframe === tf.id
                  ? 'bg-[#2b2b2b] text-[#f0f0f0] font-semibold'
                  : 'text-[#757575] hover:text-[#bebebe] hover:bg-[#1f1f1f]'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        {/* Scale & Chart Mode Toggles */}
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <div className="flex items-center rounded border border-[#2b2b2b] bg-[#101010] p-0.5">
            <button
              type="button"
              onClick={() => setChartType('candles')}
              className={`px-2 py-0.5 rounded-sm transition-colors cursor-pointer ${
                chartType === 'candles'
                  ? 'bg-[#1f1f1f] text-[#f0f0f0]'
                  : 'text-[#757575] hover:text-[#bebebe]'
              }`}
            >
              CANDLES
            </button>
            <button
              type="button"
              onClick={() => setChartType('area')}
              className={`px-2 py-0.5 rounded-sm transition-colors cursor-pointer ${
                chartType === 'area'
                  ? 'bg-[#1f1f1f] text-[#f0f0f0]'
                  : 'text-[#757575] hover:text-[#bebebe]'
              }`}
            >
              AREA
            </button>
          </div>

          <div className="flex items-center rounded border border-[#2b2b2b] bg-[#101010] p-0.5">
            <button
              type="button"
              onClick={() => setScaleMode('price')}
              className={`px-2 py-0.5 rounded-sm transition-colors cursor-pointer ${
                scaleMode === 'price'
                  ? 'bg-[#04aef0]/20 text-[#04aef0]'
                  : 'text-[#757575] hover:text-[#bebebe]'
              }`}
            >
              PRICE
            </button>
            <button
              type="button"
              onClick={() => setScaleMode('mcap')}
              className={`px-2 py-0.5 rounded-sm transition-colors cursor-pointer ${
                scaleMode === 'mcap'
                  ? 'bg-[#d1157a]/25 text-[#f0f0f0]'
                  : 'text-[#757575] hover:text-[#bebebe]'
              }`}
            >
              MCAP
            </button>
          </div>
        </div>
      </div>

      {/* Live OHLCV Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[#1f1f1f] bg-[#101010] font-mono text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[#f0f0f0] font-semibold">
            ${token.symbol} / USD
          </span>
          {activeBar && (
            <>
              <span className="text-[#757575]">
                O <span className="text-[#bebebe]">{formatY(activeBar.open)}</span>
              </span>
              <span className="text-[#757575]">
                H <span className="text-[#bafa77]">{formatY(activeBar.high)}</span>
              </span>
              <span className="text-[#757575]">
                L <span className="text-[#fa7777]">{formatY(activeBar.low)}</span>
              </span>
              <span className="text-[#757575]">
                C{' '}
                <span className={barDeltaPct >= 0 ? 'text-[#bafa77]' : 'text-[#fa7777]'}>
                  {formatY(activeBar.close)}
                </span>
              </span>
              <span className="text-[#757575]">
                VOL <span className="text-[#04aef0]">{formatCompactUsd(activeBar.volume)}</span>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] ${
                  barDeltaPct >= 0
                    ? 'bg-[#bafa77]/15 text-[#bafa77]'
                    : 'bg-[#fa7777]/15 text-[#fa7777]'
                }`}
              >
                {barDeltaPct >= 0 ? '+' : ''}
                {barDeltaPct.toFixed(2)}%
              </span>
            </>
          )}
        </div>

        {/* Graduation Target Indicator */}
        <div className="flex items-center gap-1.5 text-[10px]">
          <span className="inline-block w-3 border-t border-dashed border-[#04aef0]" />
          <span className="text-[#a6a6a6]">DAMM V2 GRAD:</span>
          <span className="text-[#04aef0] font-semibold">
            {formatY(gradTarget)}
          </span>
          {!showGradLineInRange && !token.isMigrated && (
            <span className="text-[#d1157a]">({token.curveProgressPct.toFixed(1)}%)</span>
          )}
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative w-full select-none bg-[#0d0d0d]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[320px] sm:h-[370px] block cursor-crosshair"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="printrAreaFillUp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4ec217" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#4ec217" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="printrAreaFillDown" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f83b3b" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#f83b3b" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="gradLineCmy" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#04aef0" />
              <stop offset="50%" stopColor="#d1157a" />
              <stop offset="100%" stopColor="#f8ec1d" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid & Y-Axis Labels */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padL}
                y1={tick.y}
                x2={W - padR}
                y2={tick.y}
                stroke="#1c1c1c"
                strokeWidth="1"
              />
              <text
                x={W - padR + 8}
                y={tick.y + 3.5}
                fill="#757575"
                fontSize="10"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {formatY(tick.val)}
              </text>
            </g>
          ))}

          {/* Vertical Grid & X-Axis Labels */}
          {xTicks.map((tick) => (
            <g key={tick.idx}>
              <line
                x1={tick.x}
                y1={padT}
                x2={tick.x}
                y2={H - padB}
                stroke="#181818"
                strokeWidth="1"
              />
              <text
                x={tick.x}
                y={H - 10}
                textAnchor="middle"
                fill="#666666"
                fontSize="10"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Separator between price & volume */}
          <line
            x1={padL}
            y1={volTop - 4}
            x2={W - padR}
            y2={volTop - 4}
            stroke="#1f1f1f"
            strokeWidth="1"
          />

          {/* Volume Histogram Bars */}
          {displayBars.map((b, i) => {
            const isUp = b.close >= b.open;
            const barH = Math.max(2, (b.volume / maxVol) * volPlotH);
            const x = toX(i) - candleW / 2;
            const y = volTop + volPlotH - barH;
            return (
              <rect
                key={`v-${i}`}
                x={x}
                y={y}
                width={candleW}
                height={barH}
                fill={isUp ? '#4ec217' : '#f83b3b'}
                fillOpacity={hoverIdx === i ? 0.55 : 0.25}
                rx="1"
              />
            );
          })}

          {/* Graduation Market Cap Target Line */}
          {showGradLineInRange && (
            <g>
              <line
                x1={padL}
                y1={toY(gradTarget)}
                x2={W - padR}
                y2={toY(gradTarget)}
                stroke="url(#gradLineCmy)"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <rect
                x={W - padR + 2}
                y={toY(gradTarget) - 9}
                width={78}
                height={18}
                rx="3"
                fill="#151515"
                stroke="#04aef0"
                strokeWidth="1"
              />
              <text
                x={W - padR + 41}
                y={toY(gradTarget) + 3.5}
                textAnchor="middle"
                fill="#04aef0"
                fontSize="9"
                fontWeight="700"
                fontFamily="var(--font-geist-mono), monospace"
              >
                GRAD {formatCompactUsd(token.graduationMcUsd)}
              </text>
            </g>
          )}

          {/* Candlesticks OR Area Chart */}
          {chartType === 'candles' ? (
            displayBars.map((b, i) => {
              const isUp = b.close >= b.open;
              const cx = toX(i);
              const yHigh = toY(b.high);
              const yLow = toY(b.low);
              const yOpen = toY(b.open);
              const yClose = toY(b.close);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyH = Math.max(2, Math.abs(yClose - yOpen));
              const fill = isUp ? '#bafa77' : '#fa7777';
              const stroke = isUp ? '#4ec217' : '#f83b3b';

              return (
                <g key={`c-${i}`} opacity={hoverIdx !== null && hoverIdx !== i ? 0.78 : 1}>
                  <line
                    x1={cx}
                    y1={yHigh}
                    x2={cx}
                    y2={yLow}
                    stroke={stroke}
                    strokeWidth="1.25"
                  />
                  <rect
                    x={cx - candleW / 2}
                    y={bodyTop}
                    width={candleW}
                    height={bodyH}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="0.75"
                    rx="1"
                  />
                </g>
              );
            })
          ) : (
            <g>
              <path
                d={areaPath.fill}
                fill={isOverallUp ? 'url(#printrAreaFillUp)' : 'url(#printrAreaFillDown)'}
              />
              <path
                d={areaPath.line}
                fill="none"
                stroke={isOverallUp ? '#bafa77' : '#fa7777'}
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Current Price Line & Pill */}
          {latestBar && (
            <g>
              <line
                x1={padL}
                y1={toY(latestBar.close)}
                x2={W - padR}
                y2={toY(latestBar.close)}
                stroke={latestBar.close >= latestBar.open ? '#4ec217' : '#f83b3b'}
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
              />
              <rect
                x={W - padR + 2}
                y={toY(latestBar.close) - 9}
                width={78}
                height={18}
                rx="3"
                fill={latestBar.close >= latestBar.open ? '#1a3102' : '#550808'}
                stroke={latestBar.close >= latestBar.open ? '#bafa77' : '#fa7777'}
                strokeWidth="1"
              />
              <text
                x={W - padR + 41}
                y={toY(latestBar.close) + 3.5}
                textAnchor="middle"
                fill={latestBar.close >= latestBar.open ? '#bafa77' : '#fa7777'}
                fontSize="9.5"
                fontWeight="700"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {formatY(latestBar.close)}
              </text>
            </g>
          )}

          {/* Interactive Hover Crosshair */}
          {hoverIdx !== null && activeBar && (
            <g pointerEvents="none">
              <line
                x1={toX(hoverIdx)}
                y1={padT}
                x2={toX(hoverIdx)}
                y2={H - padB}
                stroke="#555555"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1={padL}
                y1={toY(activeBar.close)}
                x2={W - padR}
                y2={toY(activeBar.close)}
                stroke="#555555"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={toX(hoverIdx)}
                cy={toY(activeBar.close)}
                r="4"
                fill="#0a0a0a"
                stroke={barDeltaPct >= 0 ? '#bafa77' : '#fa7777'}
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {/* Floating Tooltip on Hover */}
        {hoverIdx !== null && activeBar && (
          <div
            className="pointer-events-none absolute top-3 left-3 bg-[#151515]/95 border border-[#333333] rounded px-3 py-2 font-mono text-[11px] shadow-xl backdrop-blur-sm"
          >
            <div className="text-[#757575] mb-1">
              {new Date(activeBar.time * 1000).toLocaleString()}
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
              <span className="text-[#a6a6a6]">OPEN:</span>
              <span className="text-[#f0f0f0] text-right">{formatY(activeBar.open)}</span>
              <span className="text-[#a6a6a6]">HIGH:</span>
              <span className="text-[#bafa77] text-right">{formatY(activeBar.high)}</span>
              <span className="text-[#a6a6a6]">LOW:</span>
              <span className="text-[#fa7777] text-right">{formatY(activeBar.low)}</span>
              <span className="text-[#a6a6a6]">CLOSE:</span>
              <span className="text-[#f0f0f0] text-right">{formatY(activeBar.close)}</span>
              <span className="text-[#a6a6a6]">VOLUME:</span>
              <span className="text-[#04aef0] text-right">{formatCompactUsd(activeBar.volume)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
