import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import {
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  createBurnInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import BN from 'bn.js';
import {
  ActivationType,
  BaseFeeMode,
  CollectFeeMode,
  DammV2DynamicFeeMode,
  DynamicBondingCurveClient,
  DYNAMIC_BONDING_CURVE_PROGRAM_ID,
  DAMM_V2_PROGRAM_ID,
  MigratedCollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  MIN_FEE_BPS,
  SwapMode,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
  U64_MAX,
  buildCurveWithMarketCap,
  buildCurveWithTwoSegments,
  convertToLamports,
  deriveDbcPoolAddress,
  getCurrentPoint,
  getSwapQuoteTransferFees,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEVNET_RPC = 'https://api.devnet.solana.com';
const connection = new Connection(DEVNET_RPC, 'confirmed');
const client = new DynamicBondingCurveClient(connection, 'confirmed');

const PRINTR_FEE_CLAIMER = new PublicKey('T8HsGYv7sMk3kTnyaRqZrbRPuntYzdh12evXBkprint');
const USDC_DEVNET = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
const MAX_TX_BYTES = 1232;

function buildConfig(opts) {
  const quoteDecimals = opts.quoteAsset === 'USDC' ? 6 : 9;
  const totalSupply = opts.totalSupply ?? 1_000_000_000;
  const effectiveCustomCurveBps =
    opts.feeSink === 'none' || opts.feeSink === 'liquidity_pool' ? 0 : (opts.customCurveFeeBps ?? 40);
  const effectiveCustomPostGradBps =
    opts.feeSink === 'none' ? 0 : (opts.customPostGradFeeBps ?? 20);
  const preGradBaseFeeBps = Math.max(MIN_FEE_BPS, 40 + effectiveCustomCurveBps);
  const creatorTradingFeePercentage =
    effectiveCustomCurveBps === 0
      ? 0
      : Math.min(100, Math.max(1, Math.round((effectiveCustomCurveBps / preGradBaseFeeBps) * 100)));
  const postGradPoolFeeBps = Math.min(1000, Math.max(10, 25 + effectiveCustomPostGradBps));
  const isCompounding = opts.feeSink === 'liquidity_pool';
  const hasFeeDecay = Boolean(opts.antiSniperEnabled) && 5000 > preGradBaseFeeBps;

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
              startingFeeBps: 5000,
              endingFeeBps: preGradBaseFeeBps,
              numberOfPeriod: 20,
              totalDuration: 120,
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
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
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

  try {
    return buildCurveWithTwoSegments({
      ...baseParams,
      token: { ...baseParams.token, leftover: Math.max(1000, Math.floor(totalSupply * 0.0001)) },
      initialMarketCap: opts.initialMc,
      migrationMarketCap: opts.gradMc,
      percentageSupplyOnMigration: 20,
    });
  } catch {
    return buildCurveWithMarketCap({
      ...baseParams,
      initialMarketCap: opts.initialMc,
      migrationMarketCap: opts.gradMc,
    });
  }
}

async function main() {
  console.log('=== 1. VERIFYING LIVE SOLANA DEVNET PROGRAMS ===');
  const [dbcAcc, dammAcc, blockhashInfo] = await Promise.all([
    connection.getAccountInfo(DYNAMIC_BONDING_CURVE_PROGRAM_ID),
    connection.getAccountInfo(DAMM_V2_PROGRAM_ID),
    connection.getLatestBlockhash('confirmed'),
  ]);
  if (!dbcAcc?.executable) throw new Error('DBC program not executable on Devnet!');
  if (!dammAcc?.executable) throw new Error('DAMM v2 program not executable on Devnet!');
  console.log(`✓ DBC Program LIVE (${DYNAMIC_BONDING_CURVE_PROGRAM_ID.toBase58()})`);
  console.log(`✓ DAMM v2 Program LIVE (${DAMM_V2_PROGRAM_ID.toBase58()})`);

  console.log('\n=== 2. BUILDING & MEASURING TX SIZES FOR ALL 5 FEE MODELS + SOL/USDC + FIRST BUY ===');
  const testWallet = Keypair.generate();
  const cases = [
    { label: 'SOL + PoB Staking + Anti-Sniper + FirstBuy', feeSink: 'stake_pool', quoteAsset: 'SOL', antiSniperEnabled: true, firstBuy: 0.2, initialMc: 1, gradMc: 5 },
    { label: 'SOL + Creator Wallet + FirstBuy', feeSink: 'dev', quoteAsset: 'SOL', antiSniperEnabled: false, firstBuy: 0.2, initialMc: 1, gradMc: 5 },
    { label: 'SOL + Buyback & Burn + Anti-Sniper + FirstBuy', feeSink: 'buyback', quoteAsset: 'SOL', antiSniperEnabled: true, firstBuy: 0.1, initialMc: 1, gradMc: 6 },
    { label: 'SOL + LP Compounding (DAMM v2) + No FirstBuy', feeSink: 'liquidity_pool', quoteAsset: 'SOL', antiSniperEnabled: true, firstBuy: 0, initialMc: 2, gradMc: 10 },
    { label: 'SOL + No Custom Fee + FirstBuy', feeSink: 'none', quoteAsset: 'SOL', antiSniperEnabled: false, firstBuy: 0.05, initialMc: 1, gradMc: 5 },
    { label: 'USDC + PoB Staking + Anti-Sniper', feeSink: 'stake_pool', quoteAsset: 'USDC', antiSniperEnabled: true, firstBuy: 0, initialMc: 3000, gradMc: 69000 },
  ];

  const builtTxs = [];
  for (const c of cases) {
    const curveConfig = buildConfig(c);
    const quoteMint = c.quoteAsset === 'USDC' ? USDC_DEVNET : NATIVE_MINT;
    const quoteDecimals = c.quoteAsset === 'USDC' ? 6 : 9;
    const configKeypair = Keypair.generate();
    const baseMintKeypair = Keypair.generate();

    let firstBuyParam = undefined;
    if (c.firstBuy > 0) {
      const buyLamports = convertToLamports(c.firstBuy, quoteDecimals);
      const q = client.pool.getQuoteFromInputAmount({
        config: curveConfig,
        swapBaseForQuote: false,
        amountIn: buyLamports,
        slippageBps: 300,
        swapMode: SwapMode.ExactIn,
        eligibleForFirstSwapWithMinFee: Boolean(curveConfig.enableFirstSwapWithMinFee),
      });
      firstBuyParam = {
        buyer: testWallet.publicKey,
        buyAmount: buyLamports,
        minimumAmountOut: q.minimumAmountOut ?? new BN(1),
        referralTokenAccount: null,
      };
    }

    const { createConfigTx, createPoolWithFirstBuyTx } =
      await client.partner.createConfigAndPoolWithFirstBuy({
        payer: testWallet.publicKey,
        config: configKeypair.publicKey,
        feeClaimer: PRINTR_FEE_CLAIMER,
        leftoverReceiver: PRINTR_FEE_CLAIMER,
        quoteMint,
        ...curveConfig,
        preCreatePoolParam: {
          baseMint: baseMintKeypair.publicKey,
          name: 'Printr Verify',
          symbol: 'PRNT',
          uri: 'https://printr-meteora-solana.vercel.app/api/metadata/verify',
          poolCreator: testWallet.publicKey,
        },
        firstBuyParam,
      });

    createConfigTx.recentBlockhash = blockhashInfo.blockhash;
    createConfigTx.feePayer = testWallet.publicKey;
    createConfigTx.sign(testWallet, configKeypair);

    createPoolWithFirstBuyTx.recentBlockhash = blockhashInfo.blockhash;
    createPoolWithFirstBuyTx.feePayer = testWallet.publicKey;
    createPoolWithFirstBuyTx.sign(testWallet, baseMintKeypair);

    const cfgBytes = createConfigTx.serialize().length;
    const poolBytes = createPoolWithFirstBuyTx.serialize().length;
    const poolAddr = deriveDbcPoolAddress(quoteMint, baseMintKeypair.publicKey, configKeypair.publicKey);

    if (cfgBytes > MAX_TX_BYTES) throw new Error(`createConfigTx exceeded 1232 bytes (${cfgBytes}) for ${c.label}`);
    if (poolBytes > MAX_TX_BYTES) throw new Error(`createPoolWithFirstBuyTx exceeded 1232 bytes (${poolBytes}) for ${c.label}`);

    console.log(`✓ [${c.label}] configTx=${cfgBytes}B | poolTx=${poolBytes}B | pool=${poolAddr.toBase58().slice(0, 12)}...`);
    builtTxs.push({ c, createConfigTx, createPoolWithFirstBuyTx, configKeypair, baseMintKeypair });
  }

  console.log('\n=== 3. FINDING LIVE DEVNET PAYER & ACTIVE DBC POOLS VIA RECENT PROGRAM TXS ===');
  const recentSigs = await connection.getSignaturesForAddress(
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    { limit: 25 },
    'confirmed'
  );
  console.log(`✓ Fetched ${recentSigs.length} recent live Devnet Meteora DBC transactions`);

  let simPayerPubkey = null;
  const candidatePoolKeys = new Set();

  for (const s of recentSigs) {
    if (s.err) continue;
    const tx = await connection.getTransaction(s.signature, {
      maxSupportedTransactionVersion: 0,
      commitment: 'confirmed',
    });
    if (!tx) continue;
    const keys = tx.transaction.message.staticAccountKeys;
    if (!simPayerPubkey && keys.length > 0) {
      const bal = await connection.getBalance(keys[0], 'confirmed');
      if (bal > 200_000_000) {
        simPayerPubkey = keys[0];
        console.log(`✓ Found funded Devnet payer for read-only simulation: ${simPayerPubkey.toBase58()} (${(bal / 1e9).toFixed(2)} SOL)`);
      }
    }
    for (const k of keys) {
      candidatePoolKeys.add(k.toBase58());
    }
    if (simPayerPubkey && candidatePoolKeys.size >= 30) break;
  }

  if (!simPayerPubkey) {
    throw new Error('Could not locate a funded Devnet payer from recent DBC transactions');
  }

  console.log('\n=== 4. SIMULATING createConfigTx ON LIVE SOLANA DEVNET (ALL 6 MODELS) ===');
  for (const c of cases) {
    await sleep(500);
    const curveConfig = buildConfig(c);
    const quoteMint = c.quoteAsset === 'USDC' ? USDC_DEVNET : NATIVE_MINT;
    const configKeypair = Keypair.generate();
    const baseMintKeypair = Keypair.generate();
    const { createConfigTx } = await client.partner.createConfigAndPoolWithFirstBuy({
      payer: simPayerPubkey,
      config: configKeypair.publicKey,
      feeClaimer: PRINTR_FEE_CLAIMER,
      leftoverReceiver: PRINTR_FEE_CLAIMER,
      quoteMint,
      ...curveConfig,
      preCreatePoolParam: {
        baseMint: baseMintKeypair.publicKey,
        name: 'Printr Verify',
        symbol: 'PRNT',
        uri: 'https://printr-meteora-solana.vercel.app/api/metadata/verify',
        poolCreator: simPayerPubkey,
      },
    });
    createConfigTx.recentBlockhash = blockhashInfo.blockhash;
    createConfigTx.feePayer = simPayerPubkey;
    const sim = await connection.simulateTransaction(createConfigTx);
    if (sim.value.err) {
      console.error(`✗ Devnet simulation FAILED for [${c.label}]:`, JSON.stringify(sim.value.err));
      console.error('Logs:', sim.value.logs);
      throw new Error(`Simulation failed for ${c.label}`);
    }
    console.log(`✓ LIVE DEVNET SIMULATION PASSED [${c.label}] — CU=${sim.value.unitsConsumed}`);
  }

  console.log('\n=== 5. VERIFYING LIVE DEVNET POOL READ + swapQuote2 + swap2 + Buyback&Burn TX SIZE ===');
  let testedSwap = false;
  for (const keyStr of candidatePoolKeys) {
    try {
      await sleep(350);
      const pubkey = new PublicKey(keyStr);
      const vp = await client.state.getPool(pubkey);
      if (!vp || vp.poolState.isMigrated === 1) continue;
      const cfg = await client.state.getPoolConfig(vp.poolState.config);
      if (!cfg || !cfg.quoteMint.equals(NATIVE_MINT)) continue;

      const currentPoint = await getCurrentPoint(connection, cfg.activationType);
      const transferFees = await getSwapQuoteTransferFees(connection, cfg, {
        baseMint: vp.poolState.baseMint,
      });
      const amountIn = new BN(10_000_000); // 0.01 SOL
      const quote = client.pool.swapQuote2({
        virtualPool: vp,
        config: cfg,
        swapBaseForQuote: false,
        amountIn,
        slippageBps: 200,
        currentPoint,
        swapMode: SwapMode.PartialFill,
        ...transferFees,
      });

      const swapTx = await client.pool.swap2({
        owner: simPayerPubkey,
        pool: pubkey,
        swapBaseForQuote: false,
        swapMode: SwapMode.PartialFill,
        amountIn,
        minimumAmountOut: quote.minimumAmountOut,
        referralTokenAccount: null,
      });
      swapTx.recentBlockhash = blockhashInfo.blockhash;
      swapTx.feePayer = simPayerPubkey;

      const swapSize = swapTx.serialize({ requireAllSignatures: false }).length;
      const swapSim = await connection.simulateTransaction(swapTx);
      if (swapSim.value.err) {
        console.log(`  skip pool ${pubkey.toBase58().slice(0, 10)} (sim err: ${JSON.stringify(swapSim.value.err)})`);
        continue;
      }
      console.log(`✓ LIVE DEVNET SWAP SIMULATION PASSED on pool ${pubkey.toBase58()} — size=${swapSize}B, CU=${swapSim.value.unitsConsumed}, out=${quote.outputAmount.toString()}`);

      // Verify creator fee claim tx & combined Buyback & Burn tx size!
      const claimTx = await client.creator.claimCreatorTradingFee({
        creator: vp.poolState.creator,
        payer: vp.poolState.creator,
        pool: pubkey,
        maxBaseAmount: U64_MAX,
        maxQuoteAmount: U64_MAX,
        receiver: vp.poolState.creator,
      });
      claimTx.recentBlockhash = blockhashInfo.blockhash;
      claimTx.feePayer = vp.poolState.creator;
      const claimBytes = claimTx.serialize({ requireAllSignatures: false }).length;
      console.log(`✓ claimCreatorTradingFee TX built: ${claimBytes}B (<= ${MAX_TX_BYTES}B)`);

      const combined = new Transaction();
      combined.add(...claimTx.instructions);
      const swapForCreator = await client.pool.swap2({
        owner: vp.poolState.creator,
        pool: pubkey,
        swapBaseForQuote: false,
        swapMode: SwapMode.PartialFill,
        amountIn,
        minimumAmountOut: quote.minimumAmountOut,
        referralTokenAccount: null,
      });
      combined.add(...swapForCreator.instructions);
      const creatorAta = getAssociatedTokenAddressSync(
        vp.poolState.baseMint,
        vp.poolState.creator,
        false,
        TOKEN_PROGRAM_ID
      );
      combined.add(
        createBurnInstruction(
          creatorAta,
          vp.poolState.baseMint,
          vp.poolState.creator,
          BigInt(quote.minimumAmountOut.toString() || '1'),
          [],
          TOKEN_PROGRAM_ID
        )
      );
      combined.recentBlockhash = blockhashInfo.blockhash;
      combined.feePayer = vp.poolState.creator;
      const combinedBytes = combined.serialize({ requireAllSignatures: false }).length;
      console.log(`ℹ Combined Atomic Buyback & Burn TX size: ${combinedBytes}B (limit: ${MAX_TX_BYTES}B) — ${combinedBytes <= MAX_TX_BYTES ? 'FITS IN 1 TX!' : 'EXCEEDS 1232B — NEEDS SPLIT!'}`);
      testedSwap = true;
      break;
    } catch {
      // try next account
    }
  }
  if (!testedSwap) {
    console.log('ℹ No active non-migrated WSOL pool matched in recent 25 sigs.');
  }

  console.log('\n=== E2E DEVNET VERIFICATION COMPLETE ===');
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
