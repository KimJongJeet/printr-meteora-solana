import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import type { SolanaNetwork, StakingLockDays } from '@/types/printr';
import { getPrintrProgramId } from './printr-protocol';
import {
  POB_ACCOUNT_SIZES,
  POB_LOCK_TIER_MULTIPLIER_BPS,
  POB_PRECISION,
  POB_REFERENCE_PROGRAM_ID_STR,
  POB_SEEDS,
  PRINTR_POB_STAKING_IDL,
} from './pob-staking-idl';

export { PRINTR_POB_STAKING_IDL, POB_LOCK_TIER_MULTIPLIER_BPS, POB_PRECISION, POB_SEEDS };

/**
 * Deterministic reference Program ID used for PDA previews when
 * `NEXT_PUBLIC_POB_STAKING_PROGRAM_ID` has not yet been deployed/configured.
 */
export const POB_REFERENCE_PROGRAM_ID = new PublicKey(
  POB_REFERENCE_PROGRAM_ID_STR
);

/**
 * Reads and validates `process.env.NEXT_PUBLIC_PRINTR_PROGRAM_ID` first (the
 * unified `printr-protocol` program), falling back to
 * `process.env.NEXT_PUBLIC_POB_STAKING_PROGRAM_ID`.
 * Returns `null` when unset or invalid so the UI falls back cleanly while
 * still exposing deterministic PDA previews.
 */
export function getPobProgramId(network?: SolanaNetwork): PublicKey | null {
  const protocolId = getPrintrProgramId(network);
  if (protocolId) return protocolId;

  const raw = process.env.NEXT_PUBLIC_POB_STAKING_PROGRAM_ID?.trim();
  if (raw) {
    try {
      return new PublicKey(raw);
    } catch {
      // Invalid key
    }
  }
  return null;
}

export function isOnChainPobConfigured(network?: SolanaNetwork): boolean {
  return getPobProgramId(network) !== null;
}

function resolveProgramId(programId?: PublicKey | string | null): PublicKey {
  if (programId) {
    return typeof programId === 'string' ? new PublicKey(programId) : programId;
  }
  return getPobProgramId() ?? POB_REFERENCE_PROGRAM_ID;
}

function toPublicKey(key: PublicKey | string): PublicKey {
  return typeof key === 'string' ? new PublicKey(key) : key;
}

function toBigIntU64(value: number | bigint | string): bigint {
  const n = typeof value === 'bigint' ? value : BigInt(value);
  if (n < 0n || n > 0xffff_ffff_ffff_ffffn) {
    throw new RangeError(`Value ${n.toString()} is out of u64 range.`);
  }
  return n;
}

function encodeU64LE(value: number | bigint | string): Uint8Array {
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer);
  view.setBigUint64(0, toBigIntU64(value), true);
  return buf;
}

function encodeU16LE(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new RangeError(`Value ${value} is out of u16 range.`);
  }
  const buf = new Uint8Array(2);
  const view = new DataView(buf.buffer);
  view.setUint16(0, value, true);
  return buf;
}

function readU128LE(view: DataView, offset: number): bigint {
  const lo = view.getBigUint64(offset, true);
  const hi = view.getBigUint64(offset + 8, true);
  return (hi << 64n) | lo;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const textEncoder = new TextEncoder();

// Minimal pure-TS SHA-256 fallback for insecure HTTP browser contexts where
// `crypto.subtle` is unavailable (works identically to Web Crypto & Node crypto).
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Fallback(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const digest = new Uint8Array(32);
  const out = new DataView(digest.buffer);
  out.setUint32(0, h0, false);
  out.setUint32(4, h1, false);
  out.setUint32(8, h2, false);
  out.setUint32(12, h3, false);
  out.setUint32(16, h4, false);
  out.setUint32(20, h5, false);
  out.setUint32(24, h6, false);
  out.setUint32(28, h7, false);
  return digest;
}

const discriminatorCache = new Map<string, Uint8Array>();

/**
 * Computes the exact Anchor 8-byte SHA-256 discriminator for
 * `global:<instruction_name>`, `account:<AccountName>`, or `event:<EventName>`.
 * Uses Web Crypto (`crypto.subtle`) when available (modern browsers & Node 20+)
 * with a deterministic pure-TS SHA-256 fallback so it never fails in any runtime.
 */
export async function computeAnchorDiscriminator(
  preimage: string
): Promise<Uint8Array> {
  const cached = discriminatorCache.get(preimage);
  if (cached) return new Uint8Array(cached);

  const bytes = textEncoder.encode(preimage);
  let digest: Uint8Array;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const ab = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    digest = new Uint8Array(ab);
  } else {
    digest = sha256Fallback(bytes);
  }

  const disc = digest.slice(0, 8);
  discriminatorCache.set(preimage, disc);
  return new Uint8Array(disc);
}

/**
 * Convenience helper for Anchor instruction discriminators (`global:<ix_name>`).
 */
export async function getInstructionDiscriminator(
  instructionName:
    | 'initialize_stake_pool'
    | 'stake_tokens'
    | 'deposit_rewards'
    | 'claim_rewards'
    | 'unstake_tokens'
): Promise<Uint8Array> {
  return computeAnchorDiscriminator(`global:${instructionName}`);
}

// -----------------------------------------------------------------------------
// Deterministic PDA Derivation Helpers
// -----------------------------------------------------------------------------

export function deriveStakePoolPda(
  mint: PublicKey | string,
  programId?: PublicKey | string | null
): [PublicKey, number] {
  const mintKey = toPublicKey(mint);
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(POB_SEEDS.stakePool), mintKey.toBytes()],
    resolveProgramId(programId)
  );
}

export function deriveStakeVaultPda(
  mint: PublicKey | string,
  programId?: PublicKey | string | null
): [PublicKey, number] {
  const mintKey = toPublicKey(mint);
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(POB_SEEDS.stakeVault), mintKey.toBytes()],
    resolveProgramId(programId)
  );
}

export function deriveRewardVaultPda(
  mint: PublicKey | string,
  programId?: PublicKey | string | null
): [PublicKey, number] {
  const mintKey = toPublicKey(mint);
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(POB_SEEDS.rewardVault), mintKey.toBytes()],
    resolveProgramId(programId)
  );
}

export function derivePositionPda(
  stakePool: PublicKey | string,
  owner: PublicKey | string,
  positionId: number | bigint | string,
  programId?: PublicKey | string | null
): [PublicKey, number] {
  const poolKey = toPublicKey(stakePool);
  const ownerKey = toPublicKey(owner);
  return PublicKey.findProgramAddressSync(
    [
      textEncoder.encode(POB_SEEDS.position),
      poolKey.toBytes(),
      ownerKey.toBytes(),
      encodeU64LE(positionId),
    ],
    resolveProgramId(programId)
  );
}

export interface PobPoolPdaBundle {
  programId: PublicKey;
  stakePool: PublicKey;
  stakePoolBump: number;
  stakeVault: PublicKey;
  stakeVaultBump: number;
  rewardVault: PublicKey;
  rewardVaultBump: number;
}

export function derivePobPoolPdas(
  mint: PublicKey | string,
  programId?: PublicKey | string | null
): PobPoolPdaBundle {
  const resolved = resolveProgramId(programId);
  const [stakePool, stakePoolBump] = deriveStakePoolPda(mint, resolved);
  const [stakeVault, stakeVaultBump] = deriveStakeVaultPda(mint, resolved);
  const [rewardVault, rewardVaultBump] = deriveRewardVaultPda(mint, resolved);
  return {
    programId: resolved,
    stakePool,
    stakePoolBump,
    stakeVault,
    stakeVaultBump,
    rewardVault,
    rewardVaultBump,
  };
}

// -----------------------------------------------------------------------------
// Instruction & Transaction Builders
// -----------------------------------------------------------------------------

async function finalizeTransaction(
  connection: Connection,
  feePayer: PublicKey,
  instructions: TransactionInstruction[]
): Promise<{
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
}> {
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer,
    blockhash,
    lastValidBlockHeight,
  });
  for (const ix of instructions) {
    tx.add(ix);
  }
  return { transaction: tx, blockhash, lastValidBlockHeight };
}

export interface BuildInitializeStakePoolTxInput {
  connection: Connection;
  mint: PublicKey | string;
  payer: PublicKey | string;
  programId?: PublicKey | string | null;
}

export async function buildInitializeStakePoolTx(
  input: BuildInitializeStakePoolTxInput
): Promise<{
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  pdas: PobPoolPdaBundle;
}> {
  const mintKey = toPublicKey(input.mint);
  const payerKey = toPublicKey(input.payer);
  const pdas = derivePobPoolPdas(mintKey, input.programId);
  const disc = await getInstructionDiscriminator('initialize_stake_pool');

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: payerKey, isSigner: true, isWritable: true },
      { pubkey: mintKey, isSigner: false, isWritable: false },
      { pubkey: pdas.stakePool, isSigner: false, isWritable: true },
      { pubkey: pdas.stakeVault, isSigner: false, isWritable: true },
      { pubkey: pdas.rewardVault, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });

  const finalized = await finalizeTransaction(input.connection, payerKey, [ix]);
  return { ...finalized, pdas };
}

export interface BuildStakeTokensTxInput {
  connection: Connection;
  mint: PublicKey | string;
  owner: PublicKey | string;
  amountRaw: number | bigint | string;
  lockDays: StakingLockDays;
  positionId: number | bigint | string;
  programId?: PublicKey | string | null;
}

export async function buildStakeTokensTx(
  input: BuildStakeTokensTxInput
): Promise<{
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  pdas: PobPoolPdaBundle;
  positionPda: PublicKey;
  positionId: bigint;
  ownerTokenAccount: PublicKey;
}> {
  if (!(input.lockDays in POB_LOCK_TIER_MULTIPLIER_BPS)) {
    throw new Error(
      `Invalid PoB lockDays ${input.lockDays}. Allowed tiers: 7, 14, 30, 60, 90, 180.`
    );
  }
  const amountBig = toBigIntU64(input.amountRaw);
  if (amountBig <= 0n) {
    throw new Error('Stake amountRaw must be greater than zero.');
  }

  const mintKey = toPublicKey(input.mint);
  const ownerKey = toPublicKey(input.owner);
  const posIdBig = toBigIntU64(input.positionId);
  const pdas = derivePobPoolPdas(mintKey, input.programId);
  const [positionPda] = derivePositionPda(
    pdas.stakePool,
    ownerKey,
    posIdBig,
    pdas.programId
  );
  const ownerTokenAccount = getAssociatedTokenAddressSync(
    mintKey,
    ownerKey,
    false,
    TOKEN_PROGRAM_ID
  );

  const disc = await getInstructionDiscriminator('stake_tokens');
  const data = concatBytes(
    disc,
    encodeU64LE(posIdBig),
    encodeU64LE(amountBig),
    encodeU16LE(input.lockDays)
  );

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: ownerKey, isSigner: true, isWritable: true },
      { pubkey: mintKey, isSigner: false, isWritable: false },
      { pubkey: pdas.stakePool, isSigner: false, isWritable: true },
      { pubkey: pdas.stakeVault, isSigner: false, isWritable: true },
      { pubkey: ownerTokenAccount, isSigner: false, isWritable: true },
      { pubkey: positionPda, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });

  const finalized = await finalizeTransaction(input.connection, ownerKey, [ix]);
  return {
    ...finalized,
    pdas,
    positionPda,
    positionId: posIdBig,
    ownerTokenAccount,
  };
}

export interface BuildDepositRewardsTxInput {
  connection: Connection;
  mint: PublicKey | string;
  depositor: PublicKey | string;
  lamports: number | bigint | string;
  programId?: PublicKey | string | null;
}

export async function buildDepositRewardsTx(
  input: BuildDepositRewardsTxInput
): Promise<{
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  pdas: PobPoolPdaBundle;
}> {
  const lamportsBig = toBigIntU64(input.lamports);
  if (lamportsBig <= 0n) {
    throw new Error('Reward deposit lamports must be greater than zero.');
  }

  const mintKey = toPublicKey(input.mint);
  const depositorKey = toPublicKey(input.depositor);
  const pdas = derivePobPoolPdas(mintKey, input.programId);
  const disc = await getInstructionDiscriminator('deposit_rewards');
  const data = concatBytes(disc, encodeU64LE(lamportsBig));

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: depositorKey, isSigner: true, isWritable: true },
      { pubkey: mintKey, isSigner: false, isWritable: false },
      { pubkey: pdas.stakePool, isSigner: false, isWritable: true },
      { pubkey: pdas.rewardVault, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });

  const finalized = await finalizeTransaction(input.connection, depositorKey, [
    ix,
  ]);
  return { ...finalized, pdas };
}

export interface BuildClaimPobRewardsTxInput {
  connection: Connection;
  mint: PublicKey | string;
  owner: PublicKey | string;
  positionId: number | bigint | string;
  programId?: PublicKey | string | null;
}

export async function buildClaimPobRewardsTx(
  input: BuildClaimPobRewardsTxInput
): Promise<{
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  pdas: PobPoolPdaBundle;
  positionPda: PublicKey;
}> {
  const mintKey = toPublicKey(input.mint);
  const ownerKey = toPublicKey(input.owner);
  const posIdBig = toBigIntU64(input.positionId);
  const pdas = derivePobPoolPdas(mintKey, input.programId);
  const [positionPda] = derivePositionPda(
    pdas.stakePool,
    ownerKey,
    posIdBig,
    pdas.programId
  );

  const disc = await getInstructionDiscriminator('claim_rewards');

  const ix = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: ownerKey, isSigner: true, isWritable: true },
      { pubkey: mintKey, isSigner: false, isWritable: false },
      { pubkey: pdas.stakePool, isSigner: false, isWritable: true },
      { pubkey: pdas.rewardVault, isSigner: false, isWritable: true },
      { pubkey: positionPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });

  const finalized = await finalizeTransaction(input.connection, ownerKey, [ix]);
  return { ...finalized, pdas, positionPda };
}

export interface BuildUnstakeTokensTxInput {
  connection: Connection;
  mint: PublicKey | string;
  owner: PublicKey | string;
  positionId: number | bigint | string;
  programId?: PublicKey | string | null;
}

export async function buildUnstakeTokensTx(
  input: BuildUnstakeTokensTxInput
): Promise<{
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  pdas: PobPoolPdaBundle;
  positionPda: PublicKey;
  ownerTokenAccount: PublicKey;
}> {
  const mintKey = toPublicKey(input.mint);
  const ownerKey = toPublicKey(input.owner);
  const posIdBig = toBigIntU64(input.positionId);
  const pdas = derivePobPoolPdas(mintKey, input.programId);
  const [positionPda] = derivePositionPda(
    pdas.stakePool,
    ownerKey,
    posIdBig,
    pdas.programId
  );
  const ownerTokenAccount = getAssociatedTokenAddressSync(
    mintKey,
    ownerKey,
    false,
    TOKEN_PROGRAM_ID
  );

  const instructions: TransactionInstruction[] = [];

  // Ensure owner ATA exists even if user closed it during the lock period.
  const ataInfo = await input.connection.getAccountInfo(
    ownerTokenAccount,
    'confirmed'
  );
  if (!ataInfo) {
    instructions.push(
      createAssociatedTokenAccountIdempotentInstruction(
        ownerKey,
        ownerTokenAccount,
        ownerKey,
        mintKey,
        TOKEN_PROGRAM_ID
      )
    );
  }

  const disc = await getInstructionDiscriminator('unstake_tokens');
  instructions.push(
    new TransactionInstruction({
      programId: pdas.programId,
      keys: [
        { pubkey: ownerKey, isSigner: true, isWritable: true },
        { pubkey: mintKey, isSigner: false, isWritable: false },
        { pubkey: pdas.stakePool, isSigner: false, isWritable: true },
        { pubkey: pdas.stakeVault, isSigner: false, isWritable: true },
        { pubkey: pdas.rewardVault, isSigner: false, isWritable: true },
        { pubkey: ownerTokenAccount, isSigner: false, isWritable: true },
        { pubkey: positionPda, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(disc),
    })
  );

  const finalized = await finalizeTransaction(
    input.connection,
    ownerKey,
    instructions
  );
  return { ...finalized, pdas, positionPda, ownerTokenAccount };
}

// -----------------------------------------------------------------------------
// On-Chain Account Decoders & RPC State Readers
// -----------------------------------------------------------------------------

export interface OnChainStakePoolState {
  address: PublicKey;
  programId: PublicKey;
  mint: PublicKey;
  creator: PublicKey;
  stakeVault: PublicKey;
  rewardVault: PublicKey;
  totalStakedRaw: bigint;
  totalWeightedStakeRaw: bigint;
  accRewardPerWeight: bigint;
  totalRewardsDepositedLamports: bigint;
  totalRewardsClaimedLamports: bigint;
  openPositions: bigint;
  bump: number;
  rewardVaultBump: number;
  rewardVaultBalanceLamports: number;
  rewardVaultBalanceSol: number;
  totalRewardsDepositedSol: number;
  totalRewardsClaimedSol: number;
}

export interface OnChainStakePositionState {
  address: PublicKey;
  pool: PublicKey;
  owner: PublicKey;
  positionId: bigint;
  amountRaw: bigint;
  lockDays: number;
  multiplierBps: number;
  weightedStakeRaw: bigint;
  rewardDebt: bigint;
  createdAtSec: number;
  unlocksAtSec: number;
  claimedLamports: bigint;
  closed: boolean;
  bump: number;
}

const BASE58_ALPHABET =
  '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let value = 0n;
  for (const byte of bytes) {
    value = (value << 8n) | BigInt(byte);
  }
  let encoded = '';
  while (value > 0n) {
    const rem = Number(value % 58n);
    value /= 58n;
    encoded = BASE58_ALPHABET[rem] + encoded;
  }
  for (const byte of bytes) {
    if (byte === 0) encoded = '1' + encoded;
    else break;
  }
  return encoded;
}

const STAKE_POOL_DISC = PRINTR_POB_STAKING_IDL.accounts[0].discriminator;
const STAKE_POSITION_DISC = PRINTR_POB_STAKING_IDL.accounts[1].discriminator;

function matchesDiscriminator(
  data: Uint8Array,
  expected: readonly number[]
): boolean {
  if (data.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (data[i] !== expected[i]) return false;
  }
  return true;
}

export function decodeStakePoolAccount(
  address: PublicKey,
  programId: PublicKey,
  raw: Uint8Array | Buffer,
  rewardVaultBalanceLamports = 0
): OnChainStakePoolState {
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (bytes.length < POB_ACCOUNT_SIZES.stakePool) {
    throw new Error(
      `StakePool account too short: got ${bytes.length}, expected >= ${POB_ACCOUNT_SIZES.stakePool}.`
    );
  }
  if (!matchesDiscriminator(bytes, STAKE_POOL_DISC)) {
    throw new Error('Invalid Anchor StakePool account discriminator.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;

  const mint = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;
  const creator = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;
  const stakeVault = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;
  const rewardVault = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;

  const totalStakedRaw = view.getBigUint64(offset, true);
  offset += 8;
  const totalWeightedStakeRaw = readU128LE(view, offset);
  offset += 16;
  const accRewardPerWeight = readU128LE(view, offset);
  offset += 16;
  const totalRewardsDepositedLamports = view.getBigUint64(offset, true);
  offset += 8;
  const totalRewardsClaimedLamports = view.getBigUint64(offset, true);
  offset += 8;
  const openPositions = view.getBigUint64(offset, true);
  offset += 8;
  const bump = view.getUint8(offset);
  offset += 1;
  const rewardVaultBump = view.getUint8(offset);

  return {
    address,
    programId,
    mint,
    creator,
    stakeVault,
    rewardVault,
    totalStakedRaw,
    totalWeightedStakeRaw,
    accRewardPerWeight,
    totalRewardsDepositedLamports,
    totalRewardsClaimedLamports,
    openPositions,
    bump,
    rewardVaultBump,
    rewardVaultBalanceLamports,
    rewardVaultBalanceSol: rewardVaultBalanceLamports / LAMPORTS_PER_SOL,
    totalRewardsDepositedSol:
      Number(totalRewardsDepositedLamports) / LAMPORTS_PER_SOL,
    totalRewardsClaimedSol:
      Number(totalRewardsClaimedLamports) / LAMPORTS_PER_SOL,
  };
}

export function decodeStakePositionAccount(
  address: PublicKey,
  raw: Uint8Array | Buffer
): OnChainStakePositionState {
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (bytes.length < POB_ACCOUNT_SIZES.stakePosition) {
    throw new Error(
      `StakePosition account too short: got ${bytes.length}, expected >= ${POB_ACCOUNT_SIZES.stakePosition}.`
    );
  }
  if (!matchesDiscriminator(bytes, STAKE_POSITION_DISC)) {
    throw new Error('Invalid Anchor StakePosition account discriminator.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;

  const pool = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;
  const owner = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;
  const positionId = view.getBigUint64(offset, true);
  offset += 8;
  const amountRaw = view.getBigUint64(offset, true);
  offset += 8;
  const lockDays = view.getUint16(offset, true);
  offset += 2;
  const multiplierBps = view.getUint16(offset, true);
  offset += 2;
  const weightedStakeRaw = readU128LE(view, offset);
  offset += 16;
  const rewardDebt = readU128LE(view, offset);
  offset += 16;
  const createdAtSec = Number(view.getBigInt64(offset, true));
  offset += 8;
  const unlocksAtSec = Number(view.getBigInt64(offset, true));
  offset += 8;
  const claimedLamports = view.getBigUint64(offset, true);
  offset += 8;
  const closed = view.getUint8(offset) !== 0;
  offset += 1;
  const bump = view.getUint8(offset);

  return {
    address,
    pool,
    owner,
    positionId,
    amountRaw,
    lockDays,
    multiplierBps,
    weightedStakeRaw,
    rewardDebt,
    createdAtSec,
    unlocksAtSec,
    claimedLamports,
    closed,
    bump,
  };
}

/**
 * Mirrors the exact Anchor Rust formula:
 * `pending = (weighted_stake * acc_reward_per_weight / PRECISION) - reward_debt`
 */
export function computePendingRewardsLamports(
  position: Pick<OnChainStakePositionState, 'weightedStakeRaw' | 'rewardDebt' | 'closed'>,
  pool: Pick<OnChainStakePoolState, 'accRewardPerWeight'>
): bigint {
  if (position.closed) return 0n;
  const accumulated =
    (position.weightedStakeRaw * pool.accRewardPerWeight) / POB_PRECISION;
  if (accumulated <= position.rewardDebt) return 0n;
  return accumulated - position.rewardDebt;
}

/**
 * Reads and decodes the on-chain `StakePool` PDA account + `reward_vault` SOL balance.
 * Returns `null` if the pool has not been initialized yet on the target cluster.
 */
export async function fetchOnChainStakePoolState(
  connection: Connection,
  mint: PublicKey | string,
  programId?: PublicKey | string | null
): Promise<OnChainStakePoolState | null> {
  const pdas = derivePobPoolPdas(mint, programId);
  const [poolInfo, rewardVaultBalance] = await Promise.all([
    connection.getAccountInfo(pdas.stakePool, 'confirmed'),
    connection.getBalance(pdas.rewardVault, 'confirmed').catch(() => 0),
  ]);

  if (!poolInfo || !poolInfo.data || poolInfo.data.length < POB_ACCOUNT_SIZES.stakePool) {
    return null;
  }

  return decodeStakePoolAccount(
    pdas.stakePool,
    pdas.programId,
    poolInfo.data,
    rewardVaultBalance
  );
}

/**
 * Fetches all on-chain `StakePosition` accounts belonging to a mint's `StakePool`.
 */
export async function fetchOnChainPositionsForPool(
  connection: Connection,
  mint: PublicKey | string,
  programId?: PublicKey | string | null
): Promise<OnChainStakePositionState[]> {
  const pdas = derivePobPoolPdas(mint, programId);
  const discBase58 = encodeBase58(Uint8Array.from(STAKE_POSITION_DISC));

  const accounts = await connection.getProgramAccounts(pdas.programId, {
    commitment: 'confirmed',
    filters: [
      { memcmp: { offset: 0, bytes: discBase58 } },
      { memcmp: { offset: 8, bytes: pdas.stakePool.toBase58() } },
    ],
  });

  const decoded: OnChainStakePositionState[] = [];
  for (const item of accounts) {
    try {
      decoded.push(decodeStakePositionAccount(item.pubkey, item.account.data));
    } catch {
      // Skip malformed accounts
    }
  }
  return decoded.sort((a, b) => b.createdAtSec - a.createdAtSec);
}

/**
 * Generates a unique numeric `u64` position ID from timestamp + randomness
 * suitable for deterministic `StakePosition` PDA derivation.
 */
export function generateOnChainPositionId(): bigint {
  const ts = BigInt(Date.now());
  const rand = BigInt(Math.floor(Math.random() * 1000));
  return ts * 1000n + rand;
}
