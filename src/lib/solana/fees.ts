import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import {
  DAMM_V2_MIGRATION_FEE_ADDRESS,
  deriveDammV2PoolAddress,
  getPriceFromSqrtPrice,
  U64_MAX,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import { createDbcClient } from './dbc-client';

function toPublicKey(key: PublicKey | string): PublicKey {
  return typeof key === 'string' ? new PublicKey(key) : key;
}

export interface PoolLiveState {
  poolAddress: string;
  baseMint: string;
  quoteMint: string;
  configAddress: string;
  creator: string;
  tokenDecimal: number;
  quoteDecimals: number;
  quoteReserveRaw: string;
  quoteReserve: number;
  migrationQuoteThresholdRaw: string;
  migrationQuoteThreshold: number;
  curveProgressPct: number;
  isMigrated: boolean;
  spotPriceInQuote: number;
  unclaimedCreatorQuoteFee: number;
  unclaimedPartnerQuoteFee: number;
  totalTradingQuoteFee: number;
  unclaimedCreatorQuoteFeeRaw: string;
  totalTradingQuoteFeeRaw: string;
  dammV2PoolAddress?: string;
}

/**
 * Hydrates live on-chain Meteora DBC state for a pool via Solana RPC.
 */
export async function fetchPoolLiveState(
  connection: Connection,
  poolAddress: PublicKey | string,
  quoteDecimals = 9
): Promise<PoolLiveState | null> {
  const poolPubkey = toPublicKey(poolAddress);
  const client = createDbcClient(connection);

  const [pool, progressRatio, feeMetrics] = await Promise.all([
    client.state.getPool(poolPubkey),
    client.state.getPoolQuoteTokenCurveProgress(poolPubkey).catch(() => 0),
    client.state.getPoolFeeMetrics(poolPubkey).catch(() => null),
  ]);

  if (!pool) return null;

  const config = await client.state.getPoolConfig(pool.poolState.config);
  if (!config) return null;

  const tokenDecimal = config.tokenDecimal || 6;
  const spotPriceInQuote = getPriceFromSqrtPrice(
    pool.poolState.sqrtPrice,
    tokenDecimal,
    quoteDecimals
  ).toNumber();

  const scale = 10 ** quoteDecimals;
  const quoteReserve = Number(pool.poolState.quoteReserve.toString()) / scale;
  const migrationQuoteThreshold =
    Number(config.migrationQuoteThreshold.toString()) / scale;

  const isMigrated = pool.poolState.isMigrated === 1;
  const curveProgressPct = isMigrated
    ? 100
    : Math.min(100, Math.max(0, Number((progressRatio * 100).toFixed(2))));

  const unclaimedCreatorQuoteFeeRaw =
    feeMetrics?.current.creatorQuoteFee.toString() ?? '0';
  const unclaimedPartnerQuoteFeeRaw =
    feeMetrics?.current.partnerQuoteFee.toString() ?? '0';
  const totalTradingQuoteFeeRaw =
    feeMetrics?.total.totalTradingQuoteFee.toString() ?? '0';

  let dammV2PoolAddress: string | undefined;
  if (isMigrated) {
    const dammConfig =
      DAMM_V2_MIGRATION_FEE_ADDRESS[config.migrationFeeOption] ??
      DAMM_V2_MIGRATION_FEE_ADDRESS[6];
    if (dammConfig) {
      dammV2PoolAddress = deriveDammV2PoolAddress(
        dammConfig,
        pool.poolState.baseMint,
        config.quoteMint
      ).toBase58();
    }
  }

  return {
    poolAddress: poolPubkey.toBase58(),
    baseMint: pool.poolState.baseMint.toBase58(),
    quoteMint: config.quoteMint.toBase58(),
    configAddress: pool.poolState.config.toBase58(),
    creator: pool.poolState.creator.toBase58(),
    tokenDecimal,
    quoteDecimals,
    quoteReserveRaw: pool.poolState.quoteReserve.toString(),
    quoteReserve,
    migrationQuoteThresholdRaw: config.migrationQuoteThreshold.toString(),
    migrationQuoteThreshold,
    curveProgressPct,
    isMigrated,
    spotPriceInQuote,
    unclaimedCreatorQuoteFee: Number(unclaimedCreatorQuoteFeeRaw) / scale,
    unclaimedPartnerQuoteFee: Number(unclaimedPartnerQuoteFeeRaw) / scale,
    totalTradingQuoteFee: Number(totalTradingQuoteFeeRaw) / scale,
    unclaimedCreatorQuoteFeeRaw,
    totalTradingQuoteFeeRaw,
    dammV2PoolAddress,
  };
}

export interface BuildClaimCreatorFeeTxInput {
  connection: Connection;
  poolAddress: PublicKey | string;
  creator: PublicKey | string;
  receiver?: PublicKey | string;
}

/**
 * Builds an unsigned Meteora DBC v2.0.1 `claimCreatorTradingFee` transaction.
 * Native SOL is automatically unwrapped to `receiver` by the SDK (no `tempWSolAcc` needed).
 */
export async function buildClaimCreatorFeeTx(
  input: BuildClaimCreatorFeeTxInput
): Promise<Transaction> {
  const client = createDbcClient(input.connection);
  const pool = toPublicKey(input.poolAddress);
  const creator = toPublicKey(input.creator);
  const receiver = input.receiver ? toPublicKey(input.receiver) : creator;

  const tx = await client.creator.claimCreatorTradingFee({
    creator,
    payer: creator,
    pool,
    maxBaseAmount: U64_MAX,
    maxQuoteAmount: U64_MAX,
    receiver,
  });

  const { blockhash } = await input.connection.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.feePayer = creator;
  return tx;
}
