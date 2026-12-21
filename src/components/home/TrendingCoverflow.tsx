'use client';

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, ArrowUpRight, Radio, Rocket } from 'lucide-react';
import type { PrintrTokenRecord } from '@/types/printr';
import { AntiVampBadge, FatChoiIcon, FeeModelBadge } from '@/components/brand/PrintrLogo';
import { formatCompactUsd, formatTokenPriceUsd } from '@/lib/format-price';

interface TrendingCoverflowProps {
  tokens: PrintrTokenRecord[];
  loading?: boolean;
}

function GradientFlameIcon({ className = 'h-7 w-7' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const gradId = `flame-grad-${uid}`;
  return (
    <svg
      viewBox="0 0 28 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="14" y1="2" x2="14" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8EC1D" />
          <stop offset="48%" stopColor="#FA7777" />
          <stop offset="100%" stopColor="#D1157A" />
        </linearGradient>
      </defs>
      <path
        d="M15.4 1.6C15.9 6.3 12.2 9.4 10.6 11.7C9.6 13.2 9.3 15 9.8 16.5C8.5 15.6 7.8 13.9 8.1 11.9C4.5 14.3 2.5 18.2 3.1 22.3C3.9 27.6 8.6 31 14.1 31C20.2 31 25 26.5 25 20.4C25 14.5 21.1 8.8 18.1 5.4C17.1 4.3 16.1 2.9 15.4 1.6Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M14.2 17.3C14.7 19.6 13.3 21.4 12.4 22.6C11.9 23.3 11.9 24.4 12.5 25.1C13.3 26.1 14.9 26.3 16.1 25.7C17.7 24.9 18.4 23.1 18.1 21.3C17.8 19.5 16.2 18.1 14.2 17.3Z"
        fill="#FFF5A8"
        opacity="0.9"
      />
    </svg>
  );
}

function TokenArtwork({
  src,
  symbol,
  name,
}: {
  src: string;
  symbol: string;
  name: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const initials = (symbol || name || 'PR').slice(0, 4).toUpperCase();
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#04aef0]/25 via-[#d1157a]/30 to-[#101010]">
        <span className="font-monument text-3xl font-extrabold tracking-tight text-white/90 drop-shadow">
          ${initials}
        </span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={`${name} (${symbol})`}
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
    />
  );
}

export function TrendingCoverflow({
  tokens,
  loading = false,
}: TrendingCoverflowProps) {
  const router = useRouter();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const featured = useMemo(() => {
    const sorted = [...tokens].sort((a, b) => {
      // Prioritize real on-chain pools slightly, then trending score (txns + volume)
      const scoreA = (a.isOnChain ? 50_000 : 0) + a.txns24h * 25 + a.volume24hUsd * 0.2;
      const scoreB = (b.isOnChain ? 50_000 : 0) + b.txns24h * 25 + b.volume24hUsd * 0.2;
      return scoreB - scoreA;
    });
    return sorted.slice(0, 9);
  }, [tokens]);

  const count = featured.length;

  useEffect(() => {
    if (count > 0 && activeIndex >= count) {
      setActiveIndex(0);
    }
  }, [count, activeIndex]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + 1) % count);
  }, [count]);

  // Subtle auto-rotation unless hovered
  useEffect(() => {
    if (count <= 1 || isHovered) return;
    const id = window.setInterval(goNext, 6500);
    return () => window.clearInterval(id);
  }, [count, isHovered, goNext]);

  // Keyboard navigation
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext]);

  const visibleSlots = useMemo(() => {
    if (count === 0) return [];
    const maxOffset = Math.min(3, Math.floor((count - 1) / 2));
    const slots: { token: PrintrTokenRecord; index: number; offset: number }[] = [];
    for (let offset = -maxOffset; offset <= maxOffset; offset++) {
      const idx = (activeIndex + offset + count) % count;
      slots.push({ token: featured[idx], index: idx, offset });
    }
    // If count is even and small (e.g. 2 or 4), include +maxOffset+1 without duplicating
    if (count === 2) {
      const otherIdx = (activeIndex + 1) % 2;
      slots.push({ token: featured[otherIdx], index: otherIdx, offset: 1 });
    }
    return slots;
  }, [featured, activeIndex, count]);

  function getCardTransform(offset: number): React.CSSProperties {
    const abs = Math.abs(offset);
    const sign = Math.sign(offset);

    if (offset === 0) {
      return {
        transform: 'translate3d(0px, 0px, 60px) rotateY(0deg) scale(1)',
        zIndex: 30,
        opacity: 1,
        filter: 'brightness(1)',
      };
    }
    if (abs === 1) {
      return {
        transform: `translate3d(${sign * 245}px, 0px, -45px) rotateY(${-sign * 16}deg) scale(0.88)`,
        zIndex: 20,
        opacity: 0.9,
        filter: 'brightness(0.78)',
      };
    }
    if (abs === 2) {
      return {
        transform: `translate3d(${sign * 435}px, 0px, -130px) rotateY(${-sign * 28}deg) scale(0.76)`,
        zIndex: 10,
        opacity: 0.62,
        filter: 'brightness(0.55)',
      };
    }
    return {
      transform: `translate3d(${sign * 580}px, 0px, -210px) rotateY(${-sign * 35}deg) scale(0.64)`,
      zIndex: 5,
      opacity: 0.28,
      filter: 'brightness(0.4)',
    };
  }

  return (
    <section
      className="relative w-full pt-8 pb-4"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Header: 🔥 NOW TRENDING */}
      <div className="mx-auto mb-5 flex max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <GradientFlameIcon className="h-7 w-7 sm:h-8 sm:w-8 shrink-0" />
          <h1 className="font-monument text-xl sm:text-2xl md:text-[28px] font-extrabold uppercase tracking-tight text-white">
            NOW TRENDING
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#2b2b2b] bg-[#151515] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#a6a6a6]">
            <Radio className="h-3 w-3 text-[#00ff94] animate-pulse" />
            <span>SOLANA · METEORA DBC</span>
          </span>
        </div>

        {/* Desktop Carousel Arrows */}
        {count > 1 && (
          <div className="flex items-center gap-2 font-mono">
            <span className="mr-2 hidden sm:inline text-xs text-[#757575]">
              {String(activeIndex + 1).padStart(2, '0')} /{' '}
              {String(count).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous trending token"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[#2b2b2b] bg-[#151515] text-[#bebebe] transition-colors hover:border-[#04aef0] hover:bg-[#1f1f1f] hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next trending token"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[#2b2b2b] bg-[#151515] text-[#bebebe] transition-colors hover:border-[#d1157a] hover:bg-[#1f1f1f] hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* 3D Coverflow Stage */}
      <div
        className="relative mx-auto flex h-[380px] sm:h-[400px] w-full max-w-[1600px] items-center justify-center overflow-hidden"
        style={{ perspective: '1200px' }}
      >
        {/* Side Fade Masks */}
        <div className="pointer-events-none absolute inset-y-0 left-0 z-40 w-12 sm:w-28 bg-gradient-to-r from-[#0a0a0a] to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-40 w-12 sm:w-28 bg-gradient-to-l from-[#0a0a0a] to-transparent" />

        {loading && count === 0 ? (
          <div className="flex items-center justify-center gap-6">
            <div className="hidden sm:block h-[310px] w-[270px] rounded-md border border-[#2b2b2b] bg-[#101010]/70 animate-pulse" />
            <div className="h-[350px] w-[320px] rounded-md border border-[#2b2b2b] bg-[#101010] animate-pulse" />
            <div className="hidden sm:block h-[310px] w-[270px] rounded-md border border-[#2b2b2b] bg-[#101010]/70 animate-pulse" />
          </div>
        ) : count === 0 ? (
          <div className="relative z-20 mx-4 flex max-w-md flex-col items-center gap-4 overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010]/95 px-8 py-9 text-center shadow-2xl">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#04aef0] via-[#d1157a] to-[#f8ec1d]" />
            <div className="shimmer-border rounded-full p-[1.5px]">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#0a0a0a]">
                <FatChoiIcon className="h-11 w-11" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="font-monument text-sm font-bold uppercase tracking-tight text-white">
                READY FOR THE FIRST PRINT
              </div>
              <p className="font-mono text-xs leading-relaxed text-[#a6a6a6]">
                No tokens have been launched on Printr yet on this network. Launch the first Meteora DBC bonding curve now.
              </p>
            </div>
            <Link href="/print" className="shimmer-conic-button h-11">
              <span className="shimmer-conic-button-inner px-5 font-monument text-[11px] font-bold uppercase tracking-wider">
                <Rocket className="h-3.5 w-3.5 text-[#f8ec1d]" />
                <span>LAUNCH FIRST TOKEN</span>
              </span>
            </Link>
          </div>
        ) : (
          <div
            className="relative flex h-full w-full items-center justify-center"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {visibleSlots.map(({ token, index, offset }) => {
              const isCenter = offset === 0;
              const progress = Math.min(100, Math.max(0, token.curveProgressPct));
              const isPositive = token.change24hPct >= 0;

              return (
                <div
                  key={`${token.mint}-${offset}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (isCenter) {
                      router.push(`/trade/${token.mint}`);
                    } else {
                      setActiveIndex(index);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (isCenter) {
                        router.push(`/trade/${token.mint}`);
                      } else {
                        setActiveIndex(index);
                      }
                    }
                  }}
                  style={getCardTransform(offset)}
                  className={`group absolute w-[290px] sm:w-[330px] h-[350px] rounded-lg border bg-[#101010] overflow-hidden select-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isCenter
                      ? 'border-[#3f3f3f] hover:border-[#04aef0]/80 shadow-[0_24px_65px_rgba(0,0,0,0.92),0_0_36px_-14px_rgba(209,21,122,0.65)]'
                      : 'border-[#2b2b2b] shadow-2xl'
                  }`}
                >
                  {/* Top CMY Micro-Accent on Active Center Card */}
                  {isCenter && (
                    <div className="h-[2px] w-full bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />
                  )}

                  {/* Artwork Panel with Bottom Fade */}
                  <div className="relative h-[186px] w-full overflow-hidden bg-[#151515]">
                    <TokenArtwork
                      src={token.image}
                      symbol={token.symbol}
                      name={token.name}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-[#101010]" />

                    {/* Top-Left Overlapping Chain & Protocol Badges */}
                    <div className="absolute left-3 top-3 flex items-center gap-1.5">
                      <div className="flex -space-x-1.5">
                        {/* Solana Badge */}
                        <span
                          title="Solana"
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-[#2b2b2b] bg-[#0a0a0a] text-[10px] font-bold text-[#00ff94]"
                        >
                          ◎
                        </span>
                        {/* Meteora DBC Badge */}
                        <span
                          title="Meteora DBC"
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-[#2b2b2b] bg-[#151515] font-mono text-[9px] font-bold text-[#04aef0]"
                        >
                          M
                        </span>
                      </div>

                      {token.isOnChain ? (
                        <span className="rounded border border-[#00ff94]/40 bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#00ff94] backdrop-blur-sm">
                          ON-CHAIN
                        </span>
                      ) : (
                        <span className="rounded border border-[#2b2b2b] bg-black/75 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#a6a6a6] backdrop-blur-sm">
                          METEORA DBC
                        </span>
                      )}
                    </div>

                    {/* Top-Right 24h % Change */}
                    <div
                      className={`absolute right-3 top-3 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold backdrop-blur-sm ${
                        isPositive
                          ? 'border-[#bafa77]/35 bg-[#1a3102]/80 text-[#bafa77]'
                          : 'border-[#fa7777]/35 bg-[#550808]/80 text-[#fa7777]'
                      }`}
                    >
                      {isPositive ? '+' : ''}
                      {token.change24hPct.toFixed(1)}%
                    </div>

                    {/* Bottom-Left Overlay: Anti-Vamp Shield if active */}
                    {token.antiVampActive && (
                      <div className="absolute bottom-2.5 left-3">
                        <AntiVampBadge
                          active={token.antiVampActive}
                          expiresAt={token.antiVampExpiresAt}
                        />
                      </div>
                    )}

                    {/* Center Card Hover Prompt */}
                    {isCenter && (
                      <div className="absolute bottom-2.5 right-3 flex items-center gap-1 rounded border border-[#2b2b2b] bg-black/80 px-2 py-0.5 font-mono text-[10px] uppercase text-[#f0f0f0] opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                        <span>TRADE</span>
                        <ArrowUpRight className="h-3 w-3 text-[#04aef0]" />
                      </div>
                    )}
                  </div>

                  {/* Card Info & Metrics */}
                  <div className="flex h-[162px] flex-col justify-between px-4 py-3">
                    {/* Ticker + Name + Fee Model */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-monument text-sm font-bold uppercase tracking-tight text-white truncate">
                          ${token.symbol}
                        </div>
                        <div className="mt-0.5 text-xs text-[#a6a6a6] truncate">
                          {token.name}
                        </div>
                      </div>
                      <FeeModelBadge model={token.feeSink} compact />
                    </div>

                    {/* Bonding Curve CMY Progress Bar */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase">
                        <span className="text-[#757575]">
                          {token.isMigrated ? 'METEORA DAMM V2' : 'BONDING CURVE'}
                        </span>
                        <span
                          className={
                            token.isMigrated
                              ? 'font-semibold text-[#00ff94]'
                              : 'font-semibold text-[#f0f0f0]'
                          }
                        >
                          {token.isMigrated ? 'GRADUATED' : `${progress.toFixed(0)}%`}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1f1f1f]">
                        <div
                          className="shimmer-progress-gradient h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(4, progress)}%` }}
                        />
                      </div>
                    </div>

                    {/* Compact Stats Row: Price / MC / 24h Vol */}
                    <div className="grid grid-cols-3 gap-2 border-t border-[#1f1f1f] pt-2.5 font-mono">
                      <div>
                        <div className="text-[9px] uppercase text-[#757575]">PRICE</div>
                        <div className="text-xs font-semibold text-[#f0f0f0] tabular-nums">
                          {formatTokenPriceUsd(token.priceUsd)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] uppercase text-[#757575]">MC</div>
                        <div className="text-xs font-semibold text-[#dddddd] tabular-nums">
                          {formatCompactUsd(token.marketCapUsd)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[9px] uppercase text-[#757575]">
                          24H VOL
                        </div>
                        <div className="text-xs font-semibold text-[#bebebe] tabular-nums">
                          {formatCompactUsd(token.volume24hUsd)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination Dots */}
      {count > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5">
          {featured.map((t, idx) => (
            <button
              key={t.mint}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`View ${t.symbol}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === activeIndex
                  ? 'w-7 bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]'
                  : 'w-1.5 bg-[#303030] hover:bg-[#555555]'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
