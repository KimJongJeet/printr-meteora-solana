import { PublicKey } from '@solana/web3.js';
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
  validateConfigParameters,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

// 1. Verify Printr Fee Claimer PublicKey fallback
const feeClaimer = new PublicKey('T8HsGYv7sMk3kTnyaRqZrbRPuntYzdh12evXBkprint');
console.log('✓ Valid PRINTR_FEE_CLAIMER:', feeClaimer.toBase58());

const PLATFORM_CURVE_FEE_BPS = 40;
const PLATFORM_POST_GRAD_FEE_BPS = 25;

function buildPrintrCurveConfigVerify(opts) {
  const quoteDecimals = opts.quoteAsset === 'USDC' ? 6 : 9;
  const totalSupply = opts.totalSupply ?? 1_000_000_000;

  const effectiveCustomCurveBps =
    opts.feeSink === 'none' || opts.feeSink === 'liquidity_pool'
      ? 0
      : Math.max(0, Math.min(120, Math.round(opts.customCurveFeeBps ?? 40)));

  const effectiveCustomPostGradBps =
    opts.feeSink === 'none'
      ? 0
      : Math.max(0, Math.min(135, Math.round(opts.customPostGradFeeBps ?? 20)));

  const preGradBaseFeeBps = Math.max(
    MIN_FEE_BPS,
    Math.min(9900, PLATFORM_CURVE_FEE_BPS + effectiveCustomCurveBps)
  );

  const creatorTradingFeePercentage =
    effectiveCustomCurveBps === 0
      ? 0
      : Math.min(
          100,
          Math.max(1, Math.round((effectiveCustomCurveBps / preGradBaseFeeBps) * 100))
        );

  const postGradPoolFeeBps = Math.min(
    1000,
    Math.max(10, PLATFORM_POST_GRAD_FEE_BPS + effectiveCustomPostGradBps)
  );

  const isCompounding = opts.feeSink === 'liquidity_pool';
  const antiSniperActive = Boolean(opts.antiSniperEnabled);
  const rawStartBps = Math.min(
    9900,
    Math.max(preGradBaseFeeBps, Math.round(opts.antiSniperStartBps ?? 5000))
  );
  const hasFeeDecay = antiSniperActive && rawStartBps > preGradBaseFeeBps;

  const baseParams = {
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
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
              totalDuration: opts.antiSniperDurationSec ?? 120,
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
      dynamicFeeEnabled: true,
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

  if (opts.supplyOnCurvePct !== undefined) {
    const percentageSupplyOnMigration = Math.max(
      10,
      Math.min(50, Math.round(100 - opts.supplyOnCurvePct))
    );
    try {
      const twoSegmentLeftover = Math.max(1000, Math.floor(totalSupply * 0.0001));
      return {
        builder: 'twoSegments',
        config: buildCurveWithTwoSegments({
          ...baseParams,
          token: {
            ...baseParams.token,
            leftover: twoSegmentLeftover,
          },
          initialMarketCap: opts.initialMarketCapQuote,
          migrationMarketCap: opts.migrationMarketCapQuote,
          percentageSupplyOnMigration,
        }),
      };
    } catch {
      return {
        builder: 'marketCapFallback',
        config: buildCurveWithMarketCap({
          ...baseParams,
          initialMarketCap: opts.initialMarketCapQuote,
          migrationMarketCap: opts.migrationMarketCapQuote,
        }),
      };
    }
  }

  return {
    builder: 'marketCap',
    config: buildCurveWithMarketCap({
      ...baseParams,
      initialMarketCap: opts.initialMarketCapQuote,
      migrationMarketCap: opts.migrationMarketCapQuote,
    }),
  };
}

const profiles = [
  {
    id: 'memecoin',
    devnet: { initial: 1, migration: 5 },
    mainnet: { initial: 3000 / 165, migration: 69000 / 165 },
    supplyOnCurvePct: 80,
    customCurveFeeBps: 40,
    customPostGradFeeBps: 20,
  },
  {
    id: 'growth',
    devnet: { initial: 1, migration: 6 },
    mainnet: { initial: 5000 / 165, migration: 100000 / 165 },
    supplyOnCurvePct: 80,
    customCurveFeeBps: 60,
    customPostGradFeeBps: 40,
  },
  {
    id: 'bluechip',
    devnet: { initial: 2, migration: 10 },
    mainnet: { initial: 20000 / 165, migration: 200000 / 165 },
    supplyOnCurvePct: 75,
    customCurveFeeBps: 80,
    customPostGradFeeBps: 50,
  },
  {
    id: 'custom',
    devnet: { initial: 1, migration: 8 },
    mainnet: { initial: 10000, migration: 150000, quoteAsset: 'USDC' },
    supplyOnCurvePct: 70,
    customCurveFeeBps: 100,
    customPostGradFeeBps: 90,
  },
];

const feeModels = ['stake_pool', 'dev', 'buyback', 'liquidity_pool', 'none'];

let passed = 0;

for (const profile of profiles) {
  for (const feeSink of feeModels) {
    for (const antiSniperEnabled of [false, true]) {
      for (const mode of ['devnet', 'mainnet']) {
        const mc = profile[mode];
        const quoteAsset = mc.quoteAsset ?? 'SOL';
        const { builder, config } = buildPrintrCurveConfigVerify({
          profileId: profile.id,
          feeSink,
          quoteAsset,
          initialMarketCapQuote: mc.initial,
          migrationMarketCapQuote: mc.migration,
          supplyOnCurvePct: profile.supplyOnCurvePct,
          customCurveFeeBps: profile.customCurveFeeBps,
          customPostGradFeeBps: profile.customPostGradFeeBps,
          antiSniperEnabled,
        });

        validateConfigParameters(
          {
            ...config,
            leftoverReceiver: feeClaimer,
          },
          { feeClaimer }
        );

        // Assert invariants
        if (config.migrationOption !== MigrationOption.MET_DAMM_V2) {
          throw new Error(`Expected MET_DAMM_V2 for ${profile.id}/${feeSink}`);
        }
        if (config.migrationFeeOption !== MigrationFeeOption.Customizable) {
          throw new Error(`Expected Customizable for ${profile.id}/${feeSink}`);
        }
        if (
          feeSink === 'liquidity_pool' &&
          config.migratedPoolFee.collectFeeMode !== MigratedCollectFeeMode.Compounding
        ) {
          throw new Error(`Expected Compounding mode for liquidity_pool`);
        }
        if (
          config.partnerPermanentLockedLiquidityPercentage +
            config.partnerLiquidityPercentage +
            config.creatorPermanentLockedLiquidityPercentage +
            config.creatorLiquidityPercentage !==
          100
        ) {
          throw new Error(`LP percentages do not sum to 100`);
        }

        passed++;
        if (mode === 'devnet' && !antiSniperEnabled) {
          console.log(
            `✓ [${profile.id} | ${feeSink} | ${quoteAsset}] builder=${builder} segments=${config.curve.length} migrationQuoteThreshold=${config.migrationQuoteThreshold.toString()}`
          );
        }
      }
    }
  }
}

console.log(`\nALL ${passed} Meteora DBC v2.0.1 curve & validation matrix checks PASSED!`);
