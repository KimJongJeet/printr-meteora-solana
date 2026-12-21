import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import type { FeeSinkModel, LaunchProfileId, SolanaNetwork } from '@/types/printr';
import {
  PRINTR_ACCOUNT_SIZES,
  PRINTR_FEE_SINK_TO_U8,
  PRINTR_LOCK_TIER_MULTIPLIER_BPS,
  PRINTR_PROFILE_ID_TO_U8,
  PRINTR_PROTOCOL_BPS_DENOM,
  PRINTR_PROTOCOL_IDL,
  PRINTR_PROTOCOL_MAX_FEE_BPS,
  PRINTR_PROTOCOL_PRECISION,
  PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR,
  PRINTR_PROTOCOL_SEEDS,
  PRINTR_U8_TO_FEE_SINK,
  PRINTR_U8_TO_PROFILE_ID,
} from './printr-protocol-idl';

export {
  PRINTR_ACCOUNT_SIZES,
  PRINTR_LOCK_TIER_MULTIPLIER_BPS,
  PRINTR_PROTOCOL_BPS_DENOM,
  PRINTR_PROTOCOL_IDL,
  PRINTR_PROTOCOL_MAX_FEE_BPS,
  PRINTR_PROTOCOL_PRECISION,
  PRINTR_PROTOCOL_SEEDS,
};

/**
 * Valid 32-byte Base58 reference Program ID used for deterministic PDA previews
 * before `NEXT_PUBLIC_PRINTR_PROGRAM_ID` is configured in the environment.
 */
export const PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID = new PublicKey(
  PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR
);

/**
 * Canonical mapping from Printr `FeeSinkModel` to on-chain `LaunchRecord.fee_sink` (`u8`).
 */
export const FEE_SINK_TO_U8: Record<FeeSinkModel, number> = {
  ...PRINTR_FEE_SINK_TO_U8,
};

export const U8_TO_FEE_SINK: Record<number, FeeSinkModel> = {
  ...PRINTR_U8_TO_FEE_SINK,
};

/**
 * Canonical mapping from Printr `LaunchProfileId` to on-chain `LaunchRecord.profile_id` (`u8`).
 */
export const PROFILE_ID_TO_U8: Record<LaunchProfileId, number> = {
  ...PRINTR_PROFILE_ID_TO_U8,
};

export const U8_TO_PROFILE_ID: Record<number, LaunchProfileId> = {
  ...PRINTR_U8_TO_PROFILE_ID,
};

/**
 * Resolves the live `printr-protocol` Program ID for a given Solana network.
 * - On `devnet`: uses `NEXT_PUBLIC_PRINTR_DEVNET_PROGRAM_ID`, `NEXT_PUBLIC_PRINTR_PROGRAM_ID`,
 *   or the live deployed Devnet Program ID (`56S93tnBR4NDR4tvwcsqJgvuGqhHyhnezZcjgdZ5NHV9`).
 * - On `mainnet-beta`: uses `NEXT_PUBLIC_PRINTR_MAINNET_PROGRAM_ID` or `NEXT_PUBLIC_PRINTR_PROGRAM_ID`
 *   (returns `null` until deployed on Mainnet so Mainnet launches never revert).
 */
export function getPrintrProgramId(network?: SolanaNetwork): PublicKey | null {
  const candidates: Array<string | undefined> =
    network === 'devnet'
      ? [
          process.env.NEXT_PUBLIC_PRINTR_DEVNET_PROGRAM_ID?.trim(),
          process.env.NEXT_PUBLIC_PRINTR_PROGRAM_ID?.trim(),
          PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR,
        ]
      : network === 'mainnet-beta'
        ? [
            process.env.NEXT_PUBLIC_PRINTR_MAINNET_PROGRAM_ID?.trim(),
            process.env.NEXT_PUBLIC_PRINTR_PROGRAM_ID?.trim(),
          ]
        : [
            process.env.NEXT_PUBLIC_PRINTR_PROGRAM_ID?.trim(),
            process.env.NEXT_PUBLIC_PRINTR_DEVNET_PROGRAM_ID?.trim(),
            PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR,
          ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      return new PublicKey(raw);
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function isPrintrProtocolConfigured(network?: SolanaNetwork): boolean {
  return getPrintrProgramId(network) !== null;
}

function resolveProgramId(programId?: PublicKey): PublicKey {
  if (programId) return programId;
  return getPrintrProgramId() ?? PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID;
}

// -----------------------------------------------------------------------------
// Zero-Shim Binary Encoding & SHA-256 Anchor Discriminators (Browser + Node)
// -----------------------------------------------------------------------------

const textEncoder = new TextEncoder();

const BASE58_ALPHABET =
  '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function encodeBase58(bytes: Uint8Array): string {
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

function toBigIntU64(value: number | bigint | string): bigint {
  const n = typeof value === 'bigint' ? value : BigInt(value);
  if (n < 0n || n > 0xffff_ffff_ffff_ffffn) {
    throw new RangeError(`Value ${n.toString()} is out of u64 range.`);
  }
  return n;
}

function encodeU8(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) {
    throw new RangeError(`Value ${value} is out of u8 range.`);
  }
  return new Uint8Array([value]);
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

function encodeU64LE(value: number | bigint | string): Uint8Array {
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer);
  view.setBigUint64(0, toBigIntU64(value), true);
  return buf;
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

// Pure-TS SHA-256 fallback for insecure HTTP browser contexts without `crypto.subtle`.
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

export type PrintrProtocolInstructionName =
  | 'initialize_protocol'
  | 'update_protocol'
  | 'register_launch'
  | 'initialize_stake_pool'
  | 'route_fees_to_pob'
  | 'claim_creator_fees'
  | 'release_fees_for_buyback'
  | 'record_buyback_burn'
  | 'stake_tokens'
  | 'deposit_rewards'
  | 'claim_rewards'
  | 'unstake_tokens'
  | 'mark_graduated';

export type PrintrProtocolAccountName =
  | 'ProtocolConfig'
  | 'LaunchRecord'
  | 'StakePool'
  | 'StakePosition';

export async function computeInstructionDiscriminator(
  name: PrintrProtocolInstructionName
): Promise<Uint8Array> {
  return computeAnchorDiscriminator(`global:${name}`);
}

export async function computeAccountDiscriminator(
  name: PrintrProtocolAccountName
): Promise<Uint8Array> {
  return computeAnchorDiscriminator(`account:${name}`);
}

function matchesDiscriminator(
  data: Uint8Array,
  expected: readonly number[] | Uint8Array
): boolean {
  if (data.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (data[i] !== expected[i]) return false;
  }
  return true;
}

// -----------------------------------------------------------------------------
// Deterministic PDA Derivations (All 7 Canonical Printr Protocol PDAs)
// -----------------------------------------------------------------------------

export function deriveProtocolConfigPda(
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(PRINTR_PROTOCOL_SEEDS.protocolConfig)],
    resolveProgramId(programId)
  );
}

export function deriveLaunchRecordPda(
  baseMint: PublicKey,
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(PRINTR_PROTOCOL_SEEDS.launch), baseMint.toBytes()],
    resolveProgramId(programId)
  );
}

export function deriveFeeRouterPda(
  baseMint: PublicKey,
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(PRINTR_PROTOCOL_SEEDS.feeRouter), baseMint.toBytes()],
    resolveProgramId(programId)
  );
}

export function deriveStakePoolPda(
  baseMint: PublicKey,
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(PRINTR_PROTOCOL_SEEDS.stakePool), baseMint.toBytes()],
    resolveProgramId(programId)
  );
}

export function deriveStakeVaultPda(
  baseMint: PublicKey,
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(PRINTR_PROTOCOL_SEEDS.stakeVault), baseMint.toBytes()],
    resolveProgramId(programId)
  );
}

export function deriveRewardVaultPda(
  baseMint: PublicKey,
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [textEncoder.encode(PRINTR_PROTOCOL_SEEDS.rewardVault), baseMint.toBytes()],
    resolveProgramId(programId)
  );
}

export function derivePositionPda(
  stakePool: PublicKey,
  owner: PublicKey,
  positionId: number | bigint | string,
  programId?: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      textEncoder.encode(PRINTR_PROTOCOL_SEEDS.position),
      stakePool.toBytes(),
      owner.toBytes(),
      encodeU64LE(positionId),
    ],
    resolveProgramId(programId)
  );
}

// -----------------------------------------------------------------------------
// Decoded On-Chain Account Types & Borsh Decoders
// -----------------------------------------------------------------------------

export interface DecodedProtocolConfig {
  address: string;
  authority: string;
  treasury: string;
  protocolFeeBps: number;
  totalLaunches: number;
  paused: boolean;
  bump: number;
}

export interface DecodedLaunchRecord {
  address: string;
  baseMint: string;
  dbcPool: string;
  dbcConfig: string;
  quoteMint: string;
  creator: string;
  feeRouter: string;
  feeSink: FeeSinkModel;
  profileId: LaunchProfileId;
  createdAt: number;
  graduated: boolean;
  dexPool?: string;
  totalFeesRouted: number;
  totalTokensBurned: number;
}

const PROTOCOL_CONFIG_DISC = PRINTR_PROTOCOL_IDL.accounts[0].discriminator;
const LAUNCH_RECORD_DISC = PRINTR_PROTOCOL_IDL.accounts[1].discriminator;

export function decodeProtocolConfigAccount(
  address: PublicKey,
  raw: Uint8Array | Buffer
): DecodedProtocolConfig {
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (bytes.length < PRINTR_ACCOUNT_SIZES.protocolConfig) {
    throw new Error(
      `ProtocolConfig account too short: got ${bytes.length}, expected >= ${PRINTR_ACCOUNT_SIZES.protocolConfig}.`
    );
  }
  if (!matchesDiscriminator(bytes, PROTOCOL_CONFIG_DISC)) {
    throw new Error('Invalid Anchor ProtocolConfig account discriminator.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;

  const authority = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const treasury = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const protocolFeeBps = view.getUint16(offset, true);
  offset += 2;
  const totalLaunches = Number(view.getBigUint64(offset, true));
  offset += 8;
  const paused = view.getUint8(offset) !== 0;
  offset += 1;
  const bump = view.getUint8(offset);

  return {
    address: address.toBase58(),
    authority,
    treasury,
    protocolFeeBps,
    totalLaunches,
    paused,
    bump,
  };
}

export function decodeLaunchRecordAccount(
  address: PublicKey,
  raw: Uint8Array | Buffer
): DecodedLaunchRecord {
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (bytes.length < PRINTR_ACCOUNT_SIZES.launchRecord) {
    throw new Error(
      `LaunchRecord account too short: got ${bytes.length}, expected >= ${PRINTR_ACCOUNT_SIZES.launchRecord}.`
    );
  }
  if (!matchesDiscriminator(bytes, LAUNCH_RECORD_DISC)) {
    throw new Error('Invalid Anchor LaunchRecord account discriminator.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;

  const baseMint = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const dbcPool = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const dbcConfig = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const quoteMint = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const creator = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const feeRouter = new PublicKey(bytes.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  const dexPoolKey = new PublicKey(bytes.subarray(offset, offset + 32));
  offset += 32;

  const feeSinkU8 = view.getUint8(offset);
  offset += 1;
  const profileIdU8 = view.getUint8(offset);
  offset += 1;
  const createdAtSec = view.getBigInt64(offset, true);
  offset += 8;
  const graduated = view.getUint8(offset) !== 0;
  offset += 1;
  const totalFeesRouted = Number(view.getBigUint64(offset, true));
  offset += 8;
  const totalTokensBurned = Number(view.getBigUint64(offset, true));
  // Remaining 2 bytes: bump (u8), fee_router_bump (u8)

  const feeSink = U8_TO_FEE_SINK[feeSinkU8] ?? 'none';
  const profileId = U8_TO_PROFILE_ID[profileIdU8] ?? 'memecoin';
  const hasDexPool = !dexPoolKey.equals(PublicKey.default);

  return {
    address: address.toBase58(),
    baseMint,
    dbcPool,
    dbcConfig,
    quoteMint,
    creator,
    feeRouter,
    feeSink,
    profileId,
    createdAt: Number(createdAtSec) * 1000,
    graduated,
    ...(hasDexPool ? { dexPool: dexPoolKey.toBase58() } : {}),
    totalFeesRouted,
    totalTokensBurned,
  };
}

// -----------------------------------------------------------------------------
// Instruction & Transaction Builders
// -----------------------------------------------------------------------------

export async function buildInitializeProtocolIx(params: {
  authority: PublicKey;
  treasury: PublicKey;
  protocolFeeBps: number;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  if (
    !Number.isInteger(params.protocolFeeBps) ||
    params.protocolFeeBps < 0 ||
    params.protocolFeeBps > PRINTR_PROTOCOL_MAX_FEE_BPS
  ) {
    throw new RangeError(
      `protocolFeeBps must be between 0 and ${PRINTR_PROTOCOL_MAX_FEE_BPS}.`
    );
  }
  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const disc = await computeInstructionDiscriminator('initialize_protocol');
  const data = concatBytes(
    disc,
    params.treasury.toBytes(),
    encodeU16LE(params.protocolFeeBps)
  );

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.authority, isSigner: true, isWritable: true },
      { pubkey: protocolConfig, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export async function buildInitializeProtocolTx(params: {
  connection: Connection;
  authority: PublicKey;
  treasury: PublicKey;
  protocolFeeBps: number;
  programId?: PublicKey;
}): Promise<Transaction> {
  const ix = await buildInitializeProtocolIx(params);
  const { blockhash, lastValidBlockHeight } =
    await params.connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: params.authority,
    blockhash,
    lastValidBlockHeight,
  });
  tx.add(ix);
  return tx;
}

export async function buildUpdateProtocolIx(params: {
  authority: PublicKey;
  treasury?: PublicKey;
  protocolFeeBps?: number;
  paused?: boolean;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const disc = await computeInstructionDiscriminator('update_protocol');

  const treasuryBytes = params.treasury
    ? concatBytes(encodeU8(1), params.treasury.toBytes())
    : encodeU8(0);

  let feeBpsBytes: Uint8Array;
  if (params.protocolFeeBps !== undefined) {
    if (
      !Number.isInteger(params.protocolFeeBps) ||
      params.protocolFeeBps < 0 ||
      params.protocolFeeBps > PRINTR_PROTOCOL_MAX_FEE_BPS
    ) {
      throw new RangeError(
        `protocolFeeBps must be between 0 and ${PRINTR_PROTOCOL_MAX_FEE_BPS}.`
      );
    }
    feeBpsBytes = concatBytes(encodeU8(1), encodeU16LE(params.protocolFeeBps));
  } else {
    feeBpsBytes = encodeU8(0);
  }

  const pausedBytes =
    params.paused !== undefined
      ? concatBytes(encodeU8(1), encodeU8(params.paused ? 1 : 0))
      : encodeU8(0);

  const data = concatBytes(disc, treasuryBytes, feeBpsBytes, pausedBytes);

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.authority, isSigner: true, isWritable: false },
      { pubkey: protocolConfig, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}

export async function buildRegisterLaunchIx(params: {
  payer: PublicKey;
  baseMint: PublicKey;
  dbcPool: PublicKey;
  dbcConfig: PublicKey;
  quoteMint: PublicKey;
  feeSink: FeeSinkModel;
  profileId: LaunchProfileId;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const feeSinkU8 = FEE_SINK_TO_U8[params.feeSink];
  const profileIdU8 = PROFILE_ID_TO_U8[params.profileId];
  if (feeSinkU8 === undefined) {
    throw new Error(`Unsupported feeSink: ${String(params.feeSink)}`);
  }
  if (profileIdU8 === undefined) {
    throw new Error(`Unsupported profileId: ${String(params.profileId)}`);
  }

  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const [launchRecord] = deriveLaunchRecordPda(params.baseMint, pid);
  const [feeRouter] = deriveFeeRouterPda(params.baseMint, pid);

  const disc = await computeInstructionDiscriminator('register_launch');
  const data = concatBytes(
    disc,
    params.dbcPool.toBytes(),
    params.dbcConfig.toBytes(),
    params.quoteMint.toBytes(),
    encodeU8(feeSinkU8),
    encodeU8(profileIdU8)
  );

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.payer, isSigner: true, isWritable: true },
      { pubkey: params.baseMint, isSigner: false, isWritable: false },
      { pubkey: protocolConfig, isSigner: false, isWritable: true },
      { pubkey: launchRecord, isSigner: false, isWritable: true },
      { pubkey: feeRouter, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export async function buildRouteFeesToPobIx(params: {
  mint: PublicKey;
  cranker: PublicKey;
  treasury: PublicKey;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const [launchRecord] = deriveLaunchRecordPda(params.mint, pid);
  const [feeRouter] = deriveFeeRouterPda(params.mint, pid);
  const [stakePool] = deriveStakePoolPda(params.mint, pid);
  const [rewardVault] = deriveRewardVaultPda(params.mint, pid);

  const disc = await computeInstructionDiscriminator('route_fees_to_pob');

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.cranker, isSigner: true, isWritable: false },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: protocolConfig, isSigner: false, isWritable: false },
      { pubkey: params.treasury, isSigner: false, isWritable: true },
      { pubkey: launchRecord, isSigner: false, isWritable: true },
      { pubkey: feeRouter, isSigner: false, isWritable: true },
      { pubkey: stakePool, isSigner: false, isWritable: true },
      { pubkey: rewardVault, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });
}

export async function buildRouteFeesToPobTx(params: {
  connection: Connection;
  mint: PublicKey;
  cranker: PublicKey;
  programId?: PublicKey;
}): Promise<Transaction> {
  const pid = resolveProgramId(params.programId);
  const config = await fetchProtocolConfig(params.connection, pid);
  if (!config) {
    throw new Error(
      `Printr ProtocolConfig PDA is not initialized on program ${pid.toBase58()}. Run initialize_protocol first.`
    );
  }

  const ix = await buildRouteFeesToPobIx({
    mint: params.mint,
    cranker: params.cranker,
    treasury: new PublicKey(config.treasury),
    programId: pid,
  });

  const { blockhash, lastValidBlockHeight } =
    await params.connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: params.cranker,
    blockhash,
    lastValidBlockHeight,
  });
  tx.add(ix);
  return tx;
}

export async function buildClaimCreatorFeesIx(params: {
  mint: PublicKey;
  creator: PublicKey;
  treasury: PublicKey;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const [launchRecord] = deriveLaunchRecordPda(params.mint, pid);
  const [feeRouter] = deriveFeeRouterPda(params.mint, pid);

  const disc = await computeInstructionDiscriminator('claim_creator_fees');

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: true },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: protocolConfig, isSigner: false, isWritable: false },
      { pubkey: params.treasury, isSigner: false, isWritable: true },
      { pubkey: launchRecord, isSigner: false, isWritable: true },
      { pubkey: feeRouter, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });
}

export async function buildClaimCreatorFeesFromRouterTx(params: {
  connection: Connection;
  mint: PublicKey;
  creator: PublicKey;
  programId?: PublicKey;
}): Promise<Transaction> {
  const pid = resolveProgramId(params.programId);
  const config = await fetchProtocolConfig(params.connection, pid);
  if (!config) {
    throw new Error(
      `Printr ProtocolConfig PDA is not initialized on program ${pid.toBase58()}. Run initialize_protocol first.`
    );
  }

  const ix = await buildClaimCreatorFeesIx({
    mint: params.mint,
    creator: params.creator,
    treasury: new PublicKey(config.treasury),
    programId: pid,
  });

  const { blockhash, lastValidBlockHeight } =
    await params.connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: params.creator,
    blockhash,
    lastValidBlockHeight,
  });
  tx.add(ix);
  return tx;
}

export async function buildReleaseFeesForBuybackIx(params: {
  mint: PublicKey;
  creator: PublicKey;
  treasury: PublicKey;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const [launchRecord] = deriveLaunchRecordPda(params.mint, pid);
  const [feeRouter] = deriveFeeRouterPda(params.mint, pid);

  const disc = await computeInstructionDiscriminator(
    'release_fees_for_buyback'
  );

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: true },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: protocolConfig, isSigner: false, isWritable: false },
      { pubkey: params.treasury, isSigner: false, isWritable: true },
      { pubkey: launchRecord, isSigner: false, isWritable: true },
      { pubkey: feeRouter, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });
}

export async function buildRecordBuybackBurnIx(params: {
  mint: PublicKey;
  creator: PublicKey;
  tokensBurnedRaw: number | bigint | string;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const burnedBig = toBigIntU64(params.tokensBurnedRaw);
  if (burnedBig <= 0n) {
    throw new Error('tokensBurnedRaw must be greater than zero.');
  }

  const pid = resolveProgramId(params.programId);
  const [launchRecord] = deriveLaunchRecordPda(params.mint, pid);
  const disc = await computeInstructionDiscriminator('record_buyback_burn');
  const data = concatBytes(disc, encodeU64LE(burnedBig));

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: false },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: launchRecord, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}

export async function buildMarkGraduatedIx(params: {
  signer: PublicKey;
  mint: PublicKey;
  dexPool: PublicKey;
  programId?: PublicKey;
}): Promise<TransactionInstruction> {
  const pid = resolveProgramId(params.programId);
  const [protocolConfig] = deriveProtocolConfigPda(pid);
  const [launchRecord] = deriveLaunchRecordPda(params.mint, pid);
  const disc = await computeInstructionDiscriminator('mark_graduated');
  const data = concatBytes(disc, params.dexPool.toBytes());

  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: params.signer, isSigner: true, isWritable: false },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: protocolConfig, isSigner: false, isWritable: false },
      { pubkey: launchRecord, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}

// -----------------------------------------------------------------------------
// On-Chain RPC State Readers
// -----------------------------------------------------------------------------

export async function fetchProtocolConfig(
  connection: Connection,
  programId?: PublicKey
): Promise<DecodedProtocolConfig | null> {
  const pid = resolveProgramId(programId);
  const [configPda] = deriveProtocolConfigPda(pid);
  const info = await connection.getAccountInfo(configPda, 'confirmed');
  if (!info || !info.data || info.data.length < PRINTR_ACCOUNT_SIZES.protocolConfig) {
    return null;
  }
  return decodeProtocolConfigAccount(configPda, info.data);
}

export async function fetchOnChainLaunchRecord(
  connection: Connection,
  baseMint: PublicKey,
  programId?: PublicKey
): Promise<DecodedLaunchRecord | null> {
  const pid = resolveProgramId(programId);
  const [recordPda] = deriveLaunchRecordPda(baseMint, pid);
  const info = await connection.getAccountInfo(recordPda, 'confirmed');
  if (!info || !info.data || info.data.length < PRINTR_ACCOUNT_SIZES.launchRecord) {
    return null;
  }
  return decodeLaunchRecordAccount(recordPda, info.data);
}

/**
 * Fetches and decodes every on-chain Printr `LaunchRecord` account registered on
 * `printr-protocol` via an Anchor account discriminator `memcmp` filter.
 */
export async function fetchOnChainPrintrLaunches(
  connection: Connection,
  programId?: PublicKey
): Promise<DecodedLaunchRecord[]> {
  const pid = resolveProgramId(programId);
  const discBytes = await computeAccountDiscriminator('LaunchRecord');
  const discBase58 = encodeBase58(discBytes);

  const rawAccounts = await connection.getProgramAccounts(pid, {
    commitment: 'confirmed',
    filters: [
      {
        memcmp: {
          offset: 0,
          bytes: discBase58,
        },
      },
    ],
  });

  const decoded: DecodedLaunchRecord[] = [];
  for (const acct of rawAccounts) {
    try {
      decoded.push(decodeLaunchRecordAccount(acct.pubkey, acct.account.data));
    } catch {
      // Skip any malformed or partial accounts gracefully.
    }
  }

  decoded.sort((a, b) => b.createdAt - a.createdAt);
  return decoded;
}
