import { PublicKey } from '@solana/web3.js';
import type {
  FeeSinkModel,
  LaunchProfileId,
  LaunchProfilePreset,
  QuoteAssetSymbol,
  SolanaNetwork,
} from '@/types/printr';

// Core Meteora Program IDs (Identical on Mainnet-Beta & Devnet)
export const DBC_PROGRAM_ID = new PublicKey(
  'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN'
);
export const DAMM_V2_PROGRAM_ID = new PublicKey(
  'cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG'
);
export const LOCKER_PROGRAM_ID = new PublicKey(
  'LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn'
);
export const METAPLEX_PROGRAM_ID = new PublicKey(
  'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'
);

// Supported Quote Mints
export const WSOL_MINT = new PublicKey(
  'So11111111111111111111111111111111111111112'
);
export const USDC_MINT_MAINNET = new PublicKey(
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
);
export const USDC_MINT_DEVNET = new PublicKey(
  '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
);

export const USDC_MINTS: Record<SolanaNetwork, PublicKey> = {
  devnet: USDC_MINT_DEVNET,
  'mainnet-beta': USDC_MINT_MAINNET,
};

// Printr Partner Treasury / Fee Claimer (valid 32-byte Solana PublicKey fallback)
const FALLBACK_FEE_CLAIMER = 'T8HsGYv7sMk3kTnyaRqZrbRPuntYzdh12evXBkprint';

function resolveFeeClaimer(): PublicKey {
  const configured = process.env.NEXT_PUBLIC_PRINTR_FEE_CLAIMER;
  if (configured) {
    try {
      return new PublicKey(configured);
    } catch {
      // Fall through to canonical Printr fallback
    }
  }
  return new PublicKey(FALLBACK_FEE_CLAIMER);
}

export const PRINTR_FEE_CLAIMER = resolveFeeClaimer();

// Printr V2 Canonical 3-Layer Fee Schedule Constants (in basis points)
export const PLATFORM_CURVE_FEE_BPS = 40; // 0.40%
export const METEORA_DYNAMIC_CURVE_FEE_BPS = 40; // up to 0.40%
export const MAX_CUSTOM_CURVE_FEE_BPS = 120; // up to 1.20%
export const MAX_TOTAL_CURVE_FEE_BPS = 200; // 2.00%

export const PLATFORM_POST_GRAD_FEE_BPS = 25; // 0.25%
export const METEORA_DYNAMIC_POST_GRAD_FEE_BPS = 40; // up to 0.40%
export const MAX_CUSTOM_POST_GRAD_FEE_BPS = 135; // up to 1.35%
export const MAX_TOTAL_POST_GRAD_FEE_BPS = 200; // 2.00%

// Anti-Vamp Constants
export const ANTI_VAMP_VOLUME_THRESHOLD_USD = 100_000;
export const ANTI_VAMP_LOCK_DURATION_MS = 48 * 60 * 60 * 1000; // 48 hours

export function getQuoteMint(
  asset: QuoteAssetSymbol,
  network: SolanaNetwork
): PublicKey {
  if (asset === 'USDC') {
    return USDC_MINTS[network];
  }
  return WSOL_MINT;
}

export function getQuoteDecimals(asset: QuoteAssetSymbol): number {
  return asset === 'USDC' ? 6 : 9;
}

export function getServerRpcEndpoint(network: SolanaNetwork): string {
  if (network === 'mainnet-beta') {
    return (
      process.env.SOLANA_MAINNET_RPC_URL?.trim() ||
      process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC?.trim() ||
      'https://api.mainnet-beta.solana.com'
    );
  }
  return (
    process.env.SOLANA_DEVNET_RPC_URL?.trim() ||
    process.env.NEXT_PUBLIC_SOLANA_DEVNET_RPC?.trim() ||
    'https://api.devnet.solana.com'
  );
}

export function getRpcEndpoint(network: SolanaNetwork): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/api/rpc?network=${network}`;
  }
  return getServerRpcEndpoint(network);
}

export function getExplorerUrl(
  type: 'tx' | 'address' | 'token',
  id: string,
  network: SolanaNetwork
): string {
  const path = type === 'tx' ? 'tx' : 'address';
  const cluster = network === 'devnet' ? '?cluster=devnet' : '';
  return `https://explorer.solana.com/${path}/${id}${cluster}`;
}

// Printr V2 Official Launch Profile Presets (with Devnet Fast-Test SOL equivalents)
export const LAUNCH_PROFILES: Record<LaunchProfileId, LaunchProfilePreset> = {
  memecoin: {
    id: 'memecoin',
    name: 'Memecoin',
    tagline: 'Fast viral bonding curve with low entry valuation',
    startingMcUsd: 3_000,
    graduationMcUsd: 69_000,
    devnetStartingMcSol: 1,
    devnetGraduationMcSol: 5,
    defaultSupply: 1_000_000_000,
    supplyOnCurvePct: 80,
    defaultCurveCustomFeeBps: 40,
    defaultPostGradCustomFeeBps: 20,
    bestFor: 'Quick launches, viral plays, low-entry community memes',
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    tagline: 'Balanced valuation ramp for sustainable community momentum',
    startingMcUsd: 5_000,
    graduationMcUsd: 100_000,
    devnetStartingMcSol: 1,
    devnetGraduationMcSol: 6,
    defaultSupply: 1_000_000_000,
    supplyOnCurvePct: 80,
    defaultCurveCustomFeeBps: 60,
    defaultPostGradCustomFeeBps: 40,
    bestFor: 'Steady growth, PoB staking communities, creator flywheels',
  },
  bluechip: {
    id: 'bluechip',
    name: 'Bluechip',
    tagline: 'Deeper DAMM v2 graduation liquidity & stronger price floor',
    startingMcUsd: 20_000,
    graduationMcUsd: 200_000,
    devnetStartingMcSol: 2,
    devnetGraduationMcSol: 10,
    defaultSupply: 1_000_000_000,
    supplyOnCurvePct: 75,
    defaultCurveCustomFeeBps: 80,
    defaultPostGradCustomFeeBps: 50,
    bestFor: 'Serious projects, stronger price floors, deeper DEX pools',
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    tagline: 'Full control over starting MC, graduation cap, supply & LP ratio',
    startingMcUsd: 5_000,
    graduationMcUsd: 69_000,
    devnetStartingMcSol: 1,
    devnetGraduationMcSol: 5,
    defaultSupply: 1_000_000_000,
    supplyOnCurvePct: 80,
    defaultCurveCustomFeeBps: 40,
    defaultPostGradCustomFeeBps: 20,
    bestFor: 'Sophisticated tokenomics & custom liquidity-to-MC targets',
  },
};

export const LAUNCH_PROFILE_LIST: LaunchProfilePreset[] = [
  LAUNCH_PROFILES.memecoin,
  LAUNCH_PROFILES.growth,
  LAUNCH_PROFILES.bluechip,
  LAUNCH_PROFILES.custom,
];

export interface FeeModelInfo {
  id: FeeSinkModel;
  name: string;
  shortName: string;
  badgeLabel: string;
  tagline: string;
  description: string;
  executionLayer: string;
  accentHex: string;
  supportsPreGradCustomFee: boolean;
  supportsPostGradCustomFee: boolean;
  defaultCurveCustomFeeBps: number;
  defaultPostGradCustomFeeBps: number;
}

export const FEE_MODEL_INFO: Record<FeeSinkModel, FeeModelInfo> = {
  stake_pool: {
    id: 'stake_pool',
    name: 'Proof of Belief Staking',
    shortName: 'PoB Staking',
    badgeLabel: 'PoB Staking',
    tagline: 'Fees go to believers who lock tokens (1.0x–2.5x). Creators must stake too.',
    description:
      '100% of custom trading fees flow into the token’s Proof of Belief reward budget and distribute proportionally to weighted stakers (7–180d locks). CTO-ready.',
    executionLayer: 'Companion Vault (App-Layer) + On-Chain DBC Fees',
    accentHex: '#04aef0',
    supportsPreGradCustomFee: true,
    supportsPostGradCustomFee: true,
    defaultCurveCustomFeeBps: 60,
    defaultPostGradCustomFeeBps: 40,
  },
  dev: {
    id: 'dev',
    name: 'Creator Wallet',
    shortName: 'Creator',
    badgeLabel: 'Creator',
    tagline: '100% of custom trading fees accrue directly to the creator’s Solana wallet.',
    description:
      'Traditional creator royalty routing. Claim accrued quote-asset fees (unwrapped SOL or USDC) anytime via Meteora DBC claimCreatorTradingFee.',
    executionLayer: 'Native On-Chain (Meteora DBC Claim)',
    accentHex: '#f8ec1d',
    supportsPreGradCustomFee: true,
    supportsPostGradCustomFee: true,
    defaultCurveCustomFeeBps: 40,
    defaultPostGradCustomFeeBps: 20,
  },
  buyback: {
    id: 'buyback',
    name: 'Buyback & Burn',
    shortName: 'Buyback & Burn',
    badgeLabel: 'Buyback & Burn',
    tagline: 'Custom fees buy back tokens from the pool and permanently burn supply.',
    description:
      'Solana-exclusive deflationary flywheel. Claimed DBC fees execute a 1-click atomic swap + SPL Token burn instruction, permanently shrinking circulating supply.',
    executionLayer: '1-Click Atomic On-Chain (Claim + Swap + SPL Burn)',
    accentHex: '#e84393',
    supportsPreGradCustomFee: true,
    supportsPostGradCustomFee: true,
    defaultCurveCustomFeeBps: 80,
    defaultPostGradCustomFeeBps: 50,
  },
  liquidity_pool: {
    id: 'liquidity_pool',
    name: 'Liquidity Compounding',
    shortName: 'LP Compound',
    badgeLabel: 'LP Compound',
    tagline: 'Post-graduation DAMM v2 fees automatically compound into deeper liquidity.',
    description:
      'Solana-native Meteora DAMM v2 compounding (MigratedCollectFeeMode.Compounding). Zero custom fee on bonding curve; 100% of post-graduation fees deepen the LP forever.',
    executionLayer: 'Native On-Chain (Meteora DAMM v2 Compounding)',
    accentHex: '#00ff94',
    supportsPreGradCustomFee: false,
    supportsPostGradCustomFee: true,
    defaultCurveCustomFeeBps: 0,
    defaultPostGradCustomFeeBps: 75,
  },
  none: {
    id: 'none',
    name: 'No Custom Fee',
    shortName: '0% Fee',
    badgeLabel: '0% Fee',
    tagline: 'Zero creator or custom fee pre- and post-graduation. Pure low-friction trading.',
    description:
      'Custom fee locked at 0% forever. Traders pay only the base platform + Meteora dynamic pool fee for maximum volume velocity.',
    executionLayer: 'Native On-Chain (0% Creator Split)',
    accentHex: '#a6a6a6',
    supportsPreGradCustomFee: false,
    supportsPostGradCustomFee: false,
    defaultCurveCustomFeeBps: 0,
    defaultPostGradCustomFeeBps: 0,
  },
};

export const FEE_MODEL_LIST: FeeModelInfo[] = [
  FEE_MODEL_INFO.stake_pool,
  FEE_MODEL_INFO.buyback,
  FEE_MODEL_INFO.liquidity_pool,
  FEE_MODEL_INFO.dev,
  FEE_MODEL_INFO.none,
];
