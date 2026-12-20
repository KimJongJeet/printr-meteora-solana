'use client';

import React, { useId } from 'react';
import { Flame, Shield, ShieldCheck, Layers, Sparkles, User, Ban } from 'lucide-react';
import type { FeeSinkModel } from '@/types/printr';

interface PrintrLogoProps {
  variant?: 'color' | 'mono';
  className?: string;
}

/**
 * Official Printr vector wordmark (LogoColor.svg / LogoMono.svg, viewBox="0 0 740 259")
 * Extracted directly from Wayback Machine production assets with unique per-instance gradient IDs.
 */
export function PrintrLogo({
  variant = 'color',
  className = 'h-9 w-auto',
}: PrintrLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradA = `printr-grad-a-${uid}`;
  const gradB = `printr-grad-b-${uid}`;
  const gradC = `printr-grad-c-${uid}`;

  const isMono = variant === 'mono';
  const outerFill = isMono ? '#757575' : '#fff';
  const plateFill = isMono ? '#101010' : '#000';
  const textFill = isMono ? '#757575' : '#fff';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 740 259"
      className={className}
      aria-label="Printr"
      role="img"
    >
      <path
        fill={outerFill}
        d="M644.286 14.846v-.075H617.97L622.965.533h-87.694L523.393 14.77H86.24L.335 258.918h602.402l50.966-145.966h51.29l34.342-98.081h-95.049z"
      />
      <path
        fill={plateFill}
        d="M622.916 29.756v-.074h-25.968l4.995-14.24h-59.664l-11.878 14.24h-433.6L21.384 244.009h570.694l51.041-145.966h51.29l23.905-68.262h-95.397z"
      />
      <path
        fill={textFill}
        d="M152.166 172.864h-38.443l-8.324-12.847-24.527 69.056H42.43l64.907-184.457h25.67l8.324 12.847 17.345-12.848h38.442l16.65 25.67-26.937 76.959-34.64 25.67-.075-.075h.05zm-37.747-38.442h38.442l17.967-51.29h-38.443zM305.487 83.132h-51.289l-31.435 89.806h-38.442l44.903-128.322h38.442l-4.523 12.847 17.345-12.848h38.443l-13.469 38.443v.074zM338.189 172.864h-38.442l31.435-89.806h-19.234l13.469-38.443h57.75l-44.903 128.249zM421.534 172.864l31.435-89.806h-38.442l-31.435 89.806H344.65l44.903-128.248h38.442l-4.522 12.847 17.345-12.848h38.442l16.649 25.67-35.957 102.579h-38.443zM580.894 30.377l-4.995 14.238h25.669l-9.442 25.67h-25.67l-22.489 64.137h25.67l-13.469 38.442h-44.903l-5.765-38.442 22.489-64.137h-25.67l9.369-25.67h25.669l11.878-14.238h31.708-.074zM683.821 83.132h-51.289l-31.435 89.806h-38.442l44.903-128.249H646l-4.522 12.847 17.344-12.847h38.443l-13.469 38.443z"
      />
      <path
        fill={isMono ? '#5c5c5c' : `url(#${gradA})`}
        d="M108.38 196.198 96.8 229.099h343.495l11.655-32.901z"
      />
      <path
        fill={isMono ? '#5c5c5c' : `url(#${gradB})`}
        d="m553.933 196.198-11.579 32.901h41.225l11.654-32.901z"
      />
      <path
        fill={isMono ? '#5c5c5c' : `url(#${gradC})`}
        d="m467.481 196.198-11.58 32.901h71.145l11.654-32.901z"
      />
      {!isMono && (
        <defs>
          <linearGradient
            id={gradA}
            x1="220.601"
            x2="433.859"
            y1="181.612"
            y2="304.741"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#01AEF0" />
            <stop offset=".46" stopColor="#D1157A" />
            <stop offset="1" stopColor="#F8EC1D" />
          </linearGradient>
          <linearGradient
            id={gradB}
            x1="447.205"
            x2="555.226"
            y1="142.474"
            y2="204.821"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#01AEF0" />
            <stop offset=".46" stopColor="#D1157A" />
            <stop offset="1" stopColor="#F8EC1D" />
          </linearGradient>
          <linearGradient
            id={gradC}
            x1="371.09"
            x2="509.253"
            y1="139.79"
            y2="219.557"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#01AEF0" />
            <stop offset=".46" stopColor="#D1157A" />
            <stop offset="1" stopColor="#F8EC1D" />
          </linearGradient>
        </defs>
      )}
    </svg>
  );
}

/**
 * Fat Choi — Printr's white-outlined panda/bear mascot wearing diagonal CMY gradient sunglasses.
 */
export function FatChoiIcon({ className = 'h-7 w-7' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const shadeGrad = `fatchoi-cmy-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="Fat Choi"
      role="img"
    >
      <defs>
        <linearGradient
          id={shadeGrad}
          x1="10"
          y1="22"
          x2="54"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#01AEF0" />
          <stop offset="50%" stopColor="#D1157A" />
          <stop offset="100%" stopColor="#F8EC1D" />
        </linearGradient>
      </defs>
      {/* Panda Ears */}
      <circle cx="15" cy="17" r="8" fill="#0a0a0a" stroke="#f0f0f0" strokeWidth="3" />
      <circle cx="49" cy="17" r="8" fill="#0a0a0a" stroke="#f0f0f0" strokeWidth="3" />
      <circle cx="15" cy="17" r="3.2" fill="#2b2b2b" />
      <circle cx="49" cy="17" r="3.2" fill="#2b2b2b" />

      {/* Chubby Panda Head */}
      <path
        d="M11 35C11 21.5 20.5 14 32 14C43.5 14 53 21.5 53 35C53 46.5 44.5 54 32 54C19.5 54 11 46.5 11 35Z"
        fill="#101010"
        stroke="#f0f0f0"
        strokeWidth="3"
      />

      {/* Signature Diagonal CMY Sunglasses */}
      <path
        d="M12.5 25.5H28.5L27 36.5C26.7 38.2 25.2 39.5 23.5 39.5H16.5C14.6 39.5 13 38.1 12.8 36.2L12.5 25.5Z"
        fill={`url(#${shadeGrad})`}
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M35.5 25.5H51.5L51.2 36.2C51 38.1 49.4 39.5 47.5 39.5H40.5C38.8 39.5 37.3 38.2 37 36.5L35.5 25.5Z"
        fill={`url(#${shadeGrad})`}
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Bridge & Glint */}
      <path d="M28.5 28.5H35.5" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M16 30L20 27.5" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
      <path d="M39 30L43 27.5" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />

      {/* Snout & Confident Smirk */}
      <ellipse cx="32" cy="44" rx="8.5" ry="6" fill="#191919" stroke="#f0f0f0" strokeWidth="2" />
      <path d="M29.5 41.5H34.5L32 44.2L29.5 41.5Z" fill="#f0f0f0" />
      <path
        d="M28.5 46.8C29.8 48 34.2 48 36.2 46.2"
        stroke="#f0f0f0"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface FeeModelBadgeProps {
  model: FeeSinkModel;
  compact?: boolean;
}

const FEE_MODEL_CONFIG: Record<
  FeeSinkModel,
  {
    label: string;
    shortLabel: string;
    className: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  stake_pool: {
    label: 'PoB Staking',
    shortLabel: 'PoB',
    className:
      'border-[#04aef0]/45 bg-[#04aef0]/12 text-[#5fd4ff]',
    Icon: Sparkles,
  },
  dev: {
    label: 'Creator',
    shortLabel: 'Creator',
    className:
      'border-[#eee20f]/35 bg-[#eee20f]/10 text-[#fcf79c]',
    Icon: User,
  },
  buyback: {
    label: 'Buyback & Burn',
    shortLabel: 'Burn',
    className:
      'border-[#d1157a]/50 bg-[#d1157a]/15 text-[#ff79be]',
    Icon: Flame,
  },
  liquidity_pool: {
    label: 'LP Compound',
    shortLabel: 'LP+',
    className:
      'border-[#00ff94]/40 bg-[#00ff94]/10 text-[#7cffc3]',
    Icon: Layers,
  },
  none: {
    label: '0% Fee',
    shortLabel: '0%',
    className:
      'border-[#3f3f3f] bg-[#1f1f1f] text-[#a6a6a6]',
    Icon: Ban,
  },
};

export function FeeModelBadge({ model, compact = false }: FeeModelBadgeProps) {
  const cfg = FEE_MODEL_CONFIG[model] ?? FEE_MODEL_CONFIG.dev;
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border font-mono uppercase tracking-wider whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${cfg.className}`}
      title={`Fee Routing: ${cfg.label}`}
    >
      <Icon className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'} />
      <span>{compact ? cfg.shortLabel : cfg.label}</span>
    </span>
  );
}

interface AntiVampBadgeProps {
  active: boolean;
  expiresAt?: number;
  volume24hUsd?: number;
}

export function AntiVampBadge({
  active,
  expiresAt,
  volume24hUsd,
}: AntiVampBadgeProps) {
  if (active) {
    let remainingLabel = '48H LOCK';
    if (expiresAt) {
      const remainingMs = Math.max(0, expiresAt - Date.now());
      const hours = Math.ceil(remainingMs / (1000 * 60 * 60));
      remainingLabel = hours > 0 ? `${hours}H LOCK` : 'ACTIVE';
    }

    return (
      <span
        className="inline-flex items-center gap-1 rounded border border-[#00ff94]/45 bg-[#00ff94]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#00ff94] whitespace-nowrap"
        title="Anti-Vamp Ticker & Image Cooldown Active ($100K+ 24h Volume)"
      >
        <ShieldCheck className="h-3 w-3 shrink-0" />
        <span>ANTI-VAMP · {remainingLabel}</span>
      </span>
    );
  }

  if (typeof volume24hUsd === 'number') {
    const pct = Math.min(100, Math.round((volume24hUsd / 100_000) * 100));
    const volStr =
      volume24hUsd >= 1000
        ? `$${(volume24hUsd / 1000).toFixed(1)}K`
        : `$${Math.round(volume24hUsd)}`;

    return (
      <span
        className="inline-flex items-center gap-1 rounded border border-[#2b2b2b] bg-[#151515] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#a6a6a6] whitespace-nowrap"
        title={`Anti-Vamp activates automatically at $100K 24h volume (${pct}%)`}
      >
        <Shield className="h-3 w-3 shrink-0 text-[#757575]" />
        <span>{volStr}/$100K</span>
      </span>
    );
  }

  return null;
}
