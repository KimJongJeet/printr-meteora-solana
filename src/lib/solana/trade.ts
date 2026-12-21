import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  Transaction,
} from '@solana/web3.js';
import {
  createBurnInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import BN from 'bn.js';
import {
  convertToLamports,
  getCurrentPoint,
  getPriceFromSqrtPrice,
  getSwapQuoteTransferFees,
  SwapMode,
  U64_MAX,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import { createDbcClient } from './dbc-client';

function toPublicKey(key: PublicKey | string): PublicKey {
  return typeof key === 'string' ? new PublicKey(key) : key;
}

function toBN(val: BN | string | number, decimals: number): BN {
  if (BN.isBN(val)) return val;
  if (typeof val === 'string') return new BN(val);
  return convertToLamports(val, decimals);
}

export interface QuoteDbcSwapInput {
  connection: Connection;
  poolAddress: PublicKey | string;
  amountIn: number | BN; // UI number (e.g. 0.5 SOL) or raw lamports BN
  swapBaseForQuote: boolean; // false = BUY base with quote; true = SELL base for quote
  slippageBps?: number; // default 100 (1%)
  quoteDecimals?: number; // default 9 (WSOL)
  baseDecimals?: number; // default 6
}

export interface DbcSwapQuoteSummary {
  swapBaseForQuote: boolean;
  swapMode: SwapMode.ExactIn | SwapMode.PartialFill;
  amountInRaw: BN;
  outputAmountRaw: BN;
  minimumAmountOutRaw: BN;
  tradingFeeRaw: BN;
  protocolFeeRaw: BN;
  amountInUi: number;
  amountOutUi: number;
  minimumAmountOutUi: number;
  totalFeeUi: number;
  spotPriceBeforeQuote: number;
  spotPriceAfterQuote: number;
  priceImpactPct: number;
}

/**
 * Quotes a live Meteora DBC swap using `client.pool.swapQuote2` + `getCurrentPoint` +
 * `getSwapQuoteTransferFees`.
 */
export async function quoteDbcSwap(
  input: QuoteDbcSwapInput
): Promise<DbcSwapQuoteSummary> {
  const {
    connection,
    swapBaseForQuote,
    slippageBps = 100,
    quoteDecimals = 9,
    baseDecimals = 6,
  } = input;

  const poolPubkey = toPublicKey(input.poolAddress);
  const client = createDbcClient(connection);

  const virtualPool = await client.state.getPool(poolPubkey);
  if (!virtualPool) {
    throw new Error('Meteora DBC pool not found on-chain.');
  }

  const config = await client.state.getPoolConfig(virtualPool.poolState.config);
  if (!config) {
    throw new Error('Meteora DBC pool config not found on-chain.');
  }

  const effectiveBaseDecimals = config.tokenDecimal || baseDecimals;
  const inputDecimals = swapBaseForQuote ? effectiveBaseDecimals : quoteDecimals;
  const outputDecimals = swapBaseForQuote ? quoteDecimals : effectiveBaseDecimals;

  const amountInRaw = toBN(input.amountIn, inputDecimals);
  if (amountInRaw.lten(0)) {
    throw new Error('Swap input amount must be greater than 0.');
  }

  const currentPoint = await getCurrentPoint(connection, config.activationType);
  const transferFees = await getSwapQuoteTransferFees(connection, config, {
    baseMint: virtualPool.poolState.baseMint,
  });

  // Use PartialFill for buys so swaps near graduation fill cleanly instead of reverting
  const swapMode = swapBaseForQuote ? SwapMode.ExactIn : SwapMode.PartialFill;

  const quote = client.pool.swapQuote2({
    virtualPool,
    config,
    swapBaseForQuote,
    amountIn: amountInRaw,
    slippageBps,
    currentPoint,
    swapMode,
    ...transferFees,
  });

  const amountInUi = Number(amountInRaw.toString()) / 10 ** inputDecimals;
  const amountOutUi = Number(quote.outputAmount.toString()) / 10 ** outputDecimals;
  const minimumAmountOutUi =
    Number(quote.minimumAmountOut.toString()) / 10 ** outputDecimals;
  const feeDecimals = config.collectFeeMode === 0 ? quoteDecimals : outputDecimals;
  const totalFeeRaw = quote.tradingFee.add(quote.protocolFee);
  const totalFeeUi = Number(totalFeeRaw.toString()) / 10 ** feeDecimals;

  const spotPriceBeforeQuote = getPriceFromSqrtPrice(
    virtualPool.poolState.sqrtPrice,
    effectiveBaseDecimals,
    quoteDecimals
  ).toNumber();

  const spotPriceAfterQuote = getPriceFromSqrtPrice(
    quote.nextSqrtPrice,
    effectiveBaseDecimals,
    quoteDecimals
  ).toNumber();

  const priceImpactPct =
    spotPriceBeforeQuote > 0
      ? Math.abs(
          ((spotPriceAfterQuote - spotPriceBeforeQuote) / spotPriceBeforeQuote) *
            100
        )
      : 0;

  return {
    swapBaseForQuote,
    swapMode,
    amountInRaw,
    outputAmountRaw: quote.outputAmount,
    minimumAmountOutRaw: quote.minimumAmountOut,
    tradingFeeRaw: quote.tradingFee,
    protocolFeeRaw: quote.protocolFee,
    amountInUi,
    amountOutUi,
    minimumAmountOutUi,
    totalFeeUi,
    spotPriceBeforeQuote,
    spotPriceAfterQuote,
    priceImpactPct: Number(priceImpactPct.toFixed(3)),
  };
}

export interface BuildDbcSwapTxInput {
  connection: Connection;
  poolAddress: PublicKey | string;
  owner: PublicKey | string;
  amountIn: BN | string;
  minimumAmountOut: BN | string;
  swapBaseForQuote: boolean;
  swapMode?: SwapMode.ExactIn | SwapMode.PartialFill;
}

/**
 * Builds an unsigned Meteora DBC `swap2` transaction ready for wallet signing.
 */
export async function buildDbcSwapTx(
  input: BuildDbcSwapTxInput
): Promise<Transaction> {
  const client = createDbcClient(input.connection);
  const pool = toPublicKey(input.poolAddress);
  const owner = toPublicKey(input.owner);
  const amountIn = BN.isBN(input.amountIn)
    ? input.amountIn
    : new BN(input.amountIn);
  const minimumAmountOut = BN.isBN(input.minimumAmountOut)
    ? input.minimumAmountOut
    : new BN(input.minimumAmountOut);

  const swapMode =
    input.swapMode ??
    (input.swapBaseForQuote ? SwapMode.ExactIn : SwapMode.PartialFill);

  const tx = await client.pool.swap2({
    owner,
    pool,
    swapBaseForQuote: input.swapBaseForQuote,
    swapMode,
    amountIn,
    minimumAmountOut,
    referralTokenAccount: null,
  });

  const { blockhash } = await input.connection.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.feePayer = owner;
  return tx;
}

export interface BuildBuybackAndBurnInput {
  connection: Connection;
  poolAddress: PublicKey | string;
  creator: PublicKey | string;
  baseMint: PublicKey | string;
  slippageBps?: number;
  quoteDecimals?: number;
  baseDecimals?: number;
  /** Optional explicit lamports override if creator wants to top-up or buyback directly */
  overrideQuoteLamports?: BN;
}

export interface BuybackAndBurnTxResult {
  transaction: Transaction;
  quoteSpentLamports: BN;
  quoteSpentUi: number;
  estimatedTokensBurnedRaw: BN;
  estimatedTokensBurnedUi: number;
  includedFeeClaim: boolean;
}

/**
 * Builds an atomic Solana transaction combining:
 * 1) `claimCreatorTradingFee` (harvesting accrued DBC creator fees to creator wallet)
 * 2) `swap2` (buying base token from the DBC pool using the harvested quote fees)
 * 3) `@solana/spl-token` `createBurnInstruction` (permanently burning the bought-back tokens)
 */
export async function buildBuybackAndBurnTx(
  input: BuildBuybackAndBurnInput
): Promise<BuybackAndBurnTxResult> {
  const {
    connection,
    slippageBps = 200,
    quoteDecimals = 9,
    baseDecimals = 6,
    overrideQuoteLamports,
  } = input;

  const poolPubkey = toPublicKey(input.poolAddress);
  const creatorPubkey = toPublicKey(input.creator);
  const baseMintPubkey = toPublicKey(input.baseMint);
  const client = createDbcClient(connection);

  const feeMetrics = await client.state.getPoolFeeMetrics(poolPubkey);
  const unclaimedCreatorQuote = feeMetrics.current.creatorQuoteFee;
  const includedFeeClaim = unclaimedCreatorQuote.gtn(0);

  const buyQuoteLamports =
    overrideQuoteLamports && overrideQuoteLamports.gtn(0)
      ? overrideQuoteLamports
      : unclaimedCreatorQuote;

  if (buyQuoteLamports.lten(0)) {
    throw new Error(
      'No unclaimed creator fees available to execute Buyback & Burn.'
    );
  }

  const combinedTx = new Transaction();
  // Reserve 350k CU so claim + swap2 + SPL burn never hits Solana's 200k default CU cap
  combinedTx.add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 })
  );

  // Step 1: Claim accrued creator trading fees from DBC pool
  if (includedFeeClaim) {
    const claimTx = await client.creator.claimCreatorTradingFee({
      creator: creatorPubkey,
      payer: creatorPubkey,
      pool: poolPubkey,
      maxBaseAmount: U64_MAX,
      maxQuoteAmount: U64_MAX,
      receiver: creatorPubkey,
    });
    combinedTx.add(...claimTx.instructions);
  }

  // Step 2: Quote & append swap2 (Quote -> Base token)
  const swapQuote = await quoteDbcSwap({
    connection,
    poolAddress: poolPubkey,
    amountIn: buyQuoteLamports,
    swapBaseForQuote: false,
    slippageBps,
    quoteDecimals,
    baseDecimals,
  });

  const swapTx = await client.pool.swap2({
    owner: creatorPubkey,
    pool: poolPubkey,
    swapBaseForQuote: false,
    swapMode: SwapMode.PartialFill,
    amountIn: buyQuoteLamports,
    minimumAmountOut: swapQuote.minimumAmountOutRaw,
    referralTokenAccount: null,
  });
  combinedTx.add(...swapTx.instructions);

  // Step 3: Permanently burn guaranteed output tokens via SPL Token Burn instruction
  const burnAmountRaw = swapQuote.minimumAmountOutRaw;
  if (burnAmountRaw.gtn(0)) {
    const creatorBaseAta = getAssociatedTokenAddressSync(
      baseMintPubkey,
      creatorPubkey,
      false,
      TOKEN_PROGRAM_ID
    );
    const burnIx = createBurnInstruction(
      creatorBaseAta,
      baseMintPubkey,
      creatorPubkey,
      BigInt(burnAmountRaw.toString()),
      [],
      TOKEN_PROGRAM_ID
    );
    combinedTx.add(burnIx);
  }

  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  combinedTx.recentBlockhash = blockhash;
  combinedTx.feePayer = creatorPubkey;

  const quoteSpentUi = Number(buyQuoteLamports.toString()) / 10 ** quoteDecimals;
  const estimatedTokensBurnedUi =
    Number(burnAmountRaw.toString()) / 10 ** baseDecimals;

  return {
    transaction: combinedTx,
    quoteSpentLamports: buyQuoteLamports,
    quoteSpentUi,
    estimatedTokensBurnedRaw: burnAmountRaw,
    estimatedTokensBurnedUi,
    includedFeeClaim,
  };
}
