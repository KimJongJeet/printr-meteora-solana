export type SolanaNetwork = 'devnet' | 'mainnet-beta';

export type LaunchProfileId = 'memecoin' | 'growth' | 'bluechip' | 'custom';

export type FeeSinkModel =
  | 'stake_pool'
  | 'dev'
  | 'buyback'
  | 'liquidity_pool'
  | 'none';

export type QuoteAssetSymbol = 'SOL' | 'USDC';

export type StakingLockDays = 7 | 14 | 30 | 60 | 90 | 180;

export interface LaunchProfilePreset {
  id: LaunchProfileId;
  name: string;
  tagline: string;
  startingMcUsd: number;
  graduationMcUsd: number;
  devnetStartingMcSol: number;
  devnetGraduationMcSol: number;
  defaultSupply: number;
  supplyOnCurvePct: number; // e.g., 80 => 20% reserved for DAMM v2 migration LP
  defaultCurveCustomFeeBps: number;
  defaultPostGradCustomFeeBps: number;
  bestFor: string;
}

export interface TokenSocials {
  website?: string;
  twitter?: string;
  telegram?: string;
  github?: string;
}

export interface FeeBreakdownConfig {
  platformCurveBps: number;      // 40 (0.40%)
  meteoraDynamicCurveBps: number;// up to 40 (0.40%)
  customCurveBps: number;        // 0..120 (0%..1.20%)
  platformPostGradBps: number;   // 25 (0.25%)
  meteoraDynamicPostGradBps: number; // up to 40 (0.40%)
  customPostGradBps: number;     // 0..135 (0%..1.35%)
  antiSniperEnabled: boolean;
  antiSniperStartBps: number;    // e.g. 5000 (50%)
  antiSniperDurationSec: number; // e.g. 120s
}

export interface PrintrTokenRecord {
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
  createdAt: number; // unix ms
  profileId: LaunchProfileId;
  feeSink: FeeSinkModel;
  quoteAsset: QuoteAssetSymbol;
  totalSupply: number;
  supplyOnCurvePct: number;
  startingMcUsd: number;
  graduationMcUsd: number;
  fees: FeeBreakdownConfig;
  // Live/hydrated metrics
  priceUsd: number;
  priceQuote: number;
  marketCapUsd: number;
  volume24hUsd: number;
  txns24h: number;
  holdersCount: number;
  change24hPct: number;
  quoteReserve: number;           // in quote token units (SOL/USDC)
  migrationQuoteThreshold: number;// in quote token units
  curveProgressPct: number;       // 0..100
  isMigrated: boolean;
  dammV2PoolAddress?: string;
  // Fee & PoB telemetry
  unclaimedCreatorFeeQuote: number;
  totalFeesGeneratedQuote: number;
  stakedSupplyPct: number;
  totalBurnedTokens: number;
  antiVampActive: boolean;
  antiVampExpiresAt?: number;
  isDemo?: boolean; // true for seeded showcase tokens, false for real on-chain DBC pools
  isOnChain?: boolean;
  txSignature?: string;
}

export interface TokenTradeRecord {
  id: string;
  mint: string;
  side: 'buy' | 'sell';
  amountQuote: number;
  amountToken: number;
  priceUsd: number;
  usdValue: number;
  trader: string;
  timestamp: number;
  signature: string;
  feeQuote: number;
}

export interface BuybackBurnRecord {
  id: string;
  mint: string;
  quoteSpent: number;
  tokensBurned: number;
  usdValue: number;
  timestamp: number;
  signature: string;
  executor: string;
}

export interface StakingPositionRecord {
  id: string;
  mint: string;
  symbol: string;
  owner: string;
  amount: number;
  lockDays: StakingLockDays;
  multiplier: number;
  weightedStake: number;
  createdAt: number;
  unlocksAt: number;
  claimableQuote: number;
  claimedQuote: number;
  closed: boolean;
}

export interface TokenCommentRecord {
  id: string;
  mint: string;
  author: string;
  text: string;
  timestamp: number;
}

export interface AntiVampLock {
  symbol: string;
  imageHash?: string;
  protectedMint: string;
  protectedName: string;
  volume24hUsd: number;
  activatedAt: number;
  expiresAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  address: string;
  handle: string;
  points: number;
  tokensLaunched: number;
  volumeTradedUsd: number;
  stakedValueUsd: number;
  multiplierLabel: string;
}

export const POB_LOCK_TIERS: { days: StakingLockDays; multiplier: number; label: string }[] = [
  { days: 7, multiplier: 1.0, label: '7 Days' },
  { days: 14, multiplier: 1.15, label: '14 Days' },
  { days: 30, multiplier: 1.3, label: '30 Days' },
  { days: 60, multiplier: 1.5, label: '60 Days' },
  { days: 90, multiplier: 1.75, label: '90 Days' },
  { days: 180, multiplier: 2.5, label: '180 Days' },
];
