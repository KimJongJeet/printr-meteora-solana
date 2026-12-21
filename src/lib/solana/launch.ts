import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
} from '@solana/web3.js';
import BN from 'bn.js';
import {
  convertToLamports,
  deriveDbcPoolAddress,
  SwapMode,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import type {
  FeeSinkModel,
  LaunchProfileId,
  QuoteAssetSymbol,
  SolanaNetwork,
} from '@/types/printr';
import {
  getQuoteDecimals,
  getQuoteMint,
  LAUNCH_PROFILES,
  PRINTR_FEE_CLAIMER,
} from './constants';
import { createDbcClient } from './dbc-client';
import { buildPrintrCurveConfig } from './curve-presets';

export interface PrintrLaunchParams {
  name: string;
  symbol: string;
  description?: string;
  profileId: LaunchProfileId;
  feeSink: FeeSinkModel;
  quoteAsset: QuoteAssetSymbol;
  totalSupply: number;
  supplyOnCurvePct: number;
  startingMcUsd: number;
  graduationMcUsd: number;
  devnetFastTest?: boolean;
  devnetStartingMcSol?: number;
  devnetGraduationMcSol?: number;
  customCurveFeeBps: number;
  customPostGradFeeBps: number;
  antiSniperEnabled: boolean;
  antiSniperStartBps?: number;
  antiSniperDurationSec?: number;
  firstBuySol?: number; // Quote amount in SOL (or USDC if quoteAsset === 'USDC')
}

export interface LaunchPrintrTokenInput {
  connection: Connection;
  walletPublicKey: PublicKey;
  signAllTransactions?: <T extends Transaction>(txs: T[]) => Promise<T[]>;
  signTransaction?: <T extends Transaction>(tx: T) => Promise<T>;
  params: PrintrLaunchParams;
  metadataUri: string;
  network: SolanaNetwork;
  solPriceUsd: number;
  feeClaimer?: PublicKey;
  onStep?: (step: 'building' | 'signing' | 'confirming_config' | 'confirming_pool' | 'done') => void;
}

export interface LaunchPrintrTokenResult {
  mint: string;
  poolAddress: string;
  configAddress: string;
  configSig: string;
  poolSig: string;
  initialMarketCapQuote: number;
  migrationMarketCapQuote: number;
}

export interface LaunchCostEstimate {
  configRentSol: number;
  poolAndMintRentSol: number;
  txFeesSol: number;
  firstBuySol: number;
  totalSol: number;
  quoteAsset: QuoteAssetSymbol;
}

export function estimateLaunchCosts(opts: {
  firstBuySol?: number;
  quoteAsset?: QuoteAssetSymbol;
}): LaunchCostEstimate {
  const quoteAsset = opts.quoteAsset ?? 'SOL';
  const configRentSol = 0.0042;
  const poolAndMintRentSol = 0.0175;
  const txFeesSol = 0.0005;
  const firstBuySol =
    quoteAsset === 'SOL' ? Math.max(0, opts.firstBuySol ?? 0) : 0;
  const totalSol = Number(
    (configRentSol + poolAndMintRentSol + txFeesSol + firstBuySol).toFixed(6)
  );

  return {
    configRentSol,
    poolAndMintRentSol,
    txFeesSol,
    firstBuySol,
    totalSol,
    quoteAsset,
  };
}

/**
 * Executes a real Meteora Dynamic Bonding Curve launch on Solana (Devnet or Mainnet-Beta)
 * using `client.partner.createConfigAndPoolWithFirstBuy`.
 */
export async function launchPrintrToken(
  input: LaunchPrintrTokenInput
): Promise<LaunchPrintrTokenResult> {
  const {
    connection,
    walletPublicKey,
    signAllTransactions,
    signTransaction,
    params,
    metadataUri,
    network,
    solPriceUsd,
    feeClaimer = PRINTR_FEE_CLAIMER,
    onStep,
  } = input;

  if (!signAllTransactions && !signTransaction) {
    throw new Error('Connected wallet does not support transaction signing.');
  }

  if (new TextEncoder().encode(metadataUri).length > 200) {
    throw new Error('Metadata URI exceeds Metaplex 200-byte limit.');
  }

  onStep?.('building');

  const client = createDbcClient(connection);
  const quoteMint = getQuoteMint(params.quoteAsset, network);
  const quoteDecimals = getQuoteDecimals(params.quoteAsset);

  // Convert USD market caps into quote-token units (or Devnet Fast-Test SOL equivalents)
  const profilePreset = LAUNCH_PROFILES[params.profileId] ?? LAUNCH_PROFILES.memecoin;
  const safeSolPrice = solPriceUsd > 1 ? solPriceUsd : 60;

  let initialMarketCapQuote: number;
  let migrationMarketCapQuote: number;

  if (network === 'devnet' && params.devnetFastTest && params.quoteAsset === 'SOL') {
    initialMarketCapQuote =
      params.devnetStartingMcSol ?? profilePreset.devnetStartingMcSol;
    migrationMarketCapQuote =
      params.devnetGraduationMcSol ?? profilePreset.devnetGraduationMcSol;
  } else if (params.quoteAsset === 'USDC') {
    initialMarketCapQuote = params.startingMcUsd;
    migrationMarketCapQuote = params.graduationMcUsd;
  } else {
    initialMarketCapQuote = Number((params.startingMcUsd / safeSolPrice).toFixed(4));
    migrationMarketCapQuote = Number((params.graduationMcUsd / safeSolPrice).toFixed(4));
  }

  const curveConfig = buildPrintrCurveConfig({
    profileId: params.profileId,
    feeSink: params.feeSink,
    quoteAsset: params.quoteAsset,
    initialMarketCapQuote,
    migrationMarketCapQuote,
    totalSupply: params.totalSupply,
    supplyOnCurvePct: params.supplyOnCurvePct,
    customCurveFeeBps: params.customCurveFeeBps,
    customPostGradFeeBps: params.customPostGradFeeBps,
    antiSniperEnabled: params.antiSniperEnabled,
    antiSniperStartBps: params.antiSniperStartBps,
    antiSniperDurationSec: params.antiSniperDurationSec,
  });

  const configKeypair = Keypair.generate();
  const baseMintKeypair = Keypair.generate();

  // Optional atomic creator first buy
  let firstBuyParam:
    | {
        buyer: PublicKey;
        buyAmount: BN;
        minimumAmountOut: BN;
        referralTokenAccount: null;
      }
    | undefined;

  const firstBuyAmount = Math.max(0, params.firstBuySol ?? 0);
  if (firstBuyAmount > 0) {
    const buyLamports = convertToLamports(firstBuyAmount, quoteDecimals);
    if (buyLamports.gtn(0)) {
      let minOut = new BN(1);
      try {
        const simQuote = client.pool.getQuoteFromInputAmount({
          config: curveConfig,
          swapBaseForQuote: false,
          amountIn: buyLamports,
          slippageBps: 300, // 3% launch slippage buffer
          swapMode: SwapMode.ExactIn,
          eligibleForFirstSwapWithMinFee: Boolean(
            curveConfig.enableFirstSwapWithMinFee
          ),
        });
        if (simQuote.minimumAmountOut && simQuote.minimumAmountOut.gtn(0)) {
          minOut = simQuote.minimumAmountOut;
        }
      } catch {
        minOut = new BN(1);
      }

      firstBuyParam = {
        buyer: walletPublicKey,
        buyAmount: buyLamports,
        minimumAmountOut: minOut,
        referralTokenAccount: null,
      };
    }
  }

  const cleanName = params.name.trim().slice(0, 32);
  const cleanSymbol = params.symbol.trim().replace(/^\$/, '').toUpperCase().slice(0, 10);

  const { createConfigTx, createPoolWithFirstBuyTx } =
    await client.partner.createConfigAndPoolWithFirstBuy({
      payer: walletPublicKey,
      config: configKeypair.publicKey,
      feeClaimer,
      leftoverReceiver: feeClaimer,
      quoteMint,
      ...curveConfig,
      preCreatePoolParam: {
        baseMint: baseMintKeypair.publicKey,
        name: cleanName,
        symbol: cleanSymbol,
        uri: metadataUri,
        poolCreator: walletPublicKey,
      },
      firstBuyParam,
    });

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash('confirmed');

  createConfigTx.recentBlockhash = blockhash;
  createConfigTx.feePayer = walletPublicKey;
  createPoolWithFirstBuyTx.recentBlockhash = blockhash;
  createPoolWithFirstBuyTx.feePayer = walletPublicKey;

  // Ephemeral keypairs MUST partialSign before wallet adapter signs
  createConfigTx.partialSign(configKeypair);
  createPoolWithFirstBuyTx.partialSign(baseMintKeypair);

  onStep?.('signing');

  let signedConfigTx: Transaction;
  let signedPoolTx: Transaction;

  if (signAllTransactions) {
    [signedConfigTx, signedPoolTx] = await signAllTransactions([
      createConfigTx,
      createPoolWithFirstBuyTx,
    ]);
  } else if (signTransaction) {
    signedConfigTx = await signTransaction(createConfigTx);
    signedPoolTx = await signTransaction(createPoolWithFirstBuyTx);
  } else {
    throw new Error('No wallet signing method available.');
  }

  onStep?.('confirming_config');
  const configSig = await connection.sendRawTransaction(
    signedConfigTx.serialize(),
    { skipPreflight: false, preflightCommitment: 'confirmed' }
  );
  await connection.confirmTransaction(
    { signature: configSig, blockhash, lastValidBlockHeight },
    'confirmed'
  );

  // Wait briefly for the newly created config account to propagate across RPC nodes
  // before running preflight simulation on createPoolWithFirstBuyTx.
  for (let attempt = 0; attempt < 6; attempt++) {
    const cfgInfo = await connection.getAccountInfo(
      configKeypair.publicKey,
      'confirmed'
    );
    if (cfgInfo) break;
    await new Promise((r) => setTimeout(r, 500));
  }

  onStep?.('confirming_pool');
  const poolSig = await connection.sendRawTransaction(
    signedPoolTx.serialize(),
    { skipPreflight: false, preflightCommitment: 'confirmed' }
  );
  await connection.confirmTransaction(
    { signature: poolSig, blockhash, lastValidBlockHeight },
    'confirmed'
  );

  const poolAddress = deriveDbcPoolAddress(
    quoteMint,
    baseMintKeypair.publicKey,
    configKeypair.publicKey
  );

  onStep?.('done');

  return {
    mint: baseMintKeypair.publicKey.toBase58(),
    poolAddress: poolAddress.toBase58(),
    configAddress: configKeypair.publicKey.toBase58(),
    configSig,
    poolSig,
    initialMarketCapQuote,
    migrationMarketCapQuote,
  };
}
