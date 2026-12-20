import {
  ActivationType,
  BaseFeeMode,
  buildCurveWithMarketCap,
  buildCurveWithTwoSegments,
  CollectFeeMode,
  DammV2DynamicFeeMode,
  MigratedCollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  MIN_FEE_BPS,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
  type BuildCurveBaseParams,
  type ConfigParameters,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import type {
  FeeSinkModel,
  LaunchProfileId,
  QuoteAssetSymbol,
} from '@/types/printr';
import {
  getQuoteDecimals,
  MAX_CUSTOM_CURVE_FEE_BPS,
  MAX_CUSTOM_POST_GRAD_FEE_BPS,
  PLATFORM_CURVE_FEE_BPS,
  PLATFORM_POST_GRAD_FEE_BPS,
} from './constants';

export interface BuildPrintrCurveOptions {
  profileId?: LaunchProfileId;
  feeSink: FeeSinkModel;
  quoteAsset?: QuoteAssetSymbol;
  initialMarketCapQuote: number;
  migrationMarketCapQuote: number;
  totalSupply?: number;
  supplyOnCurvePct?: number; // e.g. 80 -> 20% reserved for DAMM v2 migration
  customCurveFeeBps?: number; // 0..120
  customPostGradFeeBps?: number; // 0..135
  antiSniperEnabled?: boolean;
  antiSniperStartBps?: number; // e.g. 5000 (50%)
  antiSniperDurationSec?: number; // e.g. 120s
  dynamicFeeEnabled?: boolean;
  tokenBaseDecimal?: TokenDecimal;
}

export interface CurvePreviewPoint {
  supplyPct: number;
  priceUsd: number;
  marketCapUsd: number;
  quoteRaisedRatio: number;
}

export interface LaunchValidationInput {
  name: string;
  symbol: string;
  description?: string;
  startingMcUsd: number;
  graduationMcUsd: number;
  totalSupply: number;
  supplyOnCurvePct: number;
  customCurveFeeBps: number;
  customPostGradFeeBps: number;
  firstBuySol?: number;
  devBuySupplyPct?: number;
  devnetFastTest?: boolean;
  devnetStartingMcSol?: number;
  devnetGraduationMcSol?: number;
}

export interface LaunchValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Builds a verified Meteora DBC v2.0.1 ConfigParameters object enforcing all protocol invariants:
 * - TokenType.SPLToken & TokenAuthorityOption.Immutable
 * - MigrationOption.MET_DAMM_V2 & MigrationFeeOption.Customizable
 * - MigratedCollectFeeMode.Compounding when feeSink === 'liquidity_pool'
 * - BaseFeeMode.FeeSchedulerExponential when antiSniperEnabled
 * - MIN_FEE_BPS >= 25, LP sum === 100, Day-1 permanently locked LP >= 10% (100% locked)
 */
export function buildPrintrCurveConfig(
  opts: BuildPrintrCurveOptions
): ConfigParameters {
  const quoteDecimals = getQuoteDecimals(opts.quoteAsset ?? 'SOL');
  const totalSupply = Math.max(1_000_000, Math.floor(opts.totalSupply ?? 1_000_000_000));

  // Enforce Printr V2 fee model rules
  const effectiveCustomCurveBps =
    opts.feeSink === 'none' || opts.feeSink === 'liquidity_pool'
      ? 0
      : Math.max(0, Math.min(MAX_CUSTOM_CURVE_FEE_BPS, Math.round(opts.customCurveFeeBps ?? 40)));

  const effectiveCustomPostGradBps =
    opts.feeSink === 'none'
      ? 0
      : Math.max(
          0,
          Math.min(MAX_CUSTOM_POST_GRAD_FEE_BPS, Math.round(opts.customPostGradFeeBps ?? 20))
        );

  // Pre-graduation base fee (Meteora hard floor: MIN_FEE_BPS = 25)
  const preGradBaseFeeBps = Math.max(
    MIN_FEE_BPS,
    Math.min(9900, PLATFORM_CURVE_FEE_BPS + effectiveCustomCurveBps)
  );

  // Share of non-protocol (80%) fee pool routed to creator/fee-sink (0..100)
  const creatorTradingFeePercentage =
    effectiveCustomCurveBps === 0
      ? 0
      : Math.min(
          100,
          Math.max(1, Math.round((effectiveCustomCurveBps / preGradBaseFeeBps) * 100))
        );

  // Post-graduation DAMM v2 fee (Customizable: 10..1000 bps)
  const postGradPoolFeeBps = Math.min(
    1000,
    Math.max(10, PLATFORM_POST_GRAD_FEE_BPS + effectiveCustomPostGradBps)
  );

  const isCompounding = opts.feeSink === 'liquidity_pool';

  // Anti-Sniper Exponential Fee Decay
  const antiSniperActive = Boolean(opts.antiSniperEnabled);
  const rawStartBps = Math.min(
    9900,
    Math.max(preGradBaseFeeBps, Math.round(opts.antiSniperStartBps ?? 5000))
  );
  const hasFeeDecay = antiSniperActive && rawStartBps > preGradBaseFeeBps;
  const decayDurationSec = Math.max(10, Math.round(opts.antiSniperDurationSec ?? 120));

  const baseParams: BuildCurveBaseParams = {
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: opts.tokenBaseDecimal ?? TokenDecimal.SIX,
      tokenQuoteDecimal: quoteDecimals,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: totalSupply,
      leftover: 0,
    },
    fee: {
      baseFeeParams: hasFeeDecay
        ? {
            baseFeeMode: BaseFeeMode.FeeSchedulerExponential,
            feeSchedulerParam: {
              startingFeeBps: rawStartBps,
              endingFeeBps: preGradBaseFeeBps,
              numberOfPeriod: 20,
              totalDuration: decayDurationSec,
            },
          }
        : {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
              startingFeeBps: preGradBaseFeeBps,
              endingFeeBps: preGradBaseFeeBps,
              numberOfPeriod: 0,
              totalDuration: 0,
            },
          },
      dynamicFeeEnabled: opts.dynamicFeeEnabled ?? true,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: hasFeeDecay,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.Customizable,
      migrationFee: {
        feePercentage: 0,
        creatorFeePercentage: 0,
      },
      migratedPoolFee: {
        collectFeeMode: isCompounding
          ? MigratedCollectFeeMode.Compounding
          : MigratedCollectFeeMode.QuoteToken,
        dynamicFee: DammV2DynamicFeeMode.Enabled,
        poolFeeBps: postGradPoolFeeBps,
        compoundingFeeBps: isCompounding ? 10_000 : 0,
      },
    },
    liquidityDistribution: {
      // Strictly sums to 100 and locks 100% (>= 10% Day-1 invariant) permanently in DAMM v2
      partnerPermanentLockedLiquidityPercentage: 50,
      partnerLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: 50,
      creatorLiquidityPercentage: 0,
    },
    lockedVesting: {
      totalLockedVestingAmount: 0,
      numberOfVestingPeriod: 0,
      cliffUnlockAmount: 0,
      totalVestingDuration: 0,
      cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
  };

  const initialMarketCap = Math.max(0.01, opts.initialMarketCapQuote);
  const migrationMarketCap = Math.max(
    initialMarketCap * 1.5,
    opts.migrationMarketCapQuote
  );

  // Use buildCurveWithTwoSegments when caller explicitly requests a custom supply-on-curve ratio
  if (
    opts.supplyOnCurvePct !== undefined &&
    opts.supplyOnCurvePct >= 50 &&
    opts.supplyOnCurvePct <= 90
  ) {
    const percentageSupplyOnMigration = Math.max(
      10,
      Math.min(50, Math.round(100 - opts.supplyOnCurvePct))
    );
    try {
      // Meteora DBC v2.0.1 two-segment math requires a tiny leftover cushion for base rounding
      const twoSegmentLeftover = Math.max(1000, Math.floor(totalSupply * 0.0001));
      return buildCurveWithTwoSegments({
        ...baseParams,
        token: {
          ...baseParams.token,
          leftover: twoSegmentLeftover,
        },
        initialMarketCap,
        migrationMarketCap,
        percentageSupplyOnMigration,
      });
    } catch {
      // If extreme MC ratio + migration supply % falls outside two-segment geometric bounds,
      // gracefully fall back to single-segment constant product curve with exact MCs.
      return buildCurveWithMarketCap({
        ...baseParams,
        initialMarketCap,
        migrationMarketCap,
      });
    }
  }

  return buildCurveWithMarketCap({
    ...baseParams,
    initialMarketCap,
    migrationMarketCap,
  });
}

/**
 * Generates 25 curve points from 0% supply sold to supplyOnCurvePct% for the interactive
 * SVG bonding curve visualizer in the Launch Studio.
 */
export function generateCurvePreviewPoints(params: {
  initialMcUsd: number;
  graduationMcUsd: number;
  supplyOnCurvePct: number;
  totalSupply: number;
}): CurvePreviewPoint[] {
  const initialMc = Math.max(100, params.initialMcUsd);
  const gradMc = Math.max(initialMc * 1.2, params.graduationMcUsd);
  const supplyOnCurvePct = Math.max(50, Math.min(95, params.supplyOnCurvePct));
  const totalSupply = Math.max(1, params.totalSupply);

  // Constant-product virtual reserve bonding curve:
  // MC(u) = initialMc / (1 - k * u)^2 where u in [0, 1] and (1 - k)^-2 = gradMc / initialMc
  const ratio = gradMc / initialMc;
  const k = 1 - 1 / Math.sqrt(ratio);

  const count = 25;
  const points: CurvePreviewPoint[] = [];

  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const denom = 1 - k * u;
    const marketCapUsd = initialMc / (denom * denom);
    const priceUsd = marketCapUsd / totalSupply;
    const supplyPct = Number((u * supplyOnCurvePct).toFixed(2));
    // Cumulative quote raised ratio along constant-product curve: (1/(1-k*u) - 1) / (1/(1-k) - 1)
    const quoteRaisedRatio =
      k > 0 ? Math.min(1, Math.max(0, (1 / denom - 1) / (1 / (1 - k) - 1))) : u;

    points.push({
      supplyPct,
      priceUsd,
      marketCapUsd,
      quoteRaisedRatio: Number(quoteRaisedRatio.toFixed(4)),
    });
  }

  return points;
}

/**
 * Validates Launch Studio form parameters before building transactions or calling APIs.
 */
export function validateLaunchParams(
  opts: LaunchValidationInput
): LaunchValidationResult {
  const errors: string[] = [];

  const name = opts.name.trim();
  const symbol = opts.symbol.trim().replace(/^\$/, '');

  if (!name) {
    errors.push('Token name is required.');
  } else if (name.length > 31) {
    errors.push('Token name must be 31 characters or fewer (Metaplex limit).');
  }

  if (!symbol) {
    errors.push('Token symbol is required.');
  } else if (symbol.length > 10) {
    errors.push('Token symbol must be 10 characters or fewer.');
  } else if (!/^[A-Za-z0-9_-]+$/.test(symbol)) {
    errors.push('Token symbol may only contain letters, numbers, hyphens, or underscores.');
  }

  if (opts.description && opts.description.length > 255) {
    errors.push('Description must be 255 characters or fewer.');
  }

  if (opts.devnetFastTest) {
    const startSol = opts.devnetStartingMcSol ?? 1;
    const gradSol = opts.devnetGraduationMcSol ?? 5;
    if (startSol <= 0) {
      errors.push('Devnet starting market cap must be greater than 0 SOL.');
    }
    if (gradSol < startSol * 1.5) {
      errors.push('Devnet graduation market cap must be at least 1.5× the starting market cap.');
    }
  } else {
    if (!Number.isFinite(opts.startingMcUsd) || opts.startingMcUsd < 500) {
      errors.push('Starting market cap must be at least $500.');
    }
    if (!Number.isFinite(opts.graduationMcUsd) || opts.graduationMcUsd < 15_000) {
      errors.push('Graduation market cap must be at least $15,000.');
    }
    if (opts.graduationMcUsd > 1_000_000) {
      errors.push('Graduation market cap cannot exceed $1,000,000.');
    }
    if (opts.graduationMcUsd <= opts.startingMcUsd * 1.5) {
      errors.push('Graduation market cap must be at least 1.5× the starting market cap.');
    }
  }

  if (!Number.isFinite(opts.totalSupply) || opts.totalSupply < 1_000_000) {
    errors.push('Total supply must be at least 1,000,000 tokens.');
  }

  if (opts.supplyOnCurvePct < 50 || opts.supplyOnCurvePct > 90) {
    errors.push('Supply on bonding curve must be between 50% and 90%.');
  }

  if (opts.customCurveFeeBps < 0 || opts.customCurveFeeBps > MAX_CUSTOM_CURVE_FEE_BPS) {
    errors.push('Bonding curve custom fee must be between 0% and 1.20%.');
  }

  if (
    opts.customPostGradFeeBps < 0 ||
    opts.customPostGradFeeBps > MAX_CUSTOM_POST_GRAD_FEE_BPS
  ) {
    errors.push('Post-graduation custom fee must be between 0% and 1.35%.');
  }

  if (opts.firstBuySol !== undefined && opts.firstBuySol < 0) {
    errors.push('Initial developer buy cannot be negative.');
  }

  if (opts.devBuySupplyPct !== undefined && (opts.devBuySupplyPct < 0 || opts.devBuySupplyPct > 69)) {
    errors.push('Developer initial buy cannot exceed 69% of supply.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
