'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Rocket,
  ArrowUpRight,
  Layers,
  Flame,
  ShieldCheck,
  Sparkles,
  Coins,
  Lock,
  TrendingUp,
  Users,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  Database,
  HardDrive,
  Terminal,
  Wallet,
  Zap,
  RefreshCw,
} from 'lucide-react';
import { PrintrLogo, FatChoiIcon } from '@/components/brand/PrintrLogo';
import { PartnerOutreachForm } from '@/components/landing/PartnerOutreachForm';

/* -------------------------------------------------------------------------- */
/* Data Definitions                                                           */
/* -------------------------------------------------------------------------- */

const REVENUE_SPLITS = [
  {
    id: 'reserve',
    pct: 25,
    label: 'MEMECOIN RESERVE',
    accent: '#04aef0',
    borderClass: 'border-[#04aef0]/40 hover:border-[#04aef0]/80',
    badgeBg: 'bg-[#04aef0]/12 text-[#5fd4ff]',
    barBg: 'bg-[#04aef0]',
    summary:
      'Strategic ecosystem reserve strengthening liquidity depth, market-making incentives, and cross-token community treasuries.',
  },
  {
    id: 'creator',
    pct: 25,
    label: 'CREATOR',
    accent: '#f8ec1d',
    borderClass: 'border-[#f8ec1d]/40 hover:border-[#f8ec1d]/80',
    badgeBg: 'bg-[#f8ec1d]/12 text-[#fcf79c]',
    barBg: 'bg-[#f8ec1d]',
    summary:
      'Transparent creator revenue or opt-in zero-fee / Proof of Belief alignment so builders earn sustainably alongside holders.',
  },
  {
    id: 'buyback',
    pct: 40,
    label: 'BUYBACK & PoB STAKERS',
    accent: '#d1157a',
    borderClass: 'border-[#d1157a]/45 hover:border-[#d1157a]/90',
    badgeBg: 'bg-[#d1157a]/15 text-[#ff79be]',
    barBg: 'bg-[#d1157a]',
    summary:
      'Largest share directed straight to believers: Proof of Belief SOL staking rewards (up to 2.5x lock weight) and atomic buyback & burn.',
  },
  {
    id: 'protocol',
    pct: 10,
    label: 'PROTOCOL / ECOSYSTEM',
    accent: '#00ff94',
    borderClass: 'border-[#00ff94]/35 hover:border-[#00ff94]/75',
    badgeBg: 'bg-[#00ff94]/10 text-[#7cffc3]',
    barBg: 'bg-[#00ff94]',
    summary:
      'Funds continuous Meteora DBC & DAMM v2 infrastructure, Anti-Vamp protection, AI MCP tooling, and $PRINT ecosystem campaigns.',
  },
] as const;

interface FlywheelStep {
  num: string;
  title: string;
  shortTag: string;
  accent: string;
  metric: string;
  description: string;
  detailPoints: string[];
  Icon: React.ComponentType<{ className?: string }>;
}

const FLYWHEEL_STEPS: FlywheelStep[] = [
  {
    num: '01',
    title: 'Create or trade a token',
    shortTag: 'LAUNCH / SWAP',
    accent: '#04aef0',
    metric: '4 LAUNCH PROFILES',
    description:
      'Deploy an SPL token on Meteora DBC in seconds using Memecoin ($3K→$69K), Growth ($5K→$100K), Bluechip ($20K→$200K), or fully Custom curves — or trade live tokens across /, /pulse, and /trade.',
    detailPoints: [
      'Choose 1 of 5 immutable fee distribution models at launch',
      'Optional Anti-Sniper exponential fee decay & 0%–69% atomic dev buy',
    ],
    Icon: Rocket,
  },
  {
    num: '02',
    title: 'Earn $PRINT points',
    shortTag: 'REWARDS',
    accent: '#f8ec1d',
    metric: '10X LAUNCH · 2X TRADE',
    description:
      'Every launch (+500 pts), swap (2 pts / $1 volume), staking commitment, and graduation milestone earns $PRINT ecosystem points tracked on the live leaderboard.',
    detailPoints: [
      'MCAP milestone drops at $69K, $100K, $250K & $1M',
      'Verified on-chain volume & creator awards',
    ],
    Icon: Sparkles,
  },
  {
    num: '03',
    title: 'Generate Meteora DBC fees',
    shortTag: 'FEE ENGINE',
    accent: '#d1157a',
    metric: '≤ 2.00% CAPPED',
    description:
      'Every bonding curve swap collects transparent 3-layer fees (0.40% Platform + up to 0.40% Meteora Dynamic + up to 1.20% Creator Custom Fee) with zero hidden slippage.',
    detailPoints: [
      'Live fee breakdown shown before every swap signature',
      'Immutable on-chain fee routing via Meteora DBC config',
    ],
    Icon: Coins,
  },
  {
    num: '04',
    title: 'Stake in Proof of Belief (up to 2.5x)',
    shortTag: 'PoB STAKING',
    accent: '#04aef0',
    metric: '7D 1.0X → 180D 2.5X',
    description:
      'Holders and creators lock tokens across 6 fixed tiers (7d, 14d, 30d, 60d, 90d, 180d) to earn weighted shares of real SOL custom fee revenue. No free rides, no early unstaking.',
    detailPoints: [
      'Weighted Stake = Amount × Lock Multiplier (up to 2.5x)',
      'Anchor 0.31.1 StakePool & RewardVault PDA architecture',
    ],
    Icon: Lock,
  },
  {
    num: '05',
    title: 'Community ownership grows',
    shortTag: 'BELIEVERS',
    accent: '#00ff94',
    metric: '48H ANTI-VAMP LOCK',
    description:
      'High-conviction stakers reduce circulating float while Anti-Vamp automatically locks tickers and artwork for 48 hours at $100K daily volume — protecting organic community momentum.',
    detailPoints: [
      'CTO-ready: community keeps earning even if creator exits',
      'On-chain Holder Distribution & Bubble Maps verify fair ownership',
    ],
    Icon: Users,
  },
  {
    num: '06',
    title: 'Auto-graduate to locked DAMM v2 LP',
    shortTag: 'MIGRATION',
    accent: '#f8ec1d',
    metric: 'PERMANENTLY LOCKED LP',
    description:
      'At 100% curve progress, liquidity migrates permissionlessly from Meteora DBC into a Meteora DAMM v2 pool with permanently locked LP tokens so liquidity can never be pulled.',
    detailPoints: [
      'Seamless transition from bonding curve to open Solana DEX routing',
      'Post-graduation custom fee schedule up to 1.35% (2.00% total cap)',
    ],
    Icon: Layers,
  },
  {
    num: '07',
    title: 'Buyback, burn & compound',
    shortTag: 'COMPOUND',
    accent: '#d1157a',
    metric: 'DEFLATIONARY LOOP',
    description:
      'Post-graduation trading fees continuously execute atomic open-market buybacks & SPL burns, deepen DAMM v2 pool liquidity, or distribute fresh SOL yield back to PoB stakers — restarting the loop.',
    detailPoints: [
      'On-chain Burn TX ledger & Liquidity Compounding modes',
      'Compounding liquidity drives tighter spreads & higher volume',
    ],
    Icon: RefreshCw,
  },
];

interface ComparisonRow {
  feature: string;
  printr: string;
  pump: string;
  letsbonk: string;
  bags: string;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  {
    feature: 'Launch Profiles',
    printr: '4 Presets (Memecoin, Growth, Bluechip, Custom)',
    pump: 'Fixed curve',
    letsbonk: 'Fixed curve',
    bags: 'Fixed curve',
  },
  {
    feature: '5 Fee Distribution Models',
    printr: 'PoB Staking, Creator, Buyback & Burn, LP Compound, 0% Fee',
    pump: 'Royalty + cashback',
    letsbonk: 'Balanced mode',
    bags: 'Royalty + fee share',
  },
  {
    feature: 'Custom Fees',
    printr: 'Up to 1.20% DBC / 1.35% DAMM v2 (2.00% Cap)',
    pump: 'Fixed',
    letsbonk: 'Fixed',
    bags: 'Fixed',
  },
  {
    feature: 'Anti-Vamp 48h Lock',
    printr: '48h Ticker & Image Lock @ $100K 24h Vol',
    pump: 'No',
    letsbonk: 'No',
    bags: 'No',
  },
  {
    feature: 'Proof of Belief Staking',
    printr: '7d–180d Lock Multipliers (Up to 2.5x) + SOL Yield',
    pump: 'No',
    letsbonk: 'No',
    bags: 'No',
  },
  {
    feature: 'DAMM v2 LP Compounding',
    printr: 'Auto-Graduated Locked LP + Post-Grad Compounding',
    pump: 'No',
    letsbonk: 'No',
    bags: 'No',
  },
  {
    feature: 'Developer & AI Tooling',
    printr: 'White-Label API, @printr/sdk, Live @printr/mcp',
    pump: 'No',
    letsbonk: 'No',
    bags: 'White-label API',
  },
  {
    feature: 'Points & $PRINT',
    printr: 'Points Program, Milestones & Leaderboards',
    pump: 'No',
    letsbonk: 'No',
    bags: 'No',
  },
];

const ECOSYSTEM_PARTNERS = [
  {
    name: 'METEORA DBC',
    role: 'Dynamic Bonding Curve Engine',
    tag: 'dbcij3...MaqN',
    accent: '#04aef0',
    description:
      'Permissionless two-segment bonding curves with configurable migration caps and exponential anti-sniper fee decay.',
    Icon: TrendingUp,
  },
  {
    name: 'DAMM V2',
    role: 'Post-Graduation Locked AMM',
    tag: 'LOCKED LP',
    accent: '#d1157a',
    description:
      'Automatic migration from DBC into deep, permanently locked Meteora DAMM v2 pools with post-grad LP compounding.',
    Icon: Layers,
  },
  {
    name: 'SOLANA',
    role: 'Sub-Second Execution Layer',
    tag: 'DEVNET + MAINNET',
    accent: '#00ff94',
    description:
      'Native SPL token minting, atomic first-buy bundles, and ultra-low fee swaps across Devnet and Mainnet-Beta.',
    Icon: Zap,
  },
  {
    name: 'PHANTOM',
    role: 'Primary Solana Wallet',
    tag: 'WALLET STANDARD',
    accent: '#ec6bff',
    description:
      'First-class transaction simulation, clear instruction previews, and 1-click connection for creators and traders.',
    Icon: Wallet,
  },
  {
    name: 'SOLFLARE',
    role: 'Hardware & Pro Solana Wallet',
    tag: 'WALLET ADAPTER',
    accent: '#f8ec1d',
    description:
      'Full Solana Wallet Adapter integration for secure pool creation, PoB staking signatures, and fee claiming.',
    Icon: ShieldCheck,
  },
  {
    name: 'JUPITER',
    role: 'Solana Liquidity & Price Feeds',
    tag: 'ROUTING + PRICES',
    accent: '#00ff94',
    description:
      'Live SOL/USD price feeds and instant ecosystem discoverability once Printr tokens graduate to Meteora DAMM v2.',
    Icon: Sparkles,
  },
] as const;

const HISTORICAL_BACKERS = [
  'BYBIT VENTURE STUDIO',
  'AXELAR',
  'LAYERZERO',
  'SFERMION',
  'MANTLE ECOFUND',
  'MIRANA VENTURES',
] as const;

/* -------------------------------------------------------------------------- */
/* Helper Components                                                          */
/* -------------------------------------------------------------------------- */

function MatrixCell({ value }: { value: string }) {
  const isNo = value.toLowerCase() === 'no';
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs ${
        isNo ? 'text-[#525252]' : 'text-[#a6a6a6]'
      }`}
    >
      {isNo ? (
        <X className="h-3.5 w-3.5 shrink-0 text-[#fa7777]/65" />
      ) : (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#525252]" />
      )}
      <span>{value}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Landing Page                                                          */
/* -------------------------------------------------------------------------- */

export default function LandingPage() {
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [selectedSplitId, setSelectedSplitId] = useState<string>('buyback');

  const activeStep = FLYWHEEL_STEPS[activeStepIdx] ?? FLYWHEEL_STEPS[0];
  const ActiveStepIcon = activeStep.Icon;

  function stepPrev() {
    setActiveStepIdx((prev) =>
      prev === 0 ? FLYWHEEL_STEPS.length - 1 : prev - 1
    );
  }

  function stepNext() {
    setActiveStepIdx((prev) => (prev + 1) % FLYWHEEL_STEPS.length);
  }

  return (
    <div className="relative flex flex-col bg-[#0a0a0a] text-[#f0f0f0]">
      {/* ==================================================================== */}
      {/* 1. HERO SECTION — Wayback www.printr.money Deep #000000 Canvas        */}
      {/* ==================================================================== */}
      <section className="relative overflow-hidden border-b border-[#2b2b2b] bg-[#000000]">
        {/* Iconic Bottom-Right Magenta/Burgundy Ambient Radial Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -right-24 h-[620px] w-[780px] max-w-[115vw] opacity-95"
          style={{
            background:
              'radial-gradient(50% 50%, #d1157959 0%, #0a0a0a 64%)',
          }}
        />
        {/* Subtle Cyan Top-Left Depth Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 -left-32 h-[420px] w-[520px] opacity-35"
          style={{
            background:
              'radial-gradient(50% 50%, rgba(1, 174, 240, 0.25) 0%, rgba(0, 0, 0, 0) 70%)',
          }}
        />

        {/* Subtle Repeating BRRRRRR Background Motif */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col justify-between overflow-hidden py-8 opacity-[0.045] select-none"
        >
          {Array.from({ length: 5 }).map((_, rowIdx) => (
            <div
              key={rowIdx}
              className={`whitespace-nowrap font-monument text-5xl sm:text-7xl font-extrabold uppercase tracking-[0.28em] text-white ${
                rowIdx % 2 === 1 ? '-translate-x-24' : 'translate-x-4'
              }`}
            >
              BRRRRRR · BRRRRRR · BRRRRRR · BRRRRRR · BRRRRRR
            </div>
          ))}
        </div>

        <div className="relative mx-auto flex w-full max-w-[1440px] flex-col items-start px-6 pb-20 pt-16 sm:px-10 sm:pb-24 sm:pt-24 lg:px-12 lg:pb-28 lg:pt-28">
          {/* Top Mascot + Protocol Badge Row */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="shimmer-border-thin inline-flex">
              <div className="inline-flex items-center gap-2.5 rounded-[5px] bg-[#0a0a0a] px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#f0f0f0]">
                <FatChoiIcon className="h-5 w-5 shrink-0" />
                <span className="font-semibold text-white">PRINTR V2</span>
                <span className="text-[#525252]">|</span>
                <span className="text-[#00ff94]">SOLANA EDITION</span>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded border border-[#2b2b2b] bg-[#101010]/90 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#a6a6a6]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#d1157a]" />
              <span>BUILT FOR HOLDERS · POWERED BY BELIEVERS</span>
            </span>
          </div>

          {/* Huge Monument Headline */}
          <h1 className="mt-8 max-w-5xl font-monument text-4xl font-extrabold uppercase leading-[1.06] tracking-tight text-white sm:text-5xl md:text-6xl lg:text-7xl">
            LAUNCH TOKENS{' '}
            <span className="cmy-text-gradient inline-block">ON SOLANA</span>
          </h1>

          {/* Muted Subtitle */}
          <p className="mt-5 max-w-3xl font-mono text-sm uppercase tracking-[0.16em] text-[#a6a6a6] sm:text-base">
            THE WEB3 TOKEN CREATION PLATFORM ·{' '}
            <span className="text-[#f0f0f0]">METEORA DBC → DAMM V2</span>
          </p>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#a6a6a6] sm:text-base">
            Design customizable bonding curves, route up to 100% of custom fees to{' '}
            <span className="text-[#f0f0f0]">Proof of Belief stakers</span> or{' '}
            <span className="text-[#f0f0f0]">atomic Buyback &amp; Burn</span>, lock
            copycats out with 48h Anti-Vamp protection, and auto-graduate into
            permanently locked Meteora DAMM v2 pools.
          </p>

          {/* Hero CTA Row */}
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link href="/print" className="shimmer-conic-button h-13">
              <span className="shimmer-conic-button-inner px-8 font-monument text-xs sm:text-sm font-bold uppercase tracking-wider">
                <Rocket className="h-4 w-4 text-[#f8ec1d]" />
                <span>PRINT NOW</span>
              </span>
            </Link>

            <Link
              href="/"
              className="group inline-flex h-13 items-center gap-2.5 rounded-lg border border-[#333333] bg-[#101010] px-7 font-monument text-xs sm:text-sm font-bold uppercase tracking-wider text-[#f0f0f0] transition-all hover:border-[#04aef0]/80 hover:bg-[#191919] hover:text-white"
            >
              <span>GO TO APP</span>
              <ArrowUpRight className="h-4 w-4 text-[#04aef0] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>

            <a
              href="#partner"
              className="group inline-flex h-13 items-center px-3 font-mono text-xs uppercase tracking-wider text-[#757575] transition-colors hover:text-[#f0f0f0]"
            >
              <span className="ml-1 transition-all group-hover:mr-1 group-hover:ml-0">
                [
              </span>
              <span className="px-1">PARTNER WITH US</span>
              <span className="mr-1 transition-all group-hover:mr-0 group-hover:ml-1">
                ]
              </span>
            </a>
          </div>

          {/* Bottom Hero Metric Strip */}
          <div className="mt-14 grid w-full grid-cols-2 gap-3 border-t border-[#1f1f1f] pt-8 sm:grid-cols-4 font-mono">
            <div className="rounded-md border border-[#2b2b2b] bg-[#0a0a0a]/85 px-4 py-3.5">
              <div className="text-[10px] uppercase tracking-wider text-[#757575]">
                BONDING &amp; DEX ENGINE
              </div>
              <div className="mt-1 font-monument text-sm font-bold text-[#04aef0]">
                METEORA DBC → DAMM V2
              </div>
            </div>
            <div className="rounded-md border border-[#2b2b2b] bg-[#0a0a0a]/85 px-4 py-3.5">
              <div className="text-[10px] uppercase tracking-wider text-[#757575]">
                TRANSPARENT FEE CAP
              </div>
              <div className="mt-1 font-monument text-sm font-bold text-[#f8ec1d]">
                ≤ 2.00% 3-LAYER
              </div>
            </div>
            <div className="rounded-md border border-[#2b2b2b] bg-[#0a0a0a]/85 px-4 py-3.5">
              <div className="text-[10px] uppercase tracking-wider text-[#757575]">
                PROOF OF BELIEF BOOST
              </div>
              <div className="mt-1 font-monument text-sm font-bold text-[#ff79be]">
                UP TO 2.5X WEIGHT
              </div>
            </div>
            <div className="rounded-md border border-[#2b2b2b] bg-[#0a0a0a]/85 px-4 py-3.5">
              <div className="text-[10px] uppercase tracking-wider text-[#757575]">
                COPYCAT DEFENSE
              </div>
              <div className="mt-1 font-monument text-sm font-bold text-[#00ff94]">
                48H ANTI-VAMP LOCK
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 2. PRINTR REVENUE STREAM SECTION                                     */}
      {/* ==================================================================== */}
      <section className="mx-auto w-full max-w-[1440px] px-6 py-20 sm:px-10 lg:px-12">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-mono text-xs uppercase tracking-[0.22em] text-[#d1157a]">
              {'// 01 · PROTOCOL ECONOMICS'}
            </div>
            <h2 className="mt-2 font-monument text-2xl sm:text-4xl font-bold uppercase text-white">
              PRINTR REVENUE STREAM
            </h2>
          </div>
          <p className="max-w-xl font-mono text-xs leading-relaxed text-[#a6a6a6]">
            Evolved from Printr&apos;s Feb 2026 V1 fee model into Solana&apos;s most
            transparent, holder-aligned Meteora DBC &amp; DAMM v2 fee architecture.
          </p>
        </div>

        {/* Legacy Benchmark vs Printr V2 3-Layer Fee Cards */}
        <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Feb 2026 Wayback Legacy Benchmark Card */}
          <div className="flex flex-col justify-between rounded-lg border border-[#2b2b2b] bg-[#101010] p-6 lg:col-span-5">
            <div>
              <div className="inline-flex items-center gap-2 rounded border border-[#2b2b2b] bg-[#151515] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#a6a6a6]">
                <span>LEGACY BENCHMARK · V1</span>
              </div>
              <h3 className="mt-3 font-monument text-base font-bold uppercase text-[#dddddd]">
                CLASSIC LAUNCHPAD BASELINE
              </h3>
              <p className="mt-2 font-mono text-xs text-[#757575]">
                Original fixed bonding curve &amp; DEX fee structure from Printr V1
                before programmable 5-model routing.
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3 font-mono">
                <div className="rounded-md border border-[#2b2b2b] bg-[#151515] p-4">
                  <div className="text-[10px] uppercase tracking-wider text-[#757575]">
                    BONDING CURVE
                  </div>
                  <div className="mt-1.5 font-monument text-3xl font-extrabold text-white">
                    1%
                  </div>
                  <div className="mt-1 text-[11px] text-[#a6a6a6]">
                    Flat pre-migration fee
                  </div>
                </div>

                <div className="rounded-md border border-[#2b2b2b] bg-[#151515] p-4">
                  <div className="text-[10px] uppercase tracking-wider text-[#757575]">
                    LP DEX SWAP
                  </div>
                  <div className="mt-1.5 font-monument text-3xl font-extrabold text-white">
                    0.3%
                  </div>
                  <div className="mt-1 text-[11px] text-[#a6a6a6]">
                    Standard AMM pool fee
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#1f1f1f] pt-4 font-mono text-[11px] text-[#757575]">
              <span>EVOLVED IN PRINTR V2 SOLANA</span>
              <span className="text-[#04aef0]">→ 3-LAYER CONFIGURABLE</span>
            </div>
          </div>

          {/* Printr V2 Solana 3-Layer Transparent Fee Card */}
          <div className="relative overflow-hidden rounded-lg border border-[#333333] bg-[#101010] p-6 lg:col-span-7">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded border border-[#04aef0]/40 bg-[#04aef0]/12 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#5fd4ff]">
                <Layers className="h-3 w-3" />
                <span>PRINTR V2 SOLANA · 3-LAYER TRANSPARENT FEES</span>
              </div>
              <span className="rounded border border-[#00ff94]/35 bg-[#00ff94]/10 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase text-[#00ff94]">
                HARD CAP: 2.00% MAX
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 font-mono">
              {/* Meteora DBC Column */}
              <div className="rounded-md border border-[#2b2b2b] bg-[#151515] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase text-white">
                    BONDING CURVE (DBC)
                  </span>
                  <span className="text-[11px] text-[#04aef0]">≤ 2.00%</span>
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[#a6a6a6]">
                    <span>Platform Fee (fixed)</span>
                    <span className="text-[#f0f0f0]">0.40%</span>
                  </div>
                  <div className="flex items-center justify-between text-[#a6a6a6]">
                    <span>Meteora Dynamic Fee</span>
                    <span className="text-[#f0f0f0]">up to 0.40%</span>
                  </div>
                  <div className="flex items-center justify-between text-[#a6a6a6]">
                    <span>Custom Fee (5 models)</span>
                    <span className="text-[#f8ec1d] font-semibold">up to 1.20%</span>
                  </div>
                </div>
                {/* 3-Layer Visual Bar */}
                <div className="mt-3.5 flex h-2 w-full overflow-hidden rounded-full bg-[#0a0a0a]">
                  <div className="h-full bg-[#04aef0]" style={{ width: '20%' }} />
                  <div className="h-full bg-[#d1157a]" style={{ width: '20%' }} />
                  <div className="h-full bg-[#f8ec1d]" style={{ width: '60%' }} />
                </div>
              </div>

              {/* Meteora DAMM v2 Column */}
              <div className="rounded-md border border-[#2b2b2b] bg-[#151515] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase text-white">
                    POST-GRAD (DAMM V2)
                  </span>
                  <span className="text-[11px] text-[#ff79be]">≤ 2.00%</span>
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[#a6a6a6]">
                    <span>Platform Fee (fixed)</span>
                    <span className="text-[#f0f0f0]">0.25%</span>
                  </div>
                  <div className="flex items-center justify-between text-[#a6a6a6]">
                    <span>DAMM v2 Dynamic Fee</span>
                    <span className="text-[#f0f0f0]">up to 0.40%</span>
                  </div>
                  <div className="flex items-center justify-between text-[#a6a6a6]">
                    <span>Custom Fee (5 models)</span>
                    <span className="text-[#f8ec1d] font-semibold">up to 1.35%</span>
                  </div>
                </div>
                {/* 3-Layer Visual Bar */}
                <div className="mt-3.5 flex h-2 w-full overflow-hidden rounded-full bg-[#0a0a0a]">
                  <div className="h-full bg-[#04aef0]" style={{ width: '12.5%' }} />
                  <div className="h-full bg-[#d1157a]" style={{ width: '20%' }} />
                  <div className="h-full bg-[#f8ec1d]" style={{ width: '67.5%' }} />
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#a6a6a6]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#04aef0]" />
                <span>Platform</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#d1157a]" />
                <span>Meteora Dynamic</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#f8ec1d]" />
                <span>Creator-Routed Custom Fee (PoB / Creator / Burn / LP+ / 0%)</span>
              </span>
            </div>
          </div>
        </div>

        {/* Proportional Stacked Revenue Split Bar */}
        <div className="mt-10 rounded-lg border border-[#2b2b2b] bg-[#101010] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <span className="uppercase tracking-wider text-[#a6a6a6]">
              ECOSYSTEM FEE DISTRIBUTION ALLOCATION
            </span>
            <span className="text-[#757575]">
              SELECT A SLICE TO INSPECT ROUTING
            </span>
          </div>

          <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full border border-[#2b2b2b] bg-[#0a0a0a]">
            {REVENUE_SPLITS.map((split) => (
              <button
                key={split.id}
                type="button"
                onClick={() => setSelectedSplitId(split.id)}
                style={{ width: `${split.pct}%`, backgroundColor: split.accent }}
                title={`${split.pct}% ${split.label}`}
                aria-label={`${split.pct}% ${split.label}`}
                className={`h-full transition-opacity cursor-pointer ${
                  selectedSplitId === split.id ? 'opacity-100' : 'opacity-70 hover:opacity-95'
                }`}
              />
            ))}
          </div>

          {/* 4 Split Visualization Cards */}
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {REVENUE_SPLITS.map((split) => {
              const isSelected = selectedSplitId === split.id;
              return (
                <button
                  key={split.id}
                  type="button"
                  onClick={() => setSelectedSplitId(split.id)}
                  className={`group flex flex-col justify-between rounded-lg border p-5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? `${split.borderClass} bg-[#151515]`
                      : 'border-[#2b2b2b] bg-[#0d0d0d] hover:border-[#3f3f3f] hover:bg-[#151515]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${split.badgeBg}`}
                      >
                        {split.label}
                      </span>
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: split.accent }}
                      />
                    </div>

                    <div
                      className="mt-4 font-monument text-4xl font-extrabold"
                      style={{ color: split.accent }}
                    >
                      {split.pct}%
                    </div>

                    <p className="mt-3 font-mono text-xs leading-relaxed text-[#a6a6a6]">
                      {split.summary}
                    </p>
                  </div>

                  <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-[#1f1f1f]">
                    <div
                      className={`h-full ${split.barBg}`}
                      style={{ width: `${split.pct * 2.2}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Iconic Wayback Tagline Banner */}
          <div className="mt-8 rounded-md border border-[#2b2b2b] bg-[#0a0a0a] px-5 py-4 text-center">
            <p className="font-monument text-xs sm:text-sm md:text-base font-bold uppercase tracking-wide text-white">
              FEES DISTRIBUTED TO HOLDERS AND CREATORS —{' '}
              <span className="cmy-text-gradient">
                MEMBERS ARE INCENTIVISED TO ENGAGE
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 3. INTERACTIVE 7-STEP PRINTR FLYWHEEL                                */}
      {/* ==================================================================== */}
      <section className="border-y border-[#2b2b2b] bg-[#0d0d0d]">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-20 sm:px-10 lg:px-12">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.22em] text-[#04aef0]">
                {'// 02 · SELF-REINFORCING LOOP'}
              </div>
              <h2 className="mt-2 font-monument text-2xl sm:text-4xl font-bold uppercase text-white">
                THE PRINTR FLYWHEEL
              </h2>
            </div>

            <div className="flex items-center gap-2 font-mono">
              <span className="mr-2 text-xs text-[#757575]">
                STEP{' '}
                <span className="text-white font-semibold">{activeStep.num}</span>{' '}
                / 07
              </span>
              <button
                type="button"
                onClick={stepPrev}
                aria-label="Previous flywheel step"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#2b2b2b] bg-[#151515] text-[#dddddd] transition-colors hover:border-[#04aef0] hover:text-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={stepNext}
                aria-label="Next flywheel step"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#2b2b2b] bg-[#151515] text-[#dddddd] transition-colors hover:border-[#04aef0] hover:text-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Active Step Deep-Dive Spotlight */}
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Interactive Step Cards Grid (7 Steps) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
              {FLYWHEEL_STEPS.map((step, idx) => {
                const isActive = idx === activeStepIdx;
                const StepIcon = step.Icon;
                return (
                  <button
                    key={step.num}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`group relative flex items-start gap-3.5 rounded-lg border p-4 text-left transition-all cursor-pointer ${
                      idx === FLYWHEEL_STEPS.length - 1 ? 'sm:col-span-2' : ''
                    } ${
                      isActive
                        ? 'border-[#04aef0]/80 bg-[#151515] shadow-[0_0_24px_-10px_rgba(4,174,240,0.45)]'
                        : 'border-[#2b2b2b] bg-[#101010] hover:border-[#3f3f3f] hover:bg-[#151515]'
                    }`}
                  >
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border font-monument text-xs font-bold"
                      style={{
                        borderColor: isActive ? step.accent : '#2b2b2b',
                        backgroundColor: isActive
                          ? `${step.accent}1f`
                          : '#191919',
                        color: isActive ? step.accent : '#a6a6a6',
                      }}
                    >
                      {step.num}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider">
                        <span style={{ color: step.accent }}>{step.shortTag}</span>
                        <StepIcon className="h-3.5 w-3.5 text-[#757575] group-hover:text-[#dddddd]" />
                      </div>
                      <div className="mt-1 font-monument text-xs sm:text-[13px] font-bold uppercase text-white">
                        {step.title}
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-[#757575]">
                        {step.metric}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right: Active Step Inspector Panel */}
            <div className="relative flex flex-col justify-between overflow-hidden rounded-lg border border-[#333333] bg-[#101010] p-6 sm:p-8 lg:col-span-5">
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                style={{
                  background: `linear-gradient(90deg, #01AEF0 0%, ${activeStep.accent} 50%, #F8EC1D 100%)`,
                }}
              />

              <div>
                <div className="flex items-center justify-between gap-3 font-mono">
                  <span
                    className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
                    style={{
                      borderColor: `${activeStep.accent}66`,
                      backgroundColor: `${activeStep.accent}18`,
                      color: activeStep.accent,
                    }}
                  >
                    <ActiveStepIcon className="h-3.5 w-3.5" />
                    <span>
                      STEP {activeStep.num} · {activeStep.shortTag}
                    </span>
                  </span>
                  <span className="text-[11px] uppercase text-[#757575]">
                    {activeStep.metric}
                  </span>
                </div>

                <h3 className="mt-5 font-monument text-xl sm:text-2xl font-bold uppercase leading-snug text-white">
                  {activeStep.title}
                </h3>

                <p className="mt-4 text-sm leading-relaxed text-[#bebebe]">
                  {activeStep.description}
                </p>

                <ul className="mt-6 space-y-2.5 border-t border-[#1f1f1f] pt-5 font-mono text-xs text-[#a6a6a6]">
                  {activeStep.detailPoints.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        style={{ color: activeStep.accent }}
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Step Progress Bar + Quick Action */}
              <div className="mt-8 space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase text-[#757575]">
                    <span>FLYWHEEL CYCLE</span>
                    <span>
                      {Math.round(((activeStepIdx + 1) / FLYWHEEL_STEPS.length) * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#191919]">
                    <div
                      className="shimmer-progress-gradient h-full transition-all duration-300"
                      style={{
                        width: `${((activeStepIdx + 1) / FLYWHEEL_STEPS.length) * 100}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link href="/print" className="shimmer-conic-button h-10">
                    <span className="shimmer-conic-button-inner px-4 font-monument text-[11px] font-bold uppercase tracking-wider">
                      <Flame className="h-3.5 w-3.5 text-[#f8ec1d]" />
                      <span>START AT STEP 01</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={stepNext}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#2b2b2b] bg-[#151515] px-4 font-mono text-xs uppercase text-[#dddddd] transition-colors hover:border-[#3f3f3f] hover:text-white cursor-pointer"
                  >
                    <span>NEXT STEP</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 4. PRINTR V2 VS. OTHERS COMPARISON MATRIX                            */}
      {/* ==================================================================== */}
      <section className="mx-auto w-full max-w-[1440px] px-6 py-20 sm:px-10 lg:px-12">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-mono text-xs uppercase tracking-[0.22em] text-[#f8ec1d]">
              {'// 03 · COMPETITIVE BENCHMARK'}
            </div>
            <h2 className="mt-2 font-monument text-2xl sm:text-4xl font-bold uppercase text-white">
              PRINTR V2 VS. OTHERS
            </h2>
          </div>
          <p className="max-w-xl font-mono text-xs leading-relaxed text-[#a6a6a6]">
            Why serious Solana creators, communities, and autonomous AI agents
            upgrade from rigid legacy launchpads to Printr V2 on Meteora.
          </p>
        </div>

        <div className="mt-10 overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#2b2b2b] bg-[#151515] font-mono text-[11px] uppercase tracking-wider">
                  <th className="px-5 py-4 text-[#757575] w-[22%]">CAPABILITY</th>
                  <th className="relative border-x border-[#04aef0]/35 bg-[#0f161c] px-5 py-4 text-white w-[33%]">
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />
                    <div className="flex items-center gap-2">
                      <PrintrLogo variant="color" className="h-5 w-auto" />
                      <span className="rounded bg-[#04aef0]/15 px-1.5 py-0.5 text-[10px] text-[#5fd4ff]">
                        V2 · METEORA SOLANA
                      </span>
                    </div>
                  </th>
                  <th className="px-5 py-4 text-[#a6a6a6] w-[15%]">PUMP.FUN</th>
                  <th className="px-5 py-4 text-[#a6a6a6] w-[15%]">LETSBONK</th>
                  <th className="px-5 py-4 text-[#a6a6a6] w-[15%]">BAGS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f1f1f]">
                {COMPARISON_ROWS.map((row) => (
                  <tr
                    key={row.feature}
                    className="transition-colors hover:bg-[#151515]/70"
                  >
                    <td className="px-5 py-4 font-mono text-xs font-semibold uppercase tracking-tight text-[#f0f0f0]">
                      {row.feature}
                    </td>
                    <td className="border-x border-[#04aef0]/25 bg-[#0e1419]/75 px-5 py-4">
                      <span className="inline-flex items-start gap-2 font-mono text-xs font-medium text-white">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00ff94]" />
                        <span>{row.printr}</span>
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <MatrixCell value={row.pump} />
                    </td>
                    <td className="px-5 py-4">
                      <MatrixCell value={row.letsbonk} />
                    </td>
                    <td className="px-5 py-4">
                      <MatrixCell value={row.bags} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 5. BACKERS, ECOSYSTEM & PARTNERS SHOWCASE                            */}
      {/* ==================================================================== */}
      <section className="border-y border-[#2b2b2b] bg-[#0d0d0d]">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-20 sm:px-10 lg:px-12">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.22em] text-[#00ff94]">
                {'// 04 · STACK & ECOSYSTEM'}
              </div>
              <h2 className="mt-2 font-monument text-2xl sm:text-4xl font-bold uppercase text-white">
                BACKERS, ECOSYSTEM &amp; PARTNERS
              </h2>
            </div>
            <p className="max-w-xl font-mono text-xs leading-relaxed text-[#a6a6a6]">
              Powered by Solana&apos;s premier liquidity primitives, wallet standards,
              serverless persistence, and an audit-grade Anchor PoB staking contract.
            </p>
          </div>

          {/* 6-Card Solana & Meteora Ecosystem Grid */}
          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ECOSYSTEM_PARTNERS.map((partner) => {
              const Icon = partner.Icon;
              return (
                <div
                  key={partner.name}
                  className="group relative flex flex-col justify-between rounded-lg border border-[#2b2b2b] bg-[#101010] p-5 transition-all hover:border-[#3f3f3f] hover:bg-[#151515]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-10 w-10 items-center justify-center rounded-md border"
                          style={{
                            borderColor: `${partner.accent}55`,
                            backgroundColor: `${partner.accent}14`,
                            color: partner.accent,
                          }}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="font-monument text-sm font-bold uppercase text-white">
                            {partner.name}
                          </div>
                          <div className="font-mono text-[11px] text-[#757575]">
                            {partner.role}
                          </div>
                        </div>
                      </div>
                      <span className="rounded border border-[#2b2b2b] bg-[#151515] px-2 py-0.5 font-mono text-[10px] uppercase text-[#a6a6a6]">
                        {partner.tag}
                      </span>
                    </div>

                    <p className="mt-4 font-mono text-xs leading-relaxed text-[#a6a6a6]">
                      {partner.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* V2 Storage & Anchor PoB Architecture Callouts */}
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* V2 Storage Architecture */}
            <div className="relative overflow-hidden rounded-lg border border-[#04aef0]/35 bg-[#101010] p-6">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#04aef0]/45 bg-[#04aef0]/12 text-[#5fd4ff]">
                  <Database className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                    <span className="text-[#5fd4ff]">V2 PERSISTENCE LAYER</span>
                    <span className="text-[#525252]">·</span>
                    <span className="inline-flex items-center gap-1 text-[#00ff94]">
                      <HardDrive className="h-3 w-3" />
                      <span>VERCEL BLOB + NEON POSTGRES</span>
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-monument text-sm sm:text-base font-bold uppercase text-white">
                    PERMANENT METAPLEX CDN &amp; SERVERLESS STATE
                  </h3>
                  <p className="mt-2 font-mono text-xs leading-relaxed text-[#a6a6a6]">
                    Token artwork and Metaplex-standard JSON metadata upload directly
                    to public Vercel Blob CDN URLs (well under Metaplex&apos;s 200-byte
                    URI limit), while live pool telemetry, Anti-Vamp locks, PoB
                    positions, and partner outreach persist durably in Neon Serverless
                    Postgres.
                  </p>
                </div>
              </div>
            </div>

            {/* Anchor PoB Staking Architecture */}
            <div className="relative overflow-hidden rounded-lg border border-[#d1157a]/40 bg-[#101010] p-6">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#d1157a]/50 bg-[#d1157a]/15 text-[#ff79be]">
                  <Cpu className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                    <span className="text-[#ff79be]">ON-CHAIN STAKING ENGINE</span>
                    <span className="text-[#525252]">·</span>
                    <span className="text-[#f8ec1d]">ANCHOR 0.31.1 RUST</span>
                  </div>
                  <h3 className="mt-1.5 font-monument text-sm sm:text-base font-bold uppercase text-white">
                    PROOF OF BELIEF PDA SMART CONTRACT
                  </h3>
                  <p className="mt-2 font-mono text-xs leading-relaxed text-[#a6a6a6]">
                    Deterministic <span className="text-[#f0f0f0]">StakePool</span>,{' '}
                    <span className="text-[#f0f0f0]">StakeVault</span>,{' '}
                    <span className="text-[#f0f0f0]">RewardVault</span>, and{' '}
                    <span className="text-[#f0f0f0]">StakePosition</span> PDAs enforce
                    6 fixed lock multipliers (<span className="text-[#f8ec1d]">7d 1.0x</span>{' '}
                    → <span className="text-[#f8ec1d]">180d 2.5x</span>), zero early
                    unstaking, and proportional SOL reward claims directly from wallet
                    adapter.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Historical Printr Ecosystem Backers Strip */}
          <div className="mt-8 rounded-lg border border-[#2b2b2b] bg-[#101010] px-6 py-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#757575]">
                ORIGINAL PRINTR ECOSYSTEM BACKERS
              </span>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-monument text-[11px] font-bold uppercase tracking-wider text-[#a6a6a6]">
                {HISTORICAL_BACKERS.map((backer) => (
                  <span
                    key={backer}
                    className="transition-colors hover:text-white"
                  >
                    {backer}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 6. PARTNER WITH US SECTION                                           */}
      {/* ==================================================================== */}
      <section
        id="partner"
        className="mx-auto w-full max-w-[1440px] px-6 py-20 sm:px-10 lg:px-12"
      >
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Column: APIs, White-Label SDKs & Meteora DBC Integration Copy */}
          <div className="lg:col-span-5">
            <div className="font-mono text-xs uppercase tracking-[0.22em] text-[#04aef0]">
              {'// 05 · INTEGRATIONS & SDK'}
            </div>
            <h2 className="mt-2 font-monument text-2xl sm:text-4xl font-bold uppercase text-white">
              PARTNER WITH US
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#a6a6a6]">
              Embed Printr&apos;s Meteora DBC launchpad directly inside your wallet,
              trading bot, community hub, or autonomous AI agent workflow. Ship custom
              token launches with full Proof of Belief and DAMM v2 graduation out of
              the box.
            </p>

            <div className="mt-7 space-y-3.5 font-mono">
              <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] p-4">
                <div className="flex items-center gap-2.5 text-xs font-semibold uppercase text-white">
                  <Code2 className="h-4 w-4 text-[#04aef0]" />
                  <span>WHITE-LABEL API &amp; @printr/sdk</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a6a6a6]">
                  Quote itemized Solana rent &amp; initial buy costs via{' '}
                  <span className="text-[#f0f0f0]">POST /print/quote</span> and deploy
                  custom Meteora DBC pools programmatically via{' '}
                  <span className="text-[#f0f0f0]">POST /print</span>.
                </p>
              </div>

              <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] p-4">
                <div className="flex items-center gap-2.5 text-xs font-semibold uppercase text-white">
                  <Terminal className="h-4 w-4 text-[#d1157a]" />
                  <span>AI AGENT MCP SERVER (@printr/mcp)</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a6a6a6]">
                  23+ Model Context Protocol tools enabling autonomous agents to mint
                  tokens, sign SVM transactions, claim creator fees, and stake in Proof
                  of Belief pools.
                </p>
              </div>

              <div className="rounded-lg border border-[#2b2b2b] bg-[#101010] p-4">
                <div className="flex items-center gap-2.5 text-xs font-semibold uppercase text-white">
                  <Layers className="h-4 w-4 text-[#f8ec1d]" />
                  <span>METEORA DBC &amp; CO-MARKETING</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a6a6a6]">
                  Custom fee routing splits, partner-led $PRINT points multipliers,
                  featured 3D Coverflow placement, and dedicated Solana launch support.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 font-mono text-xs">
              <Link
                href="/print"
                className="inline-flex items-center gap-1.5 rounded border border-[#2b2b2b] bg-[#151515] px-3.5 py-2 uppercase text-[#dddddd] transition-colors hover:border-[#04aef0] hover:text-white"
              >
                <span>TRY LAUNCH STUDIO</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#04aef0]" />
              </Link>
              <Link
                href="/leaderboard"
                className="inline-flex items-center gap-1.5 rounded border border-[#2b2b2b] bg-[#151515] px-3.5 py-2 uppercase text-[#dddddd] transition-colors hover:border-[#f8ec1d] hover:text-white"
              >
                <span>$PRINT LEADERBOARD</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#f8ec1d]" />
              </Link>
            </div>
          </div>

          {/* Right Column: Live Partner Outreach Form */}
          <div className="lg:col-span-7">
            <PartnerOutreachForm />
          </div>
        </div>
      </section>
    </div>
  );
}
