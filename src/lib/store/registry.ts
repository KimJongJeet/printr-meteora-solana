import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  POB_LOCK_TIERS,
  type AntiVampLock,
  type BuybackBurnRecord,
  type FeeSinkModel,
  type LaunchProfileId,
  type LeaderboardEntry,
  type PrintrTokenRecord,
  type QuoteAssetSymbol,
  type SolanaNetwork,
  type StakingLockDays,
  type StakingPositionRecord,
  type TokenCommentRecord,
  type TokenSocials,
  type TokenTradeRecord,
} from '@/types/printr';
import {
  ANTI_VAMP_LOCK_DURATION_MS,
  ANTI_VAMP_VOLUME_THRESHOLD_USD,
  METEORA_DYNAMIC_CURVE_FEE_BPS,
  METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
  PLATFORM_CURVE_FEE_BPS,
  PLATFORM_POST_GRAD_FEE_BPS,
} from '@/lib/solana/constants';
import {
  isNeonConfigured,
  loadStateFromNeon,
  saveStateToNeon,
} from '@/lib/storage/neon-db';

export const CURRENT_DB_VERSION = 2;

export interface OhlcvCandle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StoredMetadataRecord {
  id: string;
  name: string;
  symbol: string;
  description: string;
  image: string;
  imageHash: string;
  external_url?: string;
  socials?: TokenSocials;
  attributes: Array<{ trait_type: string; value: string | number }>;
  createdAt: number;
}

export interface McapMilestoneRecord {
  id: string;
  symbol: string;
  mint: string;
  mcapAchievedUsd: number;
  pointsDistributed: number;
  distributedAt: number;
  status: 'achieved' | 'active';
}

export interface PrintrDatabase {
  version: number;
  tokens: PrintrTokenRecord[];
  trades: TokenTradeRecord[];
  burns: BuybackBurnRecord[];
  stakingPositions: StakingPositionRecord[];
  comments: TokenCommentRecord[];
  antiVampLocks: AntiVampLock[];
  leaderboard: LeaderboardEntry[];
  milestones: McapMilestoneRecord[];
  metadata: Record<string, StoredMetadataRecord>;
}

const DB_DIR = process.env.VERCEL
  ? path.join('/tmp', 'printr-data')
  : path.join(process.cwd(), '.data');
const DB_PATH = path.join(DB_DIR, 'printr-db.json');

export function createEmptyDatabase(): PrintrDatabase {
  return {
    version: CURRENT_DB_VERSION,
    tokens: [],
    trades: [],
    burns: [],
    stakingPositions: [],
    comments: [],
    antiVampLocks: [],
    leaderboard: [],
    milestones: [],
    metadata: {},
  };
}

function isLegacyDemoSignature(sig?: string): boolean {
  if (!sig) return false;
  return (
    sig.startsWith('SimTx') ||
    sig.startsWith('BurnTx') ||
    sig.startsWith('5xSeedTrade') ||
    sig.includes('LaunchSigDemo') ||
    sig.startsWith('3yBurnChoi') ||
    sig.startsWith('3yBurnThrm')
  );
}

/**
 * Purges any legacy v1 seeded/demo entries and guarantees schema version 2.
 */
function sanitizeAndUpgradeDb(raw: PrintrDatabase): {
  db: PrintrDatabase;
  upgraded: boolean;
} {
  const tokens = Array.isArray(raw.tokens) ? raw.tokens : [];
  const hasDemoTokens = tokens.some(
    (t) => t.isDemo === true || t.isOnChain === false
  );
  const needsUpgrade =
    (raw.version ?? 0) < CURRENT_DB_VERSION || hasDemoTokens;

  if (!needsUpgrade) {
    return {
      db: {
        version: CURRENT_DB_VERSION,
        tokens,
        trades: Array.isArray(raw.trades) ? raw.trades : [],
        burns: Array.isArray(raw.burns) ? raw.burns : [],
        stakingPositions: Array.isArray(raw.stakingPositions)
          ? raw.stakingPositions
          : [],
        comments: Array.isArray(raw.comments) ? raw.comments : [],
        antiVampLocks: Array.isArray(raw.antiVampLocks) ? raw.antiVampLocks : [],
        leaderboard: Array.isArray(raw.leaderboard) ? raw.leaderboard : [],
        milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
        metadata:
          raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {},
      },
      upgraded: false,
    };
  }

  // Keep only real on-chain non-demo tokens
  const realTokens = tokens
    .filter((t) => t.isDemo !== true && t.isOnChain === true)
    .map((t) => ({ ...t, isDemo: false, isOnChain: true }));
  const realMints = new Set(realTokens.map((t) => t.mint));

  const realTrades = (Array.isArray(raw.trades) ? raw.trades : []).filter(
    (tr) =>
      realMints.has(tr.mint) &&
      !tr.id.startsWith('seed-') &&
      !isLegacyDemoSignature(tr.signature)
  );

  const realBurns = (Array.isArray(raw.burns) ? raw.burns : []).filter(
    (b) =>
      realMints.has(b.mint) &&
      !b.id.startsWith('burn-choi-') &&
      !b.id.startsWith('burn-thermal-') &&
      !isLegacyDemoSignature(b.signature)
  );

  const realStaking = (
    Array.isArray(raw.stakingPositions) ? raw.stakingPositions : []
  ).filter(
    (s) =>
      realMints.has(s.mint) &&
      !s.id.startsWith('stake-brrr-') &&
      !s.id.startsWith('stake-belief-') &&
      !s.id.startsWith('stake-panda-')
  );

  const realComments = (Array.isArray(raw.comments) ? raw.comments : []).filter(
    (c) =>
      realMints.has(c.mint) &&
      !c.id.startsWith('cmt-brrr-') &&
      !c.id.startsWith('cmt-choi-') &&
      !c.id.startsWith('cmt-cmyk-') &&
      !c.id.startsWith('cmt-belief-')
  );

  const realLocks = (
    Array.isArray(raw.antiVampLocks) ? raw.antiVampLocks : []
  ).filter((l) => realMints.has(l.protectedMint));

  const realMilestones = (
    Array.isArray(raw.milestones) ? raw.milestones : []
  ).filter((m) => realMints.has(m.mint) && !m.id.startsWith('ms-'));

  const realAddresses = new Set<string>([
    ...realTokens.map((t) => t.creator),
    ...realTrades.map((t) => t.trader),
    ...realBurns.map((b) => b.executor),
    ...realStaking.map((s) => s.owner),
  ]);

  const realLeaderboard = (
    Array.isArray(raw.leaderboard) ? raw.leaderboard : []
  )
    .filter((entry) => realAddresses.has(entry.address))
    .sort((a, b) => b.points - a.points)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const cleanMetadata: Record<string, StoredMetadataRecord> = {};
  if (raw.metadata && typeof raw.metadata === 'object') {
    for (const [key, value] of Object.entries(raw.metadata)) {
      if (!key.startsWith('seed-')) {
        cleanMetadata[key] = value;
      }
    }
  }

  return {
    db: {
      version: CURRENT_DB_VERSION,
      tokens: realTokens,
      trades: realTrades,
      burns: realBurns,
      stakingPositions: realStaking,
      comments: realComments,
      antiVampLocks: realLocks,
      leaderboard: realLeaderboard,
      milestones: realMilestones,
      metadata: cleanMetadata,
    },
    upgraded: true,
  };
}

// Keep a singleton in globalThis so Next.js hot reloads & Route Handlers share state cleanly
const NEON_CACHE_TTL_MS = 3_000;

const globalForPrintr = globalThis as unknown as {
  __printrDb?: PrintrDatabase;
  __printrDbLoadedAt?: number;
};

function loadDbFromDisk(): PrintrDatabase | null {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PrintrDatabase;
      if (parsed && Array.isArray(parsed.tokens)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean empty v2 database on read/parse error
  }
  return null;
}

function persistDbToDisk(db: PrintrDatabase): void {
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
  } catch {
    // Safe in-memory fallback (e.g., read-only serverless FS)
  }
}

export function getPrintrDb(): PrintrDatabase {
  if (!globalForPrintr.__printrDb) {
    const onDisk = loadDbFromDisk();
    if (onDisk) {
      const { db, upgraded } = sanitizeAndUpgradeDb(onDisk);
      globalForPrintr.__printrDb = db;
      if (upgraded) {
        persistDbToDisk(db);
      }
    } else {
      const clean = createEmptyDatabase();
      globalForPrintr.__printrDb = clean;
      persistDbToDisk(clean);
    }
  } else {
    const { db, upgraded } = sanitizeAndUpgradeDb(globalForPrintr.__printrDb);
    if (upgraded) {
      globalForPrintr.__printrDb = db;
      persistDbToDisk(db);
    }
  }
  return globalForPrintr.__printrDb;
}

export function savePrintrDb(db: PrintrDatabase): void {
  const { db: clean } = sanitizeAndUpgradeDb(db);
  globalForPrintr.__printrDb = clean;
  globalForPrintr.__printrDbLoadedAt = 0;
  persistDbToDisk(clean);
}

/**
 * Loads the latest PrintrDatabase, preferring Neon Serverless Postgres when configured.
 * Automatically purges any legacy v1 demo entries, upgrades to version 2, and persists
 * the clean state back to Neon Postgres.
 */
export async function getPrintrDbAsync(
  forceRefresh = false
): Promise<PrintrDatabase> {
  if (isNeonConfigured()) {
    const now = Date.now();
    const cachedAt = globalForPrintr.__printrDbLoadedAt ?? 0;
    if (
      !forceRefresh &&
      globalForPrintr.__printrDb &&
      cachedAt > 0 &&
      now - cachedAt < NEON_CACHE_TTL_MS &&
      globalForPrintr.__printrDb.version >= CURRENT_DB_VERSION
    ) {
      return globalForPrintr.__printrDb;
    }

    const remote = await loadStateFromNeon();
    if (remote) {
      const { db: clean, upgraded } = sanitizeAndUpgradeDb(remote);
      globalForPrintr.__printrDb = clean;
      globalForPrintr.__printrDbLoadedAt = Date.now();
      if (upgraded) {
        persistDbToDisk(clean);
        await saveStateToNeon(clean);
      }
      return clean;
    }

    // First boot (or empty table): initialize clean v2 database in Neon
    const initial = createEmptyDatabase();
    await saveStateToNeon(initial);
    persistDbToDisk(initial);
    globalForPrintr.__printrDb = initial;
    globalForPrintr.__printrDbLoadedAt = Date.now();
    return initial;
  }

  return getPrintrDb();
}

/**
 * Saves PrintrDatabase to memory + local disk fallback AND durably upserts 'main' in Neon Postgres.
 * Invalidates the short memory cache TTL on every write.
 */
export async function savePrintrDbAsync(db: PrintrDatabase): Promise<void> {
  const { db: clean } = sanitizeAndUpgradeDb(db);
  globalForPrintr.__printrDb = clean;
  globalForPrintr.__printrDbLoadedAt = 0;
  persistDbToDisk(clean);

  if (isNeonConfigured()) {
    await saveStateToNeon(clean);
  }
}

export function computeImageHash(imageInput: string): string {
  return crypto.createHash('sha256').update(imageInput).digest('hex').slice(0, 16);
}

export function awardPrintrPoints(
  db: PrintrDatabase,
  address: string,
  pointsDelta: number,
  opts?: { launchedDelta?: number; volumeDeltaUsd?: number; stakedDeltaUsd?: number }
): void {
  const existing = db.leaderboard.find((e) => e.address === address);
  if (existing) {
    existing.points += Math.round(pointsDelta);
    existing.tokensLaunched += opts?.launchedDelta ?? 0;
    existing.volumeTradedUsd = Number(
      (existing.volumeTradedUsd + (opts?.volumeDeltaUsd ?? 0)).toFixed(2)
    );
    existing.stakedValueUsd = Number(
      (existing.stakedValueUsd + (opts?.stakedDeltaUsd ?? 0)).toFixed(2)
    );
  } else {
    db.leaderboard.push({
      rank: db.leaderboard.length + 1,
      address,
      handle: `${address.slice(0, 4)}...${address.slice(-4)}`,
      points: Math.round(pointsDelta),
      tokensLaunched: opts?.launchedDelta ?? 0,
      volumeTradedUsd: Number((opts?.volumeDeltaUsd ?? 0).toFixed(2)),
      stakedValueUsd: Number((opts?.stakedDeltaUsd ?? 0).toFixed(2)),
      multiplierLabel: opts?.launchedDelta ? '10x Launch Bonus' : '2x Trading Boost',
    });
  }

  db.leaderboard.sort((a, b) => b.points - a.points);
  db.leaderboard.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });
}

export function syncAntiVampLock(
  db: PrintrDatabase,
  token: PrintrTokenRecord,
  imageHash?: string
): void {
  const now = Date.now();
  // Prune expired locks
  db.antiVampLocks = db.antiVampLocks.filter((l) => l.expiresAt > now);

  if (token.volume24hUsd >= ANTI_VAMP_VOLUME_THRESHOLD_USD) {
    const expiresAt = now + ANTI_VAMP_LOCK_DURATION_MS;
    token.antiVampActive = true;
    token.antiVampExpiresAt = expiresAt;

    const existing = db.antiVampLocks.find(
      (l) => l.protectedMint === token.mint
    );
    if (existing) {
      existing.volume24hUsd = token.volume24hUsd;
      existing.expiresAt = expiresAt;
    } else {
      db.antiVampLocks.push({
        symbol: token.symbol.toUpperCase(),
        imageHash,
        protectedMint: token.mint,
        protectedName: token.name,
        volume24hUsd: token.volume24hUsd,
        activatedAt: now,
        expiresAt,
      });
    }
  }
}

export function checkAntiVampLock(
  symbol?: string,
  imageHash?: string,
  dbOverride?: PrintrDatabase
): { locked: boolean; lock?: AntiVampLock } {
  const db = dbOverride ?? getPrintrDb();
  const now = Date.now();
  const cleanSymbol = symbol?.trim().replace(/^\$/, '').toUpperCase();

  const match = db.antiVampLocks.find((lock) => {
    if (lock.expiresAt <= now) return false;
    if (cleanSymbol && lock.symbol.toUpperCase() === cleanSymbol) return true;
    if (imageHash && lock.imageHash && lock.imageHash === imageHash) return true;
    return false;
  });

  if (match) {
    return { locked: true, lock: match };
  }
  return { locked: false };
}

export async function checkAntiVampLockAsync(
  symbol?: string,
  imageHash?: string
): Promise<{ locked: boolean; lock?: AntiVampLock }> {
  const db = await getPrintrDbAsync();
  return checkAntiVampLock(symbol, imageHash, db);
}

export interface RegisterNewPoolInput {
  mint: string;
  poolAddress: string;
  configAddress: string;
  network: SolanaNetwork;
  name: string;
  symbol: string;
  description: string;
  image: string;
  metadataUri: string;
  socials?: TokenSocials;
  creator: string;
  profileId: LaunchProfileId;
  feeSink: FeeSinkModel;
  quoteAsset: QuoteAssetSymbol;
  totalSupply: number;
  supplyOnCurvePct: number;
  startingMcUsd: number;
  graduationMcUsd: number;
  customCurveFeeBps: number;
  customPostGradFeeBps: number;
  antiSniperEnabled: boolean;
  antiSniperStartBps?: number;
  antiSniperDurationSec?: number;
  migrationQuoteThreshold?: number;
  initialQuoteReserve?: number;
  solPriceUsd?: number;
  txSignature?: string;
}

function applyNewPoolToDb(
  db: PrintrDatabase,
  input: RegisterNewPoolInput
): PrintrTokenRecord {
  const now = Date.now();
  const solUsd = input.solPriceUsd && input.solPriceUsd > 1 ? input.solPriceUsd : 60;

  const startingMcUsd = Math.max(100, input.startingMcUsd);
  const totalSupply = Math.max(1_000_000, input.totalSupply || 1_000_000_000);
  const priceUsd = startingMcUsd / totalSupply;
  const priceQuote =
    input.quoteAsset === 'USDC' ? priceUsd : priceUsd / solUsd;

  const quoteReserve = Math.max(0, input.initialQuoteReserve ?? 0);
  const migrationQuoteThreshold =
    input.migrationQuoteThreshold && input.migrationQuoteThreshold > 0
      ? input.migrationQuoteThreshold
      : input.quoteAsset === 'USDC'
        ? input.graduationMcUsd * 0.35
        : (input.graduationMcUsd * 0.35) / solUsd;

  const curveProgressPct =
    migrationQuoteThreshold > 0
      ? Math.min(100, Number(((quoteReserve / migrationQuoteThreshold) * 100).toFixed(2)))
      : 0;

  const record: PrintrTokenRecord = {
    mint: input.mint,
    poolAddress: input.poolAddress,
    configAddress: input.configAddress,
    network: input.network,
    name: input.name.trim().slice(0, 32),
    symbol: input.symbol.trim().replace(/^\$/, '').toUpperCase().slice(0, 10),
    description: input.description.trim().slice(0, 255),
    image: input.image,
    metadataUri: input.metadataUri,
    socials: input.socials,
    creator: input.creator,
    createdAt: now,
    profileId: input.profileId,
    feeSink: input.feeSink,
    quoteAsset: input.quoteAsset,
    totalSupply,
    supplyOnCurvePct: input.supplyOnCurvePct,
    startingMcUsd,
    graduationMcUsd: input.graduationMcUsd,
    fees: {
      platformCurveBps: PLATFORM_CURVE_FEE_BPS,
      meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
      customCurveBps: input.customCurveFeeBps,
      platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
      meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
      customPostGradBps: input.customPostGradFeeBps,
      antiSniperEnabled: input.antiSniperEnabled,
      antiSniperStartBps: input.antiSniperStartBps ?? 5000,
      antiSniperDurationSec: input.antiSniperDurationSec ?? 120,
    },
    priceUsd,
    priceQuote,
    marketCapUsd: startingMcUsd,
    volume24hUsd:
      quoteReserve > 0
        ? Number((quoteReserve * (input.quoteAsset === 'USDC' ? 1 : solUsd)).toFixed(2))
        : 0,
    txns24h: quoteReserve > 0 ? 1 : 0,
    holdersCount: 1,
    change24hPct: 0,
    quoteReserve,
    migrationQuoteThreshold,
    curveProgressPct,
    isMigrated: false,
    unclaimedCreatorFeeQuote: 0,
    totalFeesGeneratedQuote: 0,
    stakedSupplyPct: 0,
    totalBurnedTokens: 0,
    antiVampActive: false,
    isDemo: false,
    isOnChain: true,
    txSignature: input.txSignature,
  };

  // Upsert by mint
  const idx = db.tokens.findIndex((t) => t.mint === record.mint);
  if (idx >= 0) {
    db.tokens[idx] = record;
  } else {
    db.tokens.unshift(record);
  }

  // Award 500 $PRINT points for launching a real Meteora DBC token
  awardPrintrPoints(db, input.creator, 500, { launchedDelta: 1 });

  return record;
}

export function registerNewPool(input: RegisterNewPoolInput): PrintrTokenRecord {
  const db = getPrintrDb();
  const record = applyNewPoolToDb(db, input);
  savePrintrDb(db);
  return record;
}

export async function registerNewPoolAsync(
  input: RegisterNewPoolInput
): Promise<PrintrTokenRecord> {
  const db = await getPrintrDbAsync();
  const record = applyNewPoolToDb(db, input);
  await savePrintrDbAsync(db);
  return record;
}

/**
 * Builds OHLCV candles strictly from real on-chain trades when present,
 * or a minimal flat spot-price reference series around `token.priceUsd` when 0 trades exist.
 */
export function generateOhlcvForToken(
  token: PrintrTokenRecord,
  trades: TokenTradeRecord[],
  bars = 12
): OhlcvCandle[] {
  const spotPrice = Math.max(1e-12, token.priceUsd || 0);
  const validTrades = trades
    .filter(
      (tr) =>
        Number.isFinite(tr.priceUsd) &&
        tr.priceUsd > 0 &&
        Number.isFinite(tr.timestamp) &&
        tr.timestamp > 0
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  if (validTrades.length > 0) {
    const firstSec = Math.floor(validTrades[0].timestamp / 1000);
    const lastSec = Math.floor(
      validTrades[validTrades.length - 1].timestamp / 1000
    );
    const spanSec = Math.max(0, lastSec - firstSec);

    let bucketSec = 60; // 1m candles for short spans
    if (spanSec > 24 * 3600) {
      bucketSec = 3600; // 1h
    } else if (spanSec > 4 * 3600) {
      bucketSec = 900; // 15m
    } else if (spanSec > 30 * 60) {
      bucketSec = 300; // 5m
    }

    const bucketMap = new Map<number, OhlcvCandle>();
    for (const tr of validTrades) {
      const tSec = Math.floor(tr.timestamp / 1000);
      const bucketTime = Math.floor(tSec / bucketSec) * bucketSec;
      const existing = bucketMap.get(bucketTime);
      if (!existing) {
        bucketMap.set(bucketTime, {
          time: bucketTime,
          open: tr.priceUsd,
          high: tr.priceUsd,
          low: tr.priceUsd,
          close: tr.priceUsd,
          volume: Number((tr.usdValue || 0).toFixed(2)),
        });
      } else {
        existing.high = Math.max(existing.high, tr.priceUsd);
        existing.low = Math.min(existing.low, tr.priceUsd);
        existing.close = tr.priceUsd;
        existing.volume = Number(
          (existing.volume + (tr.usdValue || 0)).toFixed(2)
        );
      }
    }

    const candles = Array.from(bucketMap.values()).sort(
      (a, b) => a.time - b.time
    );

    // Ensure at least 2 points so candlestick/area charts always render cleanly
    if (candles.length === 1) {
      const only = candles[0];
      candles.unshift({
        time: only.time - bucketSec,
        open: only.open,
        high: only.open,
        low: only.open,
        close: only.open,
        volume: 0,
      });
    }

    // Anchor latest live spot price if newer than the last recorded trade bucket
    const nowBucket =
      Math.floor(Math.floor(Date.now() / 1000) / bucketSec) * bucketSec;
    const latest = candles[candles.length - 1];
    if (spotPrice > 0 && nowBucket > latest.time) {
      candles.push({
        time: nowBucket,
        open: latest.close,
        high: Math.max(latest.close, spotPrice),
        low: Math.min(latest.close, spotPrice),
        close: spotPrice,
        volume: 0,
      });
    }

    return candles;
  }

  // Zero trades yet: clean minimal flat spot-price series around live on-chain token.priceUsd
  const stepSec = 300; // 5m
  const nowBucket = Math.floor(Math.floor(Date.now() / 1000) / stepSec) * stepSec;
  const count = Math.max(6, Math.min(16, bars));
  const candles: OhlcvCandle[] = [];

  for (let i = 0; i < count; i++) {
    const t = nowBucket - (count - 1 - i) * stepSec;
    candles.push({
      time: t,
      open: spotPrice,
      high: spotPrice,
      low: spotPrice,
      close: spotPrice,
      volume: 0,
    });
  }

  return candles;
}

export function getLockMultiplier(lockDays: StakingLockDays): number {
  const tier = POB_LOCK_TIERS.find((t) => t.days === lockDays);
  return tier ? tier.multiplier : 1.0;
}
