import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  POB_LOCK_TIERS,
  type AntiVampLock,
  type BuybackBurnRecord,
  type FeeSinkModel,
  type LaunchProfileId,
  type LeaderboardEntry,
  type PrintrTokenRecord,
  type QuoteAssetSymbol,
  type SolanaNetwork,
  type StakingLockDays,
  type StakingPositionRecord,
  type TokenCommentRecord,
  type TokenSocials,
  type TokenTradeRecord,
} from '@/types/printr';
import {
  ANTI_VAMP_LOCK_DURATION_MS,
  ANTI_VAMP_VOLUME_THRESHOLD_USD,
  METEORA_DYNAMIC_CURVE_FEE_BPS,
  METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
  PLATFORM_CURVE_FEE_BPS,
  PLATFORM_POST_GRAD_FEE_BPS,
} from '@/lib/solana/constants';
import {
  isNeonConfigured,
  loadStateFromNeon,
  saveStateToNeon,
} from '@/lib/storage/neon-db';

export interface OhlcvCandle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StoredMetadataRecord {
  id: string;
  name: string;
  symbol: string;
  description: string;
  image: string;
  imageHash: string;
  external_url?: string;
  socials?: TokenSocials;
  attributes: Array<{ trait_type: string; value: string | number }>;
  createdAt: number;
}

export interface McapMilestoneRecord {
  id: string;
  symbol: string;
  mint: string;
  mcapAchievedUsd: number;
  pointsDistributed: number;
  distributedAt: number;
  status: 'achieved' | 'active';
}

export interface PrintrDatabase {
  version: number;
  tokens: PrintrTokenRecord[];
  trades: TokenTradeRecord[];
  burns: BuybackBurnRecord[];
  stakingPositions: StakingPositionRecord[];
  comments: TokenCommentRecord[];
  antiVampLocks: AntiVampLock[];
  leaderboard: LeaderboardEntry[];
  milestones: McapMilestoneRecord[];
  metadata: Record<string, StoredMetadataRecord>;
}

const DB_DIR = process.env.VERCEL
  ? path.join('/tmp', 'printr-data')
  : path.join(process.cwd(), '.data');
const DB_PATH = path.join(DB_DIR, 'printr-db.json');

// Generate crisp CMY-styled inline SVG artwork data URIs so showcase tokens render cleanly everywhere
function makeTokenArtSvg(
  symbol: string,
  bgFrom: string,
  bgTo: string,
  accentA: string,
  accentB: string,
  motif: 'printer' | 'panda' | 'cmyk' | 'shield' | 'flame' | 'wave' | 'ring'
): string {
  const glyphMap: Record<typeof motif, string> = {
    printer: `<rect x="44" y="42" width="112" height="32" rx="6" fill="#0a0a0a" stroke="${accentA}" stroke-width="4"/><rect x="34" y="70" width="132" height="58" rx="10" fill="#151515" stroke="#ffffff" stroke-width="4"/><rect x="52" y="106" width="96" height="54" rx="4" fill="#f0f0f0"/><line x1="66" y1="122" x2="134" y2="122" stroke="#0a0a0a" stroke-width="4"/><line x1="66" y1="136" x2="118" y2="136" stroke="${accentB}" stroke-width="4"/><circle cx="144" cy="88" r="6" fill="${accentA}"/>`,
    panda: `<circle cx="58" cy="58" r="22" fill="#0a0a0a" stroke="#ffffff" stroke-width="4"/><circle cx="142" cy="58" r="22" fill="#0a0a0a" stroke="#ffffff" stroke-width="4"/><circle cx="100" cy="108" r="54" fill="#101010" stroke="#ffffff" stroke-width="5"/><polygon points="56,92 96,92 90,118 60,118" fill="${accentA}" stroke="#fff" stroke-width="3"/><polygon points="104,92 144,92 140,118 110,118" fill="${accentB}" stroke="#fff" stroke-width="3"/><line x1="94" y1="100" x2="106" y2="100" stroke="#fff" stroke-width="4"/><path d="M84 136 Q100 148 116 136" fill="none" stroke="#f8ec1d" stroke-width="4" stroke-linecap="round"/>`,
    cmyk: `<circle cx="80" cy="88" r="40" fill="#01AEF0" fill-opacity="0.82"/><circle cx="120" cy="88" r="40" fill="#D1157A" fill-opacity="0.82"/><circle cx="100" cy="122" r="40" fill="#F8EC1D" fill-opacity="0.82"/><circle cx="100" cy="100" r="18" fill="#0a0a0a" stroke="#fff" stroke-width="3"/>`,
    shield: `<path d="M100 32 L156 56 V108 C156 142 132 164 100 176 C68 164 44 142 44 108 V56 Z" fill="#101010" stroke="${accentA}" stroke-width="5"/><path d="M78 102 L94 118 L126 82" fill="none" stroke="${accentB}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
    flame: `<path d="M104 30 C138 66 154 96 144 132 C136 158 118 172 100 172 C76 172 56 152 56 122 C56 96 74 72 86 58 C88 76 96 82 104 72 C108 58 108 44 104 30 Z" fill="${accentA}" stroke="#ffffff" stroke-width="4"/><path d="M102 88 C118 108 122 128 114 144 C108 154 94 156 86 146 C78 136 82 114 102 88 Z" fill="${accentB}"/>`,
    wave: `<path d="M24 144 Q64 140 94 96 T176 46" fill="none" stroke="${accentA}" stroke-width="8" stroke-linecap="round"/><path d="M24 162 Q68 156 102 114 T176 68" fill="none" stroke="${accentB}" stroke-width="5" stroke-linecap="round" stroke-dasharray="10 8"/><circle cx="144" cy="64" r="10" fill="#f8ec1d"/>`,
    ring: `<circle cx="100" cy="100" r="56" fill="none" stroke="${accentA}" stroke-width="10"/><circle cx="100" cy="100" r="36" fill="none" stroke="${accentB}" stroke-width="6" stroke-dasharray="14 8"/><circle cx="100" cy="100" r="14" fill="#f8ec1d"/>`,
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgFrom}"/><stop offset="100%" stop-color="${bgTo}"/></linearGradient></defs><rect width="200" height="200" rx="20" fill="url(#g)"/><rect x="6" y="6" width="188" height="188" rx="16" fill="none" stroke="#2b2b2b" stroke-width="2"/>${glyphMap[motif]}<text x="100" y="186" text-anchor="middle" fill="#f0f0f0" font-family="monospace" font-size="14" font-weight="700">$${symbol}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function createInitialSeedDatabase(): PrintrDatabase {
  const now = Date.now();
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const SOL_REF_USD = 165;

  const tokens: PrintrTokenRecord[] = [
    {
      mint: 'BRRR7xK9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ11',
      poolAddress: 'DBCp1Brrr9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ',
      configAddress: 'CFGp1Brrr9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ',
      network: 'devnet',
      name: 'Printr Machine',
      symbol: 'BRRR',
      description:
        'Flagship Solana Proof-of-Belief meme engine. 100% of custom trading fees route to locked believers on Meteora DAMM v2.',
      image: makeTokenArtSvg('BRRR', '#0b1624', '#1a0a16', '#01AEF0', '#D1157A', 'printer'),
      metadataUri: '/api/metadata/seed-brrr',
      socials: {
        website: 'https://printr.money',
        twitter: 'https://x.com/printr_money',
        telegram: 'https://t.me/printr_money',
      },
      creator: 'Choi9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ8888',
      createdAt: now - 36 * HOUR,
      profileId: 'bluechip',
      feeSink: 'stake_pool',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 75,
      startingMcUsd: 20_000,
      graduationMcUsd: 200_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 80,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 50,
        antiSniperEnabled: true,
        antiSniperStartBps: 5000,
        antiSniperDurationSec: 120,
      },
      priceUsd: 0.0004185,
      priceQuote: 0.0004185 / SOL_REF_USD,
      marketCapUsd: 418_500,
      volume24hUsd: 284_900,
      txns24h: 1842,
      holdersCount: 1294,
      change24hPct: 186.4,
      quoteReserve: 468.5,
      migrationQuoteThreshold: 468.5,
      curveProgressPct: 100,
      isMigrated: true,
      dammV2PoolAddress: 'DAMM2Brrr9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ',
      unclaimedCreatorFeeQuote: 14.82,
      totalFeesGeneratedQuote: 89.4,
      stakedSupplyPct: 42.8,
      totalBurnedTokens: 0,
      antiVampActive: true,
      antiVampExpiresAt: now + 41 * HOUR,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xBrrrLaunchSigDemo9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ11',
    },
    {
      mint: 'CHOI4mRk8vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
      poolAddress: 'DBCp2Choi8vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
      configAddress: 'CFGp2Choi8vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
      network: 'devnet',
      name: 'Fat Choi',
      symbol: 'CHOI',
      description:
        'Official CMY shades bear mascot. Every swap feeds the atomic Solana Buyback & Burn flywheel straight to the incinerator.',
      image: makeTokenArtSvg('CHOI', '#1b0a18', '#151206', '#01AEF0', '#D1157A', 'panda'),
      metadataUri: '/api/metadata/seed-choi',
      socials: {
        twitter: 'https://x.com/fatchoi_sol',
        telegram: 'https://t.me/fatchoi_sol',
      },
      creator: 'FatC3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ224mRk8vNp',
      createdAt: now - 14 * HOUR,
      profileId: 'growth',
      feeSink: 'buyback',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 80,
      startingMcUsd: 5_000,
      graduationMcUsd: 100_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 80,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 50,
        antiSniperEnabled: true,
        antiSniperStartBps: 5000,
        antiSniperDurationSec: 120,
      },
      priceUsd: 0.0000942,
      priceQuote: 0.0000942 / SOL_REF_USD,
      marketCapUsd: 94_200,
      volume24hUsd: 168_400,
      txns24h: 1126,
      holdersCount: 742,
      change24hPct: 92.7,
      quoteReserve: 174.8,
      migrationQuoteThreshold: 186.0,
      curveProgressPct: 94,
      isMigrated: false,
      unclaimedCreatorFeeQuote: 8.64,
      totalFeesGeneratedQuote: 41.2,
      stakedSupplyPct: 0,
      totalBurnedTokens: 38_400_000,
      antiVampActive: true,
      antiVampExpiresAt: now + 44 * HOUR,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xChoiLaunchSigDemo8vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
    },
    {
      mint: 'CMYK9pLw4vQm7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ33',
      poolAddress: 'DBCp3Cmyk4vQm7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ33',
      configAddress: 'CFGp3Cmyk4vQm7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ33',
      network: 'devnet',
      name: 'Ink Cartridge',
      symbol: 'CMYK',
      description:
        'USDC-paired Bluechip token leveraging native Meteora DAMM v2 Liquidity Compounding. Zero bonding curve tax; 100% post-grad LP growth.',
      image: makeTokenArtSvg('CMYK', '#081820', '#1c0c14', '#01AEF0', '#D1157A', 'cmyk'),
      metadataUri: '/api/metadata/seed-cmyk',
      socials: {
        website: 'https://cmyk.printr.money',
        twitter: 'https://x.com/cmyk_solana',
        github: 'https://github.com/printr-solana',
      },
      creator: 'InkP7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ339pLw4vQm',
      createdAt: now - 48 * HOUR,
      profileId: 'bluechip',
      feeSink: 'liquidity_pool',
      quoteAsset: 'USDC',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 75,
      startingMcUsd: 20_000,
      graduationMcUsd: 200_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 0,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 75,
        antiSniperEnabled: true,
        antiSniperStartBps: 3000,
        antiSniperDurationSec: 90,
      },
      priceUsd: 0.000312,
      priceQuote: 0.000312,
      marketCapUsd: 312_000,
      volume24hUsd: 142_800,
      txns24h: 894,
      holdersCount: 618,
      change24hPct: 64.2,
      quoteReserve: 64_500,
      migrationQuoteThreshold: 64_500,
      curveProgressPct: 100,
      isMigrated: true,
      dammV2PoolAddress: 'DAMM2Cmyk4vQm7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ33',
      unclaimedCreatorFeeQuote: 0,
      totalFeesGeneratedQuote: 2_890,
      stakedSupplyPct: 0,
      totalBurnedTokens: 0,
      antiVampActive: true,
      antiVampExpiresAt: now + 32 * HOUR,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xCmykLaunchSigDemo4vQm7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ33',
    },
    {
      mint: 'BELF2qMx6vRp9xKt4yTz8sFh3jMc1mVa7uXe5bNpQ44',
      poolAddress: 'DBCp4Belf6vRp9xKt4yTz8sFh3jMc1mVa7uXe5bNpQ44',
      configAddress: 'CFGp4Belf6vRp9xKt4yTz8sFh3jMc1mVa7uXe5bNpQ44',
      network: 'devnet',
      name: 'Proof of Belief',
      symbol: 'BELIEF',
      description:
        'Community-owned CTO experiment where 180-day lockers capture 2.5x boosted SOL fee yield. Approaching DAMM v2 graduation.',
      image: makeTokenArtSvg('BELIEF', '#071b16', '#0a1224', '#00ff94', '#01AEF0', 'shield'),
      metadataUri: '/api/metadata/seed-belief',
      socials: {
        twitter: 'https://x.com/belief_pob',
        telegram: 'https://t.me/belief_pob',
      },
      creator: 'PoB4yTz8sFh3jMc1mVa7uXe5bNpQ442qMx6vRp9xKt',
      createdAt: now - 9 * HOUR,
      profileId: 'growth',
      feeSink: 'stake_pool',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 80,
      startingMcUsd: 5_000,
      graduationMcUsd: 100_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 100,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 60,
        antiSniperEnabled: true,
        antiSniperStartBps: 5000,
        antiSniperDurationSec: 120,
      },
      priceUsd: 0.0000861,
      priceQuote: 0.0000861 / SOL_REF_USD,
      marketCapUsd: 86_100,
      volume24hUsd: 78_500,
      txns24h: 645,
      holdersCount: 488,
      change24hPct: 51.3,
      quoteReserve: 160.0,
      migrationQuoteThreshold: 186.0,
      curveProgressPct: 86,
      isMigrated: false,
      unclaimedCreatorFeeQuote: 5.95,
      totalFeesGeneratedQuote: 22.8,
      stakedSupplyPct: 36.4,
      totalBurnedTokens: 0,
      antiVampActive: false,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xBelfLaunchSigDemo6vRp9xKt4yTz8sFh3jMc1mVa7uXe5bNpQ44',
    },
    {
      mint: 'THRM6vNz2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
      poolAddress: 'DBCp5Thrm2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
      configAddress: 'CFGp5Thrm2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
      network: 'devnet',
      name: 'Receipt Printer',
      symbol: 'THERMAL',
      description:
        'Graduated Memecoin profile with relentless on-chain Buyback & Burn. Over 2.1% of total supply already incinerated.',
      image: makeTokenArtSvg('THERMAL', '#220b12', '#1a1008', '#fa7777', '#F8EC1D', 'flame'),
      metadataUri: '/api/metadata/seed-thermal',
      socials: {
        twitter: 'https://x.com/thermal_sol',
      },
      creator: 'Burn8yTz1sFh9jNc3mVa2uXe7bNpQ556vNz2vSp4xLt',
      createdAt: now - 28 * HOUR,
      profileId: 'memecoin',
      feeSink: 'buyback',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 80,
      startingMcUsd: 3_000,
      graduationMcUsd: 69_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 75,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 45,
        antiSniperEnabled: true,
        antiSniperStartBps: 4000,
        antiSniperDurationSec: 90,
      },
      priceUsd: 0.0001548,
      priceQuote: 0.0001548 / SOL_REF_USD,
      marketCapUsd: 154_800,
      volume24hUsd: 96_200,
      txns24h: 790,
      holdersCount: 534,
      change24hPct: 44.8,
      quoteReserve: 128.0,
      migrationQuoteThreshold: 128.0,
      curveProgressPct: 100,
      isMigrated: true,
      dammV2PoolAddress: 'DAMM2Thrm2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
      unclaimedCreatorFeeQuote: 4.12,
      totalFeesGeneratedQuote: 31.6,
      stakedSupplyPct: 0,
      totalBurnedTokens: 21_600_000,
      antiVampActive: false,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xThrmLaunchSigDemo2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
    },
    {
      mint: 'TONR8wPz5vTp1xMt3yTz7sFh4jPc9mVa6uXe2bNpQ66',
      poolAddress: 'DBCp6Tonr5vTp1xMt3yTz7sFh4jPc9mVa6uXe2bNpQ66',
      configAddress: 'CFGp6Tonr5vTp1xMt3yTz7sFh4jPc9mVa6uXe2bNpQ66',
      network: 'devnet',
      name: 'Cyan Toner',
      symbol: 'TONER',
      description:
        'Custom 85/15 curve allocation with transparent Creator Wallet fee routing funding open-source Solana charting bots.',
      image: makeTokenArtSvg('TONER', '#051a26', '#0d1117', '#04aef0', '#00ff94', 'wave'),
      metadataUri: '/api/metadata/seed-toner',
      socials: {
        website: 'https://toner.dev',
        github: 'https://github.com/cyan-toner',
      },
      creator: 'Tnr3yTz7sFh4jPc9mVa6uXe2bNpQ668wPz5vTp1xMt',
      createdAt: now - 3 * HOUR,
      profileId: 'custom',
      feeSink: 'dev',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 85,
      startingMcUsd: 8_000,
      graduationMcUsd: 85_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 50,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 30,
        antiSniperEnabled: false,
        antiSniperStartBps: 90,
        antiSniperDurationSec: 0,
      },
      priceUsd: 0.0000428,
      priceQuote: 0.0000428 / SOL_REF_USD,
      marketCapUsd: 42_800,
      volume24hUsd: 34_100,
      txns24h: 318,
      holdersCount: 215,
      change24hPct: 28.5,
      quoteReserve: 79.0,
      migrationQuoteThreshold: 152.0,
      curveProgressPct: 52,
      isMigrated: false,
      unclaimedCreatorFeeQuote: 2.34,
      totalFeesGeneratedQuote: 6.8,
      stakedSupplyPct: 0,
      totalBurnedTokens: 0,
      antiVampActive: false,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xTonrLaunchSigDemo5vTp1xMt3yTz7sFh4jPc9mVa6uXe2bNpQ66',
    },
    {
      mint: 'SPLT3xQz8vUp6xNt9yTz4sFh2jQc5mVa8uXe1bNpQ77',
      poolAddress: 'DBCp7Splt8vUp6xNt9yTz4sFh2jQc5mVa8uXe1bNpQ77',
      configAddress: 'CFGp7Splt8vUp6xNt9yTz4sFh2jQc5mVa8uXe1bNpQ77',
      network: 'devnet',
      name: 'Magenta Splat',
      symbol: 'SPLAT',
      description:
        'Pure zero-custom-fee community meme launch on Meteora DBC. Lowest trading friction possible — 0% dev cut forever.',
      image: makeTokenArtSvg('SPLAT', '#24081b', '#120814', '#e84393', '#ec6bff', 'ring'),
      metadataUri: '/api/metadata/seed-splat',
      socials: {
        twitter: 'https://x.com/magentasplat',
      },
      creator: 'Spl9yTz4sFh2jQc5mVa8uXe1bNpQ773xQz8vUp6xNt',
      createdAt: now - 95 * 60 * 1000,
      profileId: 'memecoin',
      feeSink: 'none',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 80,
      startingMcUsd: 3_000,
      graduationMcUsd: 69_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 0,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 0,
        antiSniperEnabled: false,
        antiSniperStartBps: 40,
        antiSniperDurationSec: 0,
      },
      priceUsd: 0.0000246,
      priceQuote: 0.0000246 / SOL_REF_USD,
      marketCapUsd: 24_600,
      volume24hUsd: 19_400,
      txns24h: 204,
      holdersCount: 142,
      change24hPct: 19.2,
      quoteReserve: 43.5,
      migrationQuoteThreshold: 128.0,
      curveProgressPct: 34,
      isMigrated: false,
      unclaimedCreatorFeeQuote: 0,
      totalFeesGeneratedQuote: 1.9,
      stakedSupplyPct: 0,
      totalBurnedTokens: 0,
      antiVampActive: false,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xSpltLaunchSigDemo8vUp6xNt9yTz4sFh2jQc5mVa8uXe1bNpQ77',
    },
    {
      mint: 'CURV5yRz1vVp8xPt6yTz9sFh7jRc2mVa4uXe8bNpQ88',
      poolAddress: 'DBCp8Curv1vVp8xPt6yTz9sFh7jRc2mVa4uXe8bNpQ88',
      configAddress: 'CFGp8Curv1vVp8xPt6yTz9sFh7jRc2mVa4uXe8bNpQ88',
      network: 'devnet',
      name: 'Meteora Curve',
      symbol: 'CURVE',
      description:
        'Custom 70/30 liquidity-heavy curve engineered for deep DAMM v2 auto-compounding pools upon graduation.',
      image: makeTokenArtSvg('CURVE', '#081b15', '#0a1420', '#00ff94', '#F8EC1D', 'wave'),
      metadataUri: '/api/metadata/seed-curve',
      socials: {
        website: 'https://meteora.ag',
      },
      creator: 'Crv6yTz9sFh7jRc2mVa4uXe8bNpQ885yRz1vVp8xPt',
      createdAt: now - 42 * 60 * 1000,
      profileId: 'custom',
      feeSink: 'liquidity_pool',
      quoteAsset: 'SOL',
      totalSupply: 100_000_000,
      supplyOnCurvePct: 70,
      startingMcUsd: 10_000,
      graduationMcUsd: 120_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 0,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 85,
        antiSniperEnabled: true,
        antiSniperStartBps: 5000,
        antiSniperDurationSec: 120,
      },
      priceUsd: 0.000189,
      priceQuote: 0.000189 / SOL_REF_USD,
      marketCapUsd: 18_900,
      volume24hUsd: 12_800,
      txns24h: 112,
      holdersCount: 89,
      change24hPct: 11.4,
      quoteReserve: 46.2,
      migrationQuoteThreshold: 220.0,
      curveProgressPct: 21,
      isMigrated: false,
      unclaimedCreatorFeeQuote: 0,
      totalFeesGeneratedQuote: 0.94,
      stakedSupplyPct: 0,
      totalBurnedTokens: 0,
      antiVampActive: false,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xCurvLaunchSigDemo1vVp8xPt6yTz9sFh7jRc2mVa4uXe8bNpQ88',
    },
    {
      mint: 'PAND7zSz3vWp2xQt5yTz2sFh6jSc4mVa9uXe4bNpQ99',
      poolAddress: 'DBCp9Pand3vWp2xQt5yTz2sFh6jSc4mVa9uXe4bNpQ99',
      configAddress: 'CFGp9Pand3vWp2xQt5yTz2sFh6jSc4mVa9uXe4bNpQ99',
      network: 'devnet',
      name: 'Choi Shades',
      symbol: 'PANDA',
      description:
        'Freshly printed Memecoin with PoB staking enabled from block 0. Early believers locking 180d for maximum fee capture.',
      image: makeTokenArtSvg('PANDA', '#141414', '#0b1824', '#F8EC1D', '#01AEF0', 'panda'),
      metadataUri: '/api/metadata/seed-panda',
      socials: {
        twitter: 'https://x.com/choishades',
        telegram: 'https://t.me/choishades',
      },
      creator: 'Pnd5yTz2sFh6jSc4mVa9uXe4bNpQ997zSz3vWp2xQt',
      createdAt: now - 18 * 60 * 1000,
      profileId: 'memecoin',
      feeSink: 'stake_pool',
      quoteAsset: 'SOL',
      totalSupply: 1_000_000_000,
      supplyOnCurvePct: 80,
      startingMcUsd: 3_000,
      graduationMcUsd: 69_000,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps: 60,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps: 40,
        antiSniperEnabled: true,
        antiSniperStartBps: 5000,
        antiSniperDurationSec: 120,
      },
      priceUsd: 0.0000112,
      priceQuote: 0.0000112 / SOL_REF_USD,
      marketCapUsd: 11_200,
      volume24hUsd: 7_600,
      txns24h: 74,
      holdersCount: 58,
      change24hPct: -4.3,
      quoteReserve: 17.9,
      migrationQuoteThreshold: 128.0,
      curveProgressPct: 14,
      isMigrated: false,
      unclaimedCreatorFeeQuote: 0.42,
      totalFeesGeneratedQuote: 0.88,
      stakedSupplyPct: 18.2,
      totalBurnedTokens: 0,
      antiVampActive: false,
      isDemo: true,
      isOnChain: false,
      txSignature: '5xPandLaunchSigDemo3vWp2xQt5yTz2sFh6jSc4mVa9uXe4bNpQ99',
    },
  ];

  // Seed realistic recent trades across showcase tokens
  const sampleTraders = [
    '7xK9vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ1111',
    '4mRk8vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ2222',
    '9pLw4vQm7xNr2yTz6sFh1jKc8mVa5uXe3bNpQ3333',
    '2qMx6vRp9xKt4yTz8sFh3jMc1mVa7uXe5bNpQ4444',
    '6vNz2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ5555',
    '8wPz5vTp1xMt3yTz7sFh4jPc9mVa6uXe2bNpQ6666',
  ];

  const trades: TokenTradeRecord[] = [];
  tokens.forEach((t, tIdx) => {
    for (let i = 0; i < 8; i++) {
      const side: 'buy' | 'sell' = i % 3 === 0 ? 'sell' : 'buy';
      const amountQuote =
        t.quoteAsset === 'USDC'
          ? Number((180 + ((i * 73 + tIdx * 41) % 920)).toFixed(2))
          : Number((0.35 + (((i * 37 + tIdx * 19) % 45) / 10)).toFixed(3));
      const usdValue =
        t.quoteAsset === 'USDC'
          ? amountQuote
          : Number((amountQuote * SOL_REF_USD).toFixed(2));
      const priceFactor = 1 - (i * 0.015 * (side === 'buy' ? 1 : -0.6));
      const tradePriceUsd = Number((t.priceUsd * Math.max(0.5, priceFactor)).toFixed(9));
      const amountToken = Math.round(usdValue / tradePriceUsd);
      trades.push({
        id: `seed-trade-${t.symbol.toLowerCase()}-${i}`,
        mint: t.mint,
        side,
        amountQuote,
        amountToken,
        priceUsd: tradePriceUsd,
        usdValue,
        trader: sampleTraders[(i + tIdx) % sampleTraders.length],
        timestamp: now - (i + 1) * (4 + tIdx) * 60 * 1000,
        signature: `5xSeedTrade${t.symbol}${i}vQmP2nLdW8yTz4sFh6jRc3mVa9uXe1bNpQ`,
        feeQuote: Number((amountQuote * 0.012).toFixed(5)),
      });
    }
  });

  // Seed Buyback & Burn logs for $CHOI and $THERMAL
  const burns: BuybackBurnRecord[] = [
    {
      id: 'burn-choi-1',
      mint: tokens[1].mint,
      quoteSpent: 6.4,
      tokensBurned: 12_800_000,
      usdValue: 1056,
      timestamp: now - 2 * HOUR,
      signature: '3yBurnChoi1vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
      executor: tokens[1].creator,
    },
    {
      id: 'burn-choi-2',
      mint: tokens[1].mint,
      quoteSpent: 8.2,
      tokensBurned: 15_100_000,
      usdValue: 1353,
      timestamp: now - 6 * HOUR,
      signature: '3yBurnChoi2vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
      executor: tokens[1].creator,
    },
    {
      id: 'burn-choi-3',
      mint: tokens[1].mint,
      quoteSpent: 5.5,
      tokensBurned: 10_500_000,
      usdValue: 907.5,
      timestamp: now - 11 * HOUR,
      signature: '3yBurnChoi3vNp3xWq7yTz2sFh5jLc9mVa1uXe6bNpQ22',
      executor: tokens[1].creator,
    },
    {
      id: 'burn-thermal-1',
      mint: tokens[4].mint,
      quoteSpent: 7.8,
      tokensBurned: 11_400_000,
      usdValue: 1287,
      timestamp: now - 4 * HOUR,
      signature: '3yBurnThrm1vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
      executor: tokens[4].creator,
    },
    {
      id: 'burn-thermal-2',
      mint: tokens[4].mint,
      quoteSpent: 6.1,
      tokensBurned: 10_200_000,
      usdValue: 1006.5,
      timestamp: now - 15 * HOUR,
      signature: '3yBurnThrm2vSp4xLt8yTz1sFh9jNc3mVa2uXe7bNpQ55',
      executor: tokens[4].creator,
    },
  ];

  // Seed PoB Staking positions for $BRRR, $BELIEF, $PANDA
  const stakingPositions: StakingPositionRecord[] = [
    {
      id: 'stake-brrr-1',
      mint: tokens[0].mint,
      symbol: 'BRRR',
      owner: sampleTraders[0],
      amount: 14_500_000,
      lockDays: 180,
      multiplier: 2.5,
      weightedStake: 36_250_000,
      createdAt: now - 30 * HOUR,
      unlocksAt: now + 178 * DAY,
      claimableQuote: 4.85,
      claimedQuote: 2.1,
      closed: false,
    },
    {
      id: 'stake-brrr-2',
      mint: tokens[0].mint,
      symbol: 'BRRR',
      owner: sampleTraders[1],
      amount: 9_200_000,
      lockDays: 90,
      multiplier: 1.75,
      weightedStake: 16_100_000,
      createdAt: now - 24 * HOUR,
      unlocksAt: now + 89 * DAY,
      claimableQuote: 2.14,
      claimedQuote: 0.9,
      closed: false,
    },
    {
      id: 'stake-brrr-3',
      mint: tokens[0].mint,
      symbol: 'BRRR',
      owner: tokens[0].creator,
      amount: 22_000_000,
      lockDays: 180,
      multiplier: 2.5,
      weightedStake: 55_000_000,
      createdAt: now - 35 * HOUR,
      unlocksAt: now + 178 * DAY,
      claimableQuote: 7.42,
      claimedQuote: 4.3,
      closed: false,
    },
    {
      id: 'stake-belief-1',
      mint: tokens[3].mint,
      symbol: 'BELIEF',
      owner: sampleTraders[2],
      amount: 12_000_000,
      lockDays: 60,
      multiplier: 1.5,
      weightedStake: 18_000_000,
      createdAt: now - 7 * HOUR,
      unlocksAt: now + 59 * DAY,
      claimableQuote: 1.92,
      claimedQuote: 0,
      closed: false,
    },
    {
      id: 'stake-belief-2',
      mint: tokens[3].mint,
      symbol: 'BELIEF',
      owner: sampleTraders[3],
      amount: 18_500_000,
      lockDays: 180,
      multiplier: 2.5,
      weightedStake: 46_250_000,
      createdAt: now - 8 * HOUR,
      unlocksAt: now + 179 * DAY,
      claimableQuote: 3.84,
      claimedQuote: 0.5,
      closed: false,
    },
    {
      id: 'stake-panda-1',
      mint: tokens[8].mint,
      symbol: 'PANDA',
      owner: sampleTraders[4],
      amount: 8_000_000,
      lockDays: 30,
      multiplier: 1.3,
      weightedStake: 10_400_000,
      createdAt: now - 15 * 60 * 1000,
      unlocksAt: now + 30 * DAY,
      claimableQuote: 0.18,
      claimedQuote: 0,
      closed: false,
    },
  ];

  // Seed Community Comments
  const comments: TokenCommentRecord[] = [
    {
      id: 'cmt-brrr-1',
      mint: tokens[0].mint,
      author: sampleTraders[0],
      text: 'Locked 14.5M $BRRR for 180 days (2.5x). Already claimed 2.1 SOL from DAMM v2 fees. Proof of Belief > dev extraction.',
      timestamp: now - 3 * HOUR,
    },
    {
      id: 'cmt-brrr-2',
      mint: tokens[0].mint,
      author: sampleTraders[2],
      text: 'Anti-Vamp 48h shield kicked in right as we crossed $100K daily vol. Zero copycats getting through.',
      timestamp: now - 1 * HOUR,
    },
    {
      id: 'cmt-choi-1',
      mint: tokens[1].mint,
      author: sampleTraders[1],
      text: '94% on the Meteora DBC curve! Only ~11 SOL left until DAMM v2 graduation and 38.4M tokens already torched.',
      timestamp: now - 25 * 60 * 1000,
    },
    {
      id: 'cmt-cmyk-1',
      mint: tokens[2].mint,
      author: sampleTraders[3],
      text: 'Native Meteora DAMM v2 compounding pool is thickening every hour. Best slippage on Solana.',
      timestamp: now - 5 * HOUR,
    },
    {
      id: 'cmt-belief-1',
      mint: tokens[3].mint,
      author: sampleTraders[4],
      text: '36.4% of supply locked in PoB staking before graduation even hits. CTO believers are diamond-handed.',
      timestamp: now - 40 * 60 * 1000,
    },
  ];

  // Active 48h Anti-Vamp Locks for all tokens >= $100K 24h volume
  const antiVampLocks: AntiVampLock[] = tokens
    .filter((t) => t.antiVampActive && t.volume24hUsd >= ANTI_VAMP_VOLUME_THRESHOLD_USD)
    .map((t) => ({
      symbol: t.symbol.toUpperCase(),
      protectedMint: t.mint,
      protectedName: t.name,
      volume24hUsd: t.volume24hUsd,
      activatedAt: (t.antiVampExpiresAt ?? now + ANTI_VAMP_LOCK_DURATION_MS) - ANTI_VAMP_LOCK_DURATION_MS,
      expiresAt: t.antiVampExpiresAt ?? now + ANTI_VAMP_LOCK_DURATION_MS,
    }));

  // $PRINT Points Leaderboard
  const leaderboard: LeaderboardEntry[] = [
    {
      rank: 1,
      address: sampleTraders[0],
      handle: 'printer_maxi.sol',
      points: 184_500,
      tokensLaunched: 6,
      volumeTradedUsd: 78_200,
      stakedValueUsd: 24_600,
      multiplierLabel: '2.5x PoB + 10x Launch',
    },
    {
      rank: 2,
      address: tokens[0].creator,
      handle: 'fat_choi.sol',
      points: 142_800,
      tokensLaunched: 4,
      volumeTradedUsd: 61_400,
      stakedValueUsd: 19_200,
      multiplierLabel: '2.5x PoB Believer',
    },
    {
      rank: 3,
      address: sampleTraders[1],
      handle: 'meteora_lp.sol',
      points: 118_350,
      tokensLaunched: 3,
      volumeTradedUsd: 54_100,
      stakedValueUsd: 12_800,
      multiplierLabel: '2x Trading Boost',
    },
    {
      rank: 4,
      address: sampleTraders[2],
      handle: 'cmyk_whale.sol',
      points: 96_420,
      tokensLaunched: 2,
      volumeTradedUsd: 43_900,
      stakedValueUsd: 10_400,
      multiplierLabel: '1.75x PoB Lock',
    },
    {
      rank: 5,
      address: sampleTraders[3],
      handle: 'damm_graduator.sol',
      points: 74_900,
      tokensLaunched: 2,
      volumeTradedUsd: 33_200,
      stakedValueUsd: 8_100,
      multiplierLabel: '2x Trading Boost',
    },
    {
      rank: 6,
      address: sampleTraders[4],
      handle: 'burn_incinerator.sol',
      points: 58_120,
      tokensLaunched: 1,
      volumeTradedUsd: 26_500,
      stakedValueUsd: 4_300,
      multiplierLabel: '1.5x PoB Lock',
    },
    {
      rank: 7,
      address: sampleTraders[5],
      handle: 'sniper_shield.sol',
      points: 41_600,
      tokensLaunched: 1,
      volumeTradedUsd: 18_800,
      stakedValueUsd: 2_900,
      multiplierLabel: '1.3x PoB Lock',
    },
  ];

  // MCAP Milestones
  const milestones: McapMilestoneRecord[] = [
    {
      id: 'ms-brrr-250k',
      symbol: 'BRRR',
      mint: tokens[0].mint,
      mcapAchievedUsd: 250_000,
      pointsDistributed: 50_000,
      distributedAt: now - 12 * HOUR,
      status: 'achieved',
    },
    {
      id: 'ms-cmyk-250k',
      symbol: 'CMYK',
      mint: tokens[2].mint,
      mcapAchievedUsd: 250_000,
      pointsDistributed: 50_000,
      distributedAt: now - 18 * HOUR,
      status: 'achieved',
    },
    {
      id: 'ms-thermal-100k',
      symbol: 'THERMAL',
      mint: tokens[4].mint,
      mcapAchievedUsd: 100_000,
      pointsDistributed: 20_000,
      distributedAt: now - 20 * HOUR,
      status: 'achieved',
    },
    {
      id: 'ms-choi-100k',
      symbol: 'CHOI',
      mint: tokens[1].mint,
      mcapAchievedUsd: 100_000,
      pointsDistributed: 20_000,
      distributedAt: now,
      status: 'active',
    },
  ];

  // Pre-seed metadata entries for showcase tokens
  const metadata: Record<string, StoredMetadataRecord> = {};
  for (const t of tokens) {
    const id = t.metadataUri.replace('/api/metadata/', '');
    metadata[id] = {
      id,
      name: t.name,
      symbol: t.symbol,
      description: t.description,
      image: t.image,
      imageHash: crypto.createHash('sha256').update(t.image).digest('hex').slice(0, 16),
      external_url: t.socials?.website ?? 'https://printr.money',
      socials: t.socials,
      attributes: [
        { trait_type: 'Launch Profile', value: t.profileId },
        { trait_type: 'Fee Model', value: t.feeSink },
        { trait_type: 'Quote Asset', value: t.quoteAsset },
        { trait_type: 'DEX Target', value: 'Meteora DAMM v2' },
      ],
      createdAt: t.createdAt,
    };
  }

  return {
    version: 1,
    tokens,
    trades,
    burns,
    stakingPositions,
    comments,
    antiVampLocks,
    leaderboard,
    milestones,
    metadata,
  };
}

// Keep a singleton in globalThis so Next.js hot reloads & Route Handlers share state cleanly
const NEON_CACHE_TTL_MS = 3_000;

const globalForPrintr = globalThis as unknown as {
  __printrDb?: PrintrDatabase;
  __printrDbLoadedAt?: number;
};

function loadDbFromDisk(): PrintrDatabase | null {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PrintrDatabase;
      if (parsed && Array.isArray(parsed.tokens) && parsed.tokens.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to in-memory seed on read/parse error
  }
  return null;
}

function persistDbToDisk(db: PrintrDatabase): void {
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
  } catch {
    // Safe in-memory fallback (e.g., read-only serverless FS)
  }
}

export function getPrintrDb(): PrintrDatabase {
  if (!globalForPrintr.__printrDb) {
    const onDisk = loadDbFromDisk();
    if (onDisk) {
      globalForPrintr.__printrDb = onDisk;
    } else {
      const seeded = createInitialSeedDatabase();
      globalForPrintr.__printrDb = seeded;
      persistDbToDisk(seeded);
    }
  }
  return globalForPrintr.__printrDb;
}

export function savePrintrDb(db: PrintrDatabase): void {
  globalForPrintr.__printrDb = db;
  globalForPrintr.__printrDbLoadedAt = 0;
  persistDbToDisk(db);
}

/**
 * Loads the latest PrintrDatabase, preferring Neon Serverless Postgres when configured.
 * Uses a short 3-second memory cache TTL (invalidated on every save) and automatically seeds
 * Neon on first boot when the 'main' state row does not yet exist.
 */
export async function getPrintrDbAsync(
  forceRefresh = false
): Promise<PrintrDatabase> {
  if (isNeonConfigured()) {
    const now = Date.now();
    const cachedAt = globalForPrintr.__printrDbLoadedAt ?? 0;
    if (
      !forceRefresh &&
      globalForPrintr.__printrDb &&
      cachedAt > 0 &&
      now - cachedAt < NEON_CACHE_TTL_MS
    ) {
      return globalForPrintr.__printrDb;
    }

    const remote = await loadStateFromNeon();
    if (remote) {
      globalForPrintr.__printrDb = remote;
      globalForPrintr.__printrDbLoadedAt = Date.now();
      return remote;
    }

    // First boot (or empty table): seed Neon from local/initial database
    const seeded = getPrintrDb();
    await saveStateToNeon(seeded);
    globalForPrintr.__printrDb = seeded;
    globalForPrintr.__printrDbLoadedAt = Date.now();
    return seeded;
  }

  return getPrintrDb();
}

/**
 * Saves PrintrDatabase to memory + local disk fallback AND durably upserts 'main' in Neon Postgres.
 * Invalidates the short memory cache TTL on every write.
 */
export async function savePrintrDbAsync(db: PrintrDatabase): Promise<void> {
  globalForPrintr.__printrDb = db;
  globalForPrintr.__printrDbLoadedAt = 0;
  persistDbToDisk(db);

  if (isNeonConfigured()) {
    await saveStateToNeon(db);
  }
}

export function computeImageHash(imageInput: string): string {
  return crypto.createHash('sha256').update(imageInput).digest('hex').slice(0, 16);
}

export function awardPrintrPoints(
  db: PrintrDatabase,
  address: string,
  pointsDelta: number,
  opts?: { launchedDelta?: number; volumeDeltaUsd?: number; stakedDeltaUsd?: number }
): void {
  const existing = db.leaderboard.find((e) => e.address === address);
  if (existing) {
    existing.points += Math.round(pointsDelta);
    existing.tokensLaunched += opts?.launchedDelta ?? 0;
    existing.volumeTradedUsd = Number(
      (existing.volumeTradedUsd + (opts?.volumeDeltaUsd ?? 0)).toFixed(2)
    );
    existing.stakedValueUsd = Number(
      (existing.stakedValueUsd + (opts?.stakedDeltaUsd ?? 0)).toFixed(2)
    );
  } else {
    db.leaderboard.push({
      rank: db.leaderboard.length + 1,
      address,
      handle: `${address.slice(0, 4)}...${address.slice(-4)}`,
      points: Math.round(pointsDelta),
      tokensLaunched: opts?.launchedDelta ?? 0,
      volumeTradedUsd: Number((opts?.volumeDeltaUsd ?? 0).toFixed(2)),
      stakedValueUsd: Number((opts?.stakedDeltaUsd ?? 0).toFixed(2)),
      multiplierLabel: opts?.launchedDelta ? '10x Launch Bonus' : '2x Trading Boost',
    });
  }

  db.leaderboard.sort((a, b) => b.points - a.points);
  db.leaderboard.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });
}

export function syncAntiVampLock(
  db: PrintrDatabase,
  token: PrintrTokenRecord,
  imageHash?: string
): void {
  const now = Date.now();
  // Prune expired locks
  db.antiVampLocks = db.antiVampLocks.filter((l) => l.expiresAt > now);

  if (token.volume24hUsd >= ANTI_VAMP_VOLUME_THRESHOLD_USD) {
    const expiresAt = now + ANTI_VAMP_LOCK_DURATION_MS;
    token.antiVampActive = true;
    token.antiVampExpiresAt = expiresAt;

    const existing = db.antiVampLocks.find(
      (l) => l.protectedMint === token.mint
    );
    if (existing) {
      existing.volume24hUsd = token.volume24hUsd;
      existing.expiresAt = expiresAt;
    } else {
      db.antiVampLocks.push({
        symbol: token.symbol.toUpperCase(),
        imageHash,
        protectedMint: token.mint,
        protectedName: token.name,
        volume24hUsd: token.volume24hUsd,
        activatedAt: now,
        expiresAt,
      });
    }
  }
}

export function checkAntiVampLock(
  symbol?: string,
  imageHash?: string,
  dbOverride?: PrintrDatabase
): { locked: boolean; lock?: AntiVampLock } {
  const db = dbOverride ?? getPrintrDb();
  const now = Date.now();
  const cleanSymbol = symbol?.trim().replace(/^\$/, '').toUpperCase();

  const match = db.antiVampLocks.find((lock) => {
    if (lock.expiresAt <= now) return false;
    if (cleanSymbol && lock.symbol.toUpperCase() === cleanSymbol) return true;
    if (imageHash && lock.imageHash && lock.imageHash === imageHash) return true;
    return false;
  });

  if (match) {
    return { locked: true, lock: match };
  }
  return { locked: false };
}

export async function checkAntiVampLockAsync(
  symbol?: string,
  imageHash?: string
): Promise<{ locked: boolean; lock?: AntiVampLock }> {
  const db = await getPrintrDbAsync();
  return checkAntiVampLock(symbol, imageHash, db);
}

export interface RegisterNewPoolInput {
  mint: string;
  poolAddress: string;
  configAddress: string;
  network: SolanaNetwork;
  name: string;
  symbol: string;
  description: string;
  image: string;
  metadataUri: string;
  socials?: TokenSocials;
  creator: string;
  profileId: LaunchProfileId;
  feeSink: FeeSinkModel;
  quoteAsset: QuoteAssetSymbol;
  totalSupply: number;
  supplyOnCurvePct: number;
  startingMcUsd: number;
  graduationMcUsd: number;
  customCurveFeeBps: number;
  customPostGradFeeBps: number;
  antiSniperEnabled: boolean;
  antiSniperStartBps?: number;
  antiSniperDurationSec?: number;
  migrationQuoteThreshold?: number;
  initialQuoteReserve?: number;
  solPriceUsd?: number;
  txSignature?: string;
}

function applyNewPoolToDb(
  db: PrintrDatabase,
  input: RegisterNewPoolInput
): PrintrTokenRecord {
  const now = Date.now();
  const solUsd = input.solPriceUsd && input.solPriceUsd > 1 ? input.solPriceUsd : 165;

  const startingMcUsd = Math.max(100, input.startingMcUsd);
  const totalSupply = Math.max(1_000_000, input.totalSupply || 1_000_000_000);
  const priceUsd = startingMcUsd / totalSupply;
  const priceQuote =
    input.quoteAsset === 'USDC' ? priceUsd : priceUsd / solUsd;

  const quoteReserve = Math.max(0, input.initialQuoteReserve ?? 0);
  const migrationQuoteThreshold =
    input.migrationQuoteThreshold && input.migrationQuoteThreshold > 0
      ? input.migrationQuoteThreshold
      : input.quoteAsset === 'USDC'
        ? input.graduationMcUsd * 0.35
        : (input.graduationMcUsd * 0.35) / solUsd;

  const curveProgressPct =
    migrationQuoteThreshold > 0
      ? Math.min(100, Number(((quoteReserve / migrationQuoteThreshold) * 100).toFixed(2)))
      : 0;

  const record: PrintrTokenRecord = {
    mint: input.mint,
    poolAddress: input.poolAddress,
    configAddress: input.configAddress,
    network: input.network,
    name: input.name.trim().slice(0, 32),
    symbol: input.symbol.trim().replace(/^\$/, '').toUpperCase().slice(0, 10),
    description: input.description.trim().slice(0, 255),
    image: input.image,
    metadataUri: input.metadataUri,
    socials: input.socials,
    creator: input.creator,
    createdAt: now,
    profileId: input.profileId,
    feeSink: input.feeSink,
    quoteAsset: input.quoteAsset,
    totalSupply,
    supplyOnCurvePct: input.supplyOnCurvePct,
    startingMcUsd,
    graduationMcUsd: input.graduationMcUsd,
    fees: {
      platformCurveBps: PLATFORM_CURVE_FEE_BPS,
      meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
      customCurveBps: input.customCurveFeeBps,
      platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
      meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
      customPostGradBps: input.customPostGradFeeBps,
      antiSniperEnabled: input.antiSniperEnabled,
      antiSniperStartBps: input.antiSniperStartBps ?? 5000,
      antiSniperDurationSec: input.antiSniperDurationSec ?? 120,
    },
    priceUsd,
    priceQuote,
    marketCapUsd: startingMcUsd,
    volume24hUsd:
      quoteReserve > 0
        ? Number((quoteReserve * (input.quoteAsset === 'USDC' ? 1 : solUsd)).toFixed(2))
        : 0,
    txns24h: quoteReserve > 0 ? 1 : 0,
    holdersCount: 1,
    change24hPct: 0,
    quoteReserve,
    migrationQuoteThreshold,
    curveProgressPct,
    isMigrated: false,
    unclaimedCreatorFeeQuote: 0,
    totalFeesGeneratedQuote: 0,
    stakedSupplyPct: 0,
    totalBurnedTokens: 0,
    antiVampActive: false,
    isDemo: false,
    isOnChain: true,
    txSignature: input.txSignature,
  };

  // Upsert by mint
  const idx = db.tokens.findIndex((t) => t.mint === record.mint);
  if (idx >= 0) {
    db.tokens[idx] = record;
  } else {
    db.tokens.unshift(record);
  }

  // Award 500 $PRINT points for launching a real Meteora DBC token
  awardPrintrPoints(db, input.creator, 500, { launchedDelta: 1 });

  return record;
}

export function registerNewPool(input: RegisterNewPoolInput): PrintrTokenRecord {
  const db = getPrintrDb();
  const record = applyNewPoolToDb(db, input);
  savePrintrDb(db);
  return record;
}

export async function registerNewPoolAsync(
  input: RegisterNewPoolInput
): Promise<PrintrTokenRecord> {
  const db = await getPrintrDbAsync();
  const record = applyNewPoolToDb(db, input);
  await savePrintrDbAsync(db);
  return record;
}

export function generateOhlcvForToken(
  token: PrintrTokenRecord,
  trades: TokenTradeRecord[],
  bars = 48
): OhlcvCandle[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const stepSec = 900; // 15m candles
  const candles: OhlcvCandle[] = [];

  // Deterministic pseudo-random walk anchored to startingMcUsd -> current priceUsd
  let seed = 0;
  for (let i = 0; i < token.mint.length; i++) {
    seed = (seed * 31 + token.mint.charCodeAt(i)) % 100_000;
  }
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const startPrice = Math.max(
    token.priceUsd * 0.25,
    token.startingMcUsd / Math.max(1, token.totalSupply)
  );
  const endPrice = Math.max(1e-12, token.priceUsd);
  let prevClose = startPrice;

  for (let i = 0; i < bars; i++) {
    const t = nowSec - (bars - 1 - i) * stepSec;
    const progress = i / (bars - 1);
    const targetPrice = startPrice * Math.pow(endPrice / startPrice, progress);
    const volatility = 0.045;
    const jitter = (nextRand() - 0.48) * volatility;

    const open = prevClose;
    const close =
      i === bars - 1
        ? endPrice
        : Math.max(1e-12, targetPrice * (1 + jitter));
    const wickUp = Math.max(open, close) * (1 + nextRand() * 0.025);
    const wickDown = Math.min(open, close) * (1 - nextRand() * 0.025);
    const baseVol = Math.max(120, (token.volume24hUsd / bars) * (0.4 + nextRand() * 1.3));

    candles.push({
      time: t,
      open,
      high: wickUp,
      low: wickDown,
      close,
      volume: Number(baseVol.toFixed(2)),
    });
    prevClose = close;
  }

  // Blend in most recent real/simulated trade volume onto the latest candle
  if (trades.length > 0 && candles.length > 0) {
    const latest = candles[candles.length - 1];
    latest.close = token.priceUsd;
    latest.high = Math.max(latest.high, token.priceUsd);
    latest.low = Math.min(latest.low, token.priceUsd);
    latest.volume = Number((latest.volume + (trades[0]?.usdValue ?? 0)).toFixed(2));
  }

  return candles;
}

export function getLockMultiplier(lockDays: StakingLockDays): number {
  const tier = POB_LOCK_TIERS.find((t) => t.days === lockDays);
  return tier ? tier.multiplier : 1.0;
}
