import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import BN from 'bn.js';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
} from '@solana/web3.js';
import {
  ActivationType,
  BaseFeeMode,
  buildCurveWithMarketCap,
  buildCurveWithTwoSegments,
  CollectFeeMode,
  DammV2DynamicFeeMode,
  deriveDbcPoolAddress,
  DynamicBondingCurveClient,
  MigratedCollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

/**
 * Loads a local TypeScript module under `src/lib/solana/` in-memory using the
 * project's installed TypeScript compiler so this verifier executes the REAL
 * exported functions from `printr-protocol.ts` and `printr-protocol-idl.ts`.
 */
const tsModuleCache = new Map();
function loadTsModule(relPath) {
  const absPath = path.resolve(ROOT, relPath);
  if (tsModuleCache.has(absPath)) return tsModuleCache.get(absPath).exports;

  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod = { exports: {} };
  tsModuleCache.set(absPath, mod);

  const localRequire = (specifier) => {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      const candidate = path.resolve(path.dirname(absPath), specifier);
      if (fs.existsSync(`${candidate}.ts`)) {
        return loadTsModule(path.relative(ROOT, `${candidate}.ts`));
      }
      if (fs.existsSync(candidate)) {
        return loadTsModule(path.relative(ROOT, candidate));
      }
    }
    return require(specifier);
  };

  const fn = new vm.Script(
    `(function (exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`,
    { filename: absPath }
  ).runInThisContext();

  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

function sha256Disc(preimage) {
  return Array.from(
    crypto.createHash('sha256').update(preimage).digest().subarray(0, 8)
  );
}

const protocolIdlMod = loadTsModule('src/lib/solana/printr-protocol-idl.ts');
const protocolMod = loadTsModule('src/lib/solana/printr-protocol.ts');

const {
  PRINTR_PROTOCOL_IDL,
  PRINTR_ACCOUNT_SIZES,
  PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR,
} = protocolIdlMod;

const {
  PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID,
  FEE_SINK_TO_U8,
  PROFILE_ID_TO_U8,
  getPrintrProgramId,
  isPrintrProtocolConfigured,
  deriveProtocolConfigPda,
  deriveLaunchRecordPda,
  deriveFeeRouterPda,
  deriveStakePoolPda,
  deriveStakeVaultPda,
  deriveRewardVaultPda,
  derivePositionPda,
  buildRegisterLaunchIx,
  buildInitializeProtocolIx,
  buildUpdateProtocolIx,
  buildRouteFeesToPobIx,
  buildClaimCreatorFeesIx,
  buildReleaseFeesForBuybackIx,
  buildRecordBuybackBurnIx,
  buildMarkGraduatedIx,
  decodeProtocolConfigAccount,
  decodeLaunchRecordAccount,
  computeInstructionDiscriminator,
  computeAccountDiscriminator,
  encodeBase58,
} = protocolMod;

console.log('=== Printr Protocol Anchor 0.31.1 Verification Suite ===\n');

// -----------------------------------------------------------------------------
// 1. Verify 32-byte Base58 Program ID across Rust, Anchor.toml, IDL, and Client
// -----------------------------------------------------------------------------
const pidBytes = PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID.toBytes();
assert.equal(pidBytes.length, 32, 'Program ID must decode to exactly 32 bytes');
assert.equal(
  PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID.toBase58(),
  PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR,
  'Program ID Base58 roundtrip mismatch'
);

const rustSrc = fs.readFileSync(
  path.resolve(ROOT, 'programs/printr-protocol/src/lib.rs'),
  'utf8'
);
const anchorToml = fs.readFileSync(
  path.resolve(ROOT, 'programs/printr-protocol/Anchor.toml'),
  'utf8'
);
const cargoToml = fs.readFileSync(
  path.resolve(ROOT, 'programs/printr-protocol/Cargo.toml'),
  'utf8'
);

assert.ok(
  rustSrc.includes(`declare_id!("${PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR}")`),
  'Rust lib.rs declare_id! must match PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID'
);
assert.ok(
  anchorToml.includes(
    `printr_protocol = "${PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR}"`
  ),
  'Anchor.toml program ID must match PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID'
);
assert.ok(
  cargoToml.includes('anchor-lang = "0.31.1"') &&
    cargoToml.includes('anchor-spl = "0.31.1"') &&
    cargoToml.includes(
      'idl-build = ["anchor-lang/idl-build", "anchor-spl/idl-build"]'
    ),
  'Cargo.toml must pin Anchor 0.31.1 with idl-build feature'
);

console.log(
  `✓ [1/5] Program ID valid 32-byte Base58 across Rust/Anchor/IDL/TS: ${PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID.toBase58()}`
);

// -----------------------------------------------------------------------------
// 2. Verify ALL Anchor 0.31.1 Discriminators (13 ixs, 4 accounts, 13 events)
// -----------------------------------------------------------------------------
assert.equal(PRINTR_PROTOCOL_IDL.instructions.length, 13);
assert.equal(PRINTR_PROTOCOL_IDL.accounts.length, 4);
assert.equal(PRINTR_PROTOCOL_IDL.events.length, 13);

for (const ix of PRINTR_PROTOCOL_IDL.instructions) {
  const expected = sha256Disc(`global:${ix.name}`);
  assert.deepEqual(
    Array.from(ix.discriminator),
    expected,
    `Instruction discriminator mismatch for ${ix.name}`
  );
  const clientDisc = Array.from(await computeInstructionDiscriminator(ix.name));
  assert.deepEqual(
    clientDisc,
    expected,
    `Client computeInstructionDiscriminator mismatch for ${ix.name}`
  );
}

for (const acct of PRINTR_PROTOCOL_IDL.accounts) {
  const expected = sha256Disc(`account:${acct.name}`);
  assert.deepEqual(
    Array.from(acct.discriminator),
    expected,
    `Account discriminator mismatch for ${acct.name}`
  );
  const clientDisc = Array.from(await computeAccountDiscriminator(acct.name));
  assert.deepEqual(
    clientDisc,
    expected,
    `Client computeAccountDiscriminator mismatch for ${acct.name}`
  );
}

for (const ev of PRINTR_PROTOCOL_IDL.events) {
  const expected = sha256Disc(`event:${ev.name}`);
  assert.deepEqual(
    Array.from(ev.discriminator),
    expected,
    `Event discriminator mismatch for ${ev.name}`
  );
}

const launchRecordDiscB58 = encodeBase58(
  await computeAccountDiscriminator('LaunchRecord')
);
assert.ok(launchRecordDiscB58.length >= 10, 'Base58 discriminator encoding invalid');

console.log(
  `✓ [2/5] All 30 Anchor 0.31.1 SHA-256 discriminators verified (13 ixs, 4 accounts, 13 events; LaunchRecord memcmp=${launchRecordDiscB58})`
);

// -----------------------------------------------------------------------------
// 3. Verify All 7 Canonical PDAs & Enum Mappings
// -----------------------------------------------------------------------------
assert.deepEqual(FEE_SINK_TO_U8, {
  stake_pool: 0,
  dev: 1,
  buyback: 2,
  liquidity_pool: 3,
  none: 4,
});
assert.deepEqual(PROFILE_ID_TO_U8, {
  memecoin: 0,
  growth: 1,
  bluechip: 2,
  custom: 3,
});
assert.equal(typeof getPrintrProgramId, 'function');
assert.equal(typeof isPrintrProtocolConfigured, 'function');

const sampleMint = Keypair.generate().publicKey;
const sampleOwner = Keypair.generate().publicKey;
const pid = PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID;

const [protocolConfigPda, configBump] = deriveProtocolConfigPda(pid);
const [launchRecordPda, launchBump] = deriveLaunchRecordPda(sampleMint, pid);
const [feeRouterPda, feeRouterBump] = deriveFeeRouterPda(sampleMint, pid);
const [stakePoolPda, stakePoolBump] = deriveStakePoolPda(sampleMint, pid);
const [stakeVaultPda, stakeVaultBump] = deriveStakeVaultPda(sampleMint, pid);
const [rewardVaultPda, rewardVaultBump] = deriveRewardVaultPda(sampleMint, pid);
const [positionPda, positionBump] = derivePositionPda(
  stakePoolPda,
  sampleOwner,
  42n,
  pid
);

const allPdas = [
  ['protocol_config', protocolConfigPda, configBump],
  ['launch_record', launchRecordPda, launchBump],
  ['fee_router', feeRouterPda, feeRouterBump],
  ['stake_pool', stakePoolPda, stakePoolBump],
  ['stake_vault', stakeVaultPda, stakeVaultBump],
  ['reward_vault', rewardVaultPda, rewardVaultBump],
  ['position', positionPda, positionBump],
];

const uniqueSet = new Set();
for (const [label, pda, bump] of allPdas) {
  assert.equal(PublicKey.isOnCurve(pda.toBytes()), false, `${label} PDA must be off-curve`);
  assert.ok(bump >= 0 && bump <= 255, `${label} bump out of range`);
  uniqueSet.add(pda.toBase58());
}
assert.equal(uniqueSet.size, 7, 'All 7 PDAs must be distinct');

console.log('✓ [3/5] All 7 canonical PDAs verified off-curve & distinct:');
for (const [label, pda, bump] of allPdas) {
  console.log(`        - ${label.padEnd(16)} ${pda.toBase58()} (bump=${bump})`);
}

// -----------------------------------------------------------------------------
// 4. Verify Borsh Roundtrip Encoding & Decoding (ProtocolConfig & LaunchRecord)
// -----------------------------------------------------------------------------
{
  // ProtocolConfig (84 bytes)
  const authority = Keypair.generate().publicKey;
  const treasury = Keypair.generate().publicKey;
  const buf = Buffer.alloc(PRINTR_ACCOUNT_SIZES.protocolConfig);
  let off = 0;
  Buffer.from(sha256Disc('account:ProtocolConfig')).copy(buf, off);
  off += 8;
  Buffer.from(authority.toBytes()).copy(buf, off);
  off += 32;
  Buffer.from(treasury.toBytes()).copy(buf, off);
  off += 32;
  buf.writeUInt16LE(1500, off);
  off += 2;
  buf.writeBigUInt64LE(1234n, off);
  off += 8;
  buf.writeUInt8(1, off); // paused = true
  off += 1;
  buf.writeUInt8(configBump, off);
  off += 1;
  assert.equal(off, 84, 'ProtocolConfig serialized length must be 84 bytes');

  const decoded = decodeProtocolConfigAccount(protocolConfigPda, buf);
  assert.equal(decoded.address, protocolConfigPda.toBase58());
  assert.equal(decoded.authority, authority.toBase58());
  assert.equal(decoded.treasury, treasury.toBase58());
  assert.equal(decoded.protocolFeeBps, 1500);
  assert.equal(decoded.totalLaunches, 1234);
  assert.equal(decoded.paused, true);
  assert.equal(decoded.bump, configBump);
}

{
  // LaunchRecord (261 bytes) — test both pre-graduation and post-graduation
  const dbcPool = Keypair.generate().publicKey;
  const dbcConfig = Keypair.generate().publicKey;
  const quoteMint = new PublicKey('So11111111111111111111111111111111111111112');
  const creator = Keypair.generate().publicKey;
  const dexPool = Keypair.generate().publicKey;
  const createdAtSec = 1766278000n;

  for (const graduated of [false, true]) {
    const buf = Buffer.alloc(PRINTR_ACCOUNT_SIZES.launchRecord);
    let off = 0;
    Buffer.from(sha256Disc('account:LaunchRecord')).copy(buf, off);
    off += 8;
    Buffer.from(sampleMint.toBytes()).copy(buf, off);
    off += 32;
    Buffer.from(dbcPool.toBytes()).copy(buf, off);
    off += 32;
    Buffer.from(dbcConfig.toBytes()).copy(buf, off);
    off += 32;
    Buffer.from(quoteMint.toBytes()).copy(buf, off);
    off += 32;
    Buffer.from(creator.toBytes()).copy(buf, off);
    off += 32;
    Buffer.from(feeRouterPda.toBytes()).copy(buf, off);
    off += 32;
    Buffer.from((graduated ? dexPool : PublicKey.default).toBytes()).copy(
      buf,
      off
    );
    off += 32;
    buf.writeUInt8(FEE_SINK_TO_U8.stake_pool, off);
    off += 1;
    buf.writeUInt8(PROFILE_ID_TO_U8.bluechip, off);
    off += 1;
    buf.writeBigInt64LE(createdAtSec, off);
    off += 8;
    buf.writeUInt8(graduated ? 1 : 0, off);
    off += 1;
    buf.writeBigUInt64LE(9_500_000_000n, off);
    off += 8;
    buf.writeBigUInt64LE(42_000_000_000n, off);
    off += 8;
    buf.writeUInt8(launchBump, off);
    off += 1;
    buf.writeUInt8(feeRouterBump, off);
    off += 1;
    assert.equal(off, 261, 'LaunchRecord serialized length must be 261 bytes');

    const decoded = decodeLaunchRecordAccount(launchRecordPda, buf);
    assert.equal(decoded.address, launchRecordPda.toBase58());
    assert.equal(decoded.baseMint, sampleMint.toBase58());
    assert.equal(decoded.dbcPool, dbcPool.toBase58());
    assert.equal(decoded.dbcConfig, dbcConfig.toBase58());
    assert.equal(decoded.quoteMint, quoteMint.toBase58());
    assert.equal(decoded.creator, creator.toBase58());
    assert.equal(decoded.feeRouter, feeRouterPda.toBase58());
    assert.equal(decoded.feeSink, 'stake_pool');
    assert.equal(decoded.profileId, 'bluechip');
    assert.equal(decoded.createdAt, Number(createdAtSec) * 1000);
    assert.equal(decoded.graduated, graduated);
    assert.equal(decoded.dexPool, graduated ? dexPool.toBase58() : undefined);
    assert.equal(decoded.totalFeesRouted, 9_500_000_000);
    assert.equal(decoded.totalTokensBurned, 42_000_000_000);
  }
}

// Verify instruction builders produce exact Borsh lengths & account counts
{
  const payer = Keypair.generate().publicKey;
  const treasury = Keypair.generate().publicKey;
  const initIx = await buildInitializeProtocolIx({
    authority: payer,
    treasury,
    protocolFeeBps: 1000,
    programId: pid,
  });
  assert.equal(initIx.data.length, 8 + 32 + 2);
  assert.equal(initIx.keys.length, 3);

  const updIx = await buildUpdateProtocolIx({
    authority: payer,
    treasury,
    protocolFeeBps: 500,
    paused: false,
    programId: pid,
  });
  assert.equal(updIx.data.length, 8 + (1 + 32) + (1 + 2) + (1 + 1));
  assert.equal(updIx.keys.length, 2);

  const routeIx = await buildRouteFeesToPobIx({
    mint: sampleMint,
    cranker: payer,
    treasury,
    programId: pid,
  });
  assert.equal(routeIx.data.length, 8);
  assert.equal(routeIx.keys.length, 9);

  const claimIx = await buildClaimCreatorFeesIx({
    mint: sampleMint,
    creator: payer,
    treasury,
    programId: pid,
  });
  assert.equal(claimIx.data.length, 8);
  assert.equal(claimIx.keys.length, 7);

  const releaseIx = await buildReleaseFeesForBuybackIx({
    mint: sampleMint,
    creator: payer,
    treasury,
    programId: pid,
  });
  assert.equal(releaseIx.data.length, 8);
  assert.equal(releaseIx.keys.length, 7);

  const burnIx = await buildRecordBuybackBurnIx({
    mint: sampleMint,
    creator: payer,
    tokensBurnedRaw: 1_000_000_000n,
    programId: pid,
  });
  assert.equal(burnIx.data.length, 8 + 8);
  assert.equal(burnIx.keys.length, 3);

  const gradIx = await buildMarkGraduatedIx({
    signer: payer,
    mint: sampleMint,
    dexPool: Keypair.generate().publicKey,
    programId: pid,
  });
  assert.equal(gradIx.data.length, 8 + 32);
  assert.equal(gradIx.keys.length, 4);
}

console.log(
  '✓ [4/5] Borsh roundtrip decoding (ProtocolConfig=84B, LaunchRecord=261B) & all instruction builders verified'
);

// -----------------------------------------------------------------------------
// 5. Real Meteora DBC `createPoolWithFirstBuyTx` + `buildRegisterLaunchIx` <= 1232B
// -----------------------------------------------------------------------------
const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
const dbcClient = new DynamicBondingCurveClient(connection, 'confirmed');
const quoteMint = new PublicKey('So11111111111111111111111111111111111111112');
const dummyBlockhash = Keypair.generate().publicKey.toBase58();

const curveParamsBase = {
  token: {
    tokenType: TokenType.SPLToken,
    tokenBaseDecimal: TokenDecimal.SIX,
    tokenQuoteDecimal: 9,
    tokenAuthorityOption: TokenAuthorityOption.Immutable,
    totalTokenSupply: 1_000_000_000,
    leftover: 100_000,
  },
  fee: {
    baseFeeParams: {
      baseFeeMode: BaseFeeMode.FeeSchedulerExponential,
      feeSchedulerParam: {
        startingFeeBps: 5000,
        endingFeeBps: 80,
        numberOfPeriod: 20,
        totalDuration: 120,
      },
    },
    dynamicFeeEnabled: true,
    collectFeeMode: CollectFeeMode.QuoteToken,
    creatorTradingFeePercentage: 50,
    poolCreationFee: 0,
    enableFirstSwapWithMinFee: true,
  },
  migration: {
    migrationOption: MigrationOption.MET_DAMM_V2,
    migrationFeeOption: MigrationFeeOption.Customizable,
    migrationFee: {
      feePercentage: 0,
      creatorFeePercentage: 0,
    },
    migratedPoolFee: {
      collectFeeMode: MigratedCollectFeeMode.QuoteToken,
      dynamicFee: DammV2DynamicFeeMode.Enabled,
      poolFeeBps: 45,
      compoundingFeeBps: 0,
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

let curveConfig;
try {
  curveConfig = buildCurveWithTwoSegments({
    ...curveParamsBase,
    initialMarketCap: 18,
    migrationMarketCap: 420,
    percentageSupplyOnMigration: 20,
  });
} catch {
  curveConfig = buildCurveWithMarketCap({
    ...curveParamsBase,
    token: { ...curveParamsBase.token, leftover: 0 },
    initialMarketCap: 18,
    migrationMarketCap: 420,
  });
}

for (const withFirstBuy of [false, true]) {
  const creatorKp = Keypair.generate();
  const configKp = Keypair.generate();
  const baseMintKp = Keypair.generate();
  const [routerPda] = deriveFeeRouterPda(baseMintKp.publicKey, pid);

  const { createPoolWithFirstBuyTx } =
    await dbcClient.partner.createConfigAndPoolWithFirstBuy({
      payer: creatorKp.publicKey,
      config: configKp.publicKey,
      feeClaimer: routerPda,
      leftoverReceiver: routerPda,
      quoteMint,
      ...curveConfig,
      preCreatePoolParam: {
        baseMint: baseMintKp.publicKey,
        name: 'Printr Protocol Test Coin',
        symbol: 'PRNTR',
        uri: 'https://printr.fun/api/metadata/atomic-launch-test-payload-0123456789.json',
        poolCreator: creatorKp.publicKey,
      },
      firstBuyParam: withFirstBuy
        ? {
            buyer: creatorKp.publicKey,
            buyAmount: new BN(50_000_000), // 0.05 SOL
            minimumAmountOut: new BN(1),
            referralTokenAccount: null,
          }
        : undefined,
    });

  const dbcPool = deriveDbcPoolAddress(
    quoteMint,
    baseMintKp.publicKey,
    configKp.publicKey
  );

  // Measure Meteora tx alone before appending register_launch
  createPoolWithFirstBuyTx.recentBlockhash = dummyBlockhash;
  createPoolWithFirstBuyTx.feePayer = creatorKp.publicKey;
  const baseOnlyLen = createPoolWithFirstBuyTx
    .serializeMessage()
    .length + 1 + 2 * 64; // compact-u16 sig count + 2 signatures (creator + baseMint)

  const registerIx = await buildRegisterLaunchIx({
    payer: creatorKp.publicKey,
    baseMint: baseMintKp.publicKey,
    dbcPool,
    dbcConfig: configKp.publicKey,
    quoteMint,
    feeSink: 'stake_pool',
    profileId: 'memecoin',
    programId: pid,
  });

  assert.equal(registerIx.data.length, 106, 'register_launch data must be 106 bytes');
  assert.equal(registerIx.keys.length, 6, 'register_launch must use 6 account keys');
  assert.ok(
    registerIx.keys[5].pubkey.equals(SystemProgram.programId),
    'register_launch key[5] must be SystemProgram'
  );

  createPoolWithFirstBuyTx.add(registerIx);
  createPoolWithFirstBuyTx.recentBlockhash = dummyBlockhash;
  createPoolWithFirstBuyTx.feePayer = creatorKp.publicKey;
  createPoolWithFirstBuyTx.sign(creatorKp, baseMintKp);

  const rawTxBytes = createPoolWithFirstBuyTx.serialize();
  const totalBytes = rawTxBytes.length;
  const deltaBytes = totalBytes - baseOnlyLen;
  const headroom = 1232 - totalBytes;

  console.log(
    `✓ [5/5] Atomic Meteora DBC (${withFirstBuy ? 'WITH first buy' : 'NO first buy  '}) + register_launch: ${totalBytes} / 1232 bytes (DBC=${baseOnlyLen}B, +register_launch=${deltaBytes}B, headroom=${headroom}B)`
  );

  assert.ok(
    totalBytes <= 1232,
    `Atomic launch tx exceeded Solana 1232-byte MTU! Got ${totalBytes} bytes.`
  );
}

console.log('\nALL Printr Protocol checks PASSED (0 errors, atomic tx <= 1232 bytes)!');
