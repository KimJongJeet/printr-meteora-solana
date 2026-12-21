import {
  Connection,
  PublicKey,
  type ParsedTransactionWithMeta,
  type VersionedTransactionResponse,
} from '@solana/web3.js';
import {
  DAMM_V2_MIGRATION_FEE_ADDRESS,
  deriveDammV2PoolAddress,
  getPriceFromSqrtPrice,
  type DynamicBondingCurveClient,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import {
  DAMM_V2_PROGRAM_ID,
  DBC_PROGRAM_ID,
  LOCKER_PROGRAM_ID,
  METAPLEX_PROGRAM_ID,
  METEORA_DYNAMIC_CURVE_FEE_BPS,
  METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
  PLATFORM_CURVE_FEE_BPS,
  PLATFORM_POST_GRAD_FEE_BPS,
  USDC_MINTS,
  USDC_MINT_DEVNET,
  USDC_MINT_MAINNET,
  WSOL_MINT,
  getQuoteDecimals,
  getServerRpcEndpoint,
} from '@/lib/solana/constants';
import { createDbcClient } from '@/lib/solana/dbc-client';
import type {
  FeeSinkModel,
  LaunchProfileId,
  PrintrTokenRecord,
  QuoteAssetSymbol,
  SolanaNetwork,
  TokenSocials,
  TokenTradeRecord,
} from '@/types/printr';

export interface OnChainHolderRecord {
  address: string;
  amount: number;
  pct: number;
  tag: 'pool' | 'creator' | 'holder';
}

const DBC_POOL_AUTHORITY = 'FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM';
const DISCOVERY_CACHE_TTL_MS = 25_000;

const EXCLUDED_ACCOUNT_KEYS = new Set<string>([
  '11111111111111111111111111111111', // System Program
  'ComputeBudget111111111111111111111111111111',
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
  'SysvarRent111111111111111111111111111111111',
  'SysvarC1ock11111111111111111111111111111111',
  'Sysvar1nstructions1111111111111111111111111',
  DBC_PROGRAM_ID.toBase58(),
  DAMM_V2_PROGRAM_ID.toBase58(),
  LOCKER_PROGRAM_ID.toBase58(),
  METAPLEX_PROGRAM_ID.toBase58(),
  WSOL_MINT.toBase58(),
  USDC_MINT_MAINNET.toBase58(),
  USDC_MINT_DEVNET.toBase58(),
  DBC_POOL_AUTHORITY,
  '8Ks12pbrD6PXxtf1EHNVGi2vJ9u26R22d5n11n9L6c5p', // common event/router
]);

interface DasAssetSummary {
  mint: string;
  name?: string;
  symbol?: string;
  description?: string;
  image?: string;
  metadataUri?: string;
  externalUrl?: string;
  decimals?: number;
  supply?: number;
}

interface DexScreenerPair {
  baseToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
  priceUsd?: string;
  volume?: {
    h24?: number;
  };
  priceChange?: {
    h24?: number;
  };
  txns?: {
    h24?: {
      buys?: number;
      sells?: number;
    };
  };
  liquidity?: {
    usd?: number;
  };
  marketCap?: number;
  fdv?: number;
  pairCreatedAt?: number;
  info?: {
    imageUrl?: string;
    websites?: Array<{ url?: string }>;
    socials?: Array<{ type?: string; url?: string }>;
  };
}

interface DexScreenerEnrichment {
  mint: string;
  name?: string;
  symbol?: string;
  priceUsd?: number;
  marketCapUsd?: number;
  volume24hUsd?: number;
  change24hPct?: number;
  txns24h?: number;
  imageUrl?: string;
  pairCreatedAt?: number;
  socials?: TokenSocials;
}

interface DiscoveryCacheEntry {
  tokens: PrintrTokenRecord[];
  fetchedAt: number;
}

const globalForDiscovery = globalThis as unknown as {
  __printrDiscoveryCache?: Partial<Record<SolanaNetwork, DiscoveryCacheEntry>>;
  __printrDiscoveryInFlight?: Partial<
    Record<SolanaNetwork, Promise<PrintrTokenRecord[]>>
  >;
};

function getDiscoveryCache(): Partial<
  Record<SolanaNetwork, DiscoveryCacheEntry>
> {
  if (!globalForDiscovery.__printrDiscoveryCache) {
    globalForDiscovery.__printrDiscoveryCache = {};
  }
  return globalForDiscovery.__printrDiscoveryCache;
}

function getDiscoveryInFlight(): Partial<
  Record<SolanaNetwork, Promise<PrintrTokenRecord[]>>
> {
  if (!globalForDiscovery.__printrDiscoveryInFlight) {
    globalForDiscovery.__printrDiscoveryInFlight = {};
  }
  return globalForDiscovery.__printrDiscoveryInFlight;
}

function createServerConnection(network: SolanaNetwork): {
  connection: Connection;
  rpcUrl: string;
} {
  const rpcUrl = getServerRpcEndpoint(network);
  const connection = new Connection(rpcUrl, 'confirmed');
  return { connection, rpcUrl };
}

function parsePublicKey(raw: string): PublicKey | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length < 32 || trimmed.length > 48) return null;
    return new PublicKey(trimmed);
  } catch {
    return null;
  }
}

function sanitizeImageUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('ipfs://')) {
    return `https://ipfs.io/ipfs/${trimmed.slice('ipfs://'.length)}`;
  }
  if (trimmed.startsWith('ar://')) {
    return `https://arweave.net/${trimmed.slice('ar://'.length)}`;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return '';
}

function parseDasAsset(raw: unknown): DasAssetSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const asset = raw as {
    id?: string;
    content?: {
      json_uri?: string;
      metadata?: {
        name?: string;
        symbol?: string;
        description?: string;
      };
      links?: {
        image?: string;
        external_url?: string;
      };
      files?: Array<{
        uri?: string;
        cdn_uri?: string;
        mime?: string;
      }>;
    };
    token_info?: {
      decimals?: number;
      supply?: number | string;
    };
  };

  if (!asset.id) return null;

  const fileImage =
    asset.content?.files?.find((f) => f.cdn_uri)?.cdn_uri ||
    asset.content?.files?.find((f) => f.uri)?.uri ||
    '';
  const image = sanitizeImageUrl(asset.content?.links?.image || fileImage);

  const decimals =
    typeof asset.token_info?.decimals === 'number' &&
    Number.isFinite(asset.token_info.decimals)
      ? asset.token_info.decimals
      : undefined;

  let supply: number | undefined;
  if (asset.token_info?.supply !== undefined && decimals !== undefined) {
    const rawSupply = Number(asset.token_info.supply);
    if (Number.isFinite(rawSupply) && rawSupply > 0) {
      supply = rawSupply / 10 ** decimals;
    }
  }

  return {
    mint: asset.id,
    name: asset.content?.metadata?.name?.trim() || undefined,
    symbol:
      asset.content?.metadata?.symbol?.trim().replace(/^\$/, '') || undefined,
    description: asset.content?.metadata?.description?.trim() || undefined,
    image: image || undefined,
    metadataUri: asset.content?.json_uri?.trim() || undefined,
    externalUrl: asset.content?.links?.external_url?.trim() || undefined,
    decimals,
    supply,
  };
}

async function fetchHeliusDasAssetsBatch(
  rpcUrl: string,
  mints: string[]
): Promise<Map<string, DasAssetSummary>> {
  const result = new Map<string, DasAssetSummary>();
  if (mints.length === 0) return result;

  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'das',
        method: 'getAssetBatch',
        params: { ids: mints },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return result;

    const json = (await res.json()) as { result?: unknown[] };
    if (!Array.isArray(json.result)) return result;

    for (const item of json.result) {
      const parsed = parseDasAsset(item);
      if (parsed) {
        result.set(parsed.mint, parsed);
      }
    }
  } catch {
    // Gracefully fall back if RPC does not support DAS or times out
  }

  return result;
}

async function fetchHeliusDasSingleAsset(
  rpcUrl: string,
  mint: string
): Promise<DasAssetSummary | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'das-single',
        method: 'getAsset',
        params: { id: mint },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(4_500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: unknown };
    return parseDasAsset(json.result);
  } catch {
    return null;
  }
}

async function fetchDexScreenerBatch(
  mints: string[]
): Promise<Map<string, DexScreenerEnrichment>> {
  const map = new Map<string, DexScreenerEnrichment>();
  if (mints.length === 0) return map;

  const uniqueMints = Array.from(new Set(mints)).slice(0, 30);

  try {
    const res = await fetch(
      `https://api.dexscreener.com/tokens/v1/solana/${uniqueMints.join(',')}`,
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(3_000),
      }
    );
    if (!res.ok) return map;

    const pairs = (await res.json()) as DexScreenerPair[];
    if (!Array.isArray(pairs)) return map;

    const bestByMint = new Map<string, { score: number; pair: DexScreenerPair }>();
    for (const pair of pairs) {
      const addr = pair.baseToken?.address;
      if (!addr) continue;
      const vol = Number(pair.volume?.h24 ?? 0);
      const liq = Number(pair.liquidity?.usd ?? 0);
      const score = vol * 10 + liq;
      const prev = bestByMint.get(addr);
      if (!prev || score > prev.score) {
        bestByMint.set(addr, { score, pair });
      }
    }

    for (const [mint, { pair }] of bestByMint.entries()) {
      const priceNum = Number(pair.priceUsd ?? 0);
      const mcNum = Number(pair.marketCap ?? pair.fdv ?? 0);
      const vol24 = Number(pair.volume?.h24 ?? 0);
      const chg24 = Number(pair.priceChange?.h24 ?? 0);
      const buys = Number(pair.txns?.h24?.buys ?? 0);
      const sells = Number(pair.txns?.h24?.sells ?? 0);

      const socials: TokenSocials = {};
      if (pair.info?.websites?.[0]?.url) {
        socials.website = pair.info.websites[0].url;
      }
      for (const s of pair.info?.socials ?? []) {
        const type = (s.type ?? '').toLowerCase();
        if (type === 'twitter' && s.url) socials.twitter = s.url;
        if (type === 'telegram' && s.url) socials.telegram = s.url;
        if (type === 'github' && s.url) socials.github = s.url;
      }

      map.set(mint, {
        mint,
        name: pair.baseToken?.name?.trim() || undefined,
        symbol:
          pair.baseToken?.symbol?.trim().replace(/^\$/, '') || undefined,
        priceUsd: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : undefined,
        marketCapUsd: Number.isFinite(mcNum) && mcNum > 0 ? mcNum : undefined,
        volume24hUsd: Number.isFinite(vol24) && vol24 >= 0 ? vol24 : undefined,
        change24hPct: Number.isFinite(chg24) ? chg24 : undefined,
        txns24h:
          Number.isFinite(buys + sells) && buys + sells >= 0
            ? buys + sells
            : undefined,
        imageUrl: sanitizeImageUrl(pair.info?.imageUrl) || undefined,
        pairCreatedAt:
          typeof pair.pairCreatedAt === 'number' && pair.pairCreatedAt > 0
            ? pair.pairCreatedAt
            : undefined,
        socials: Object.keys(socials).length > 0 ? socials : undefined,
      });
    }
  } catch {
    // DexScreener timeout or unavailable — gracefully rely on on-chain DBC math
  }

  return map;
}

type DecodedPool = NonNullable<
  Awaited<ReturnType<DynamicBondingCurveClient['state']['getPool']>>
>;
type DecodedPoolConfig = NonNullable<
  Awaited<ReturnType<DynamicBondingCurveClient['state']['getPoolConfig']>>
>;

interface HydratePoolCandidate {
  poolAddress: PublicKey;
  pool: DecodedPool;
  lastActivityMs?: number;
}

function safeNumber(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

function inferProfileId(graduationMcUsd: number): LaunchProfileId {
  if (graduationMcUsd >= 150_000) return 'bluechip';
  if (graduationMcUsd >= 90_000) return 'growth';
  return 'memecoin';
}

function inferFeeSink(config: DecodedPoolConfig): FeeSinkModel {
  if (config.migratedCollectFeeMode === 2) return 'liquidity_pool';
  if ((config.creatorTradingFeePercentage ?? 0) === 0) return 'none';
  return 'dev';
}

async function hydrateDbcPoolsToRecords(
  candidates: HydratePoolCandidate[],
  network: SolanaNetwork,
  solPriceUsd: number,
  client: DynamicBondingCurveClient,
  rpcUrl: string,
  useSingleDas = false,
  onlySupportedQuotes = false
): Promise<PrintrTokenRecord[]> {
  if (candidates.length === 0) return [];

  // Deduplicate by baseMint preserving order
  const seenMints = new Set<string>();
  const uniqueCandidates: HydratePoolCandidate[] = [];
  for (const item of candidates) {
    const mint = item.pool.poolState.baseMint.toBase58();
    if (!seenMints.has(mint)) {
      seenMints.add(mint);
      uniqueCandidates.push(item);
    }
  }

  const uniqueConfigKeys = Array.from(
    new Set(uniqueCandidates.map((c) => c.pool.poolState.config.toBase58()))
  );
  const baseMints = uniqueCandidates.map((c) =>
    c.pool.poolState.baseMint.toBase58()
  );

  // Batch fetch unique PoolConfigs, Helius DAS metadata, DexScreener (mainnet), and per-pool progress/fee metrics in parallel
  const [configEntries, dasMap, dexMap, poolExtras] = await Promise.all([
    Promise.all(
      uniqueConfigKeys.map(async (cfgKey) => {
        const cfg = await client.state
          .getPoolConfig(new PublicKey(cfgKey))
          .catch(() => null);
        return [cfgKey, cfg] as const;
      })
    ),
    useSingleDas && baseMints.length === 1
      ? fetchHeliusDasSingleAsset(rpcUrl, baseMints[0]).then((asset) => {
          const m = new Map<string, DasAssetSummary>();
          if (asset) m.set(asset.mint, asset);
          return m;
        })
      : fetchHeliusDasAssetsBatch(rpcUrl, baseMints),
    network === 'mainnet-beta'
      ? fetchDexScreenerBatch(baseMints)
      : Promise.resolve(new Map<string, DexScreenerEnrichment>()),
    Promise.all(
      uniqueCandidates.map(async (c) => {
        const [progressRatio, feeMetrics] = await Promise.all([
          client.state
            .getPoolQuoteTokenCurveProgress(c.poolAddress)
            .catch(() => null),
          client.state.getPoolFeeMetrics(c.poolAddress).catch(() => null),
        ]);
        return {
          poolKey: c.poolAddress.toBase58(),
          progressRatio,
          feeMetrics,
        };
      })
    ),
  ]);

  const configMap = new Map<string, DecodedPoolConfig>();
  for (const [k, v] of configEntries) {
    if (v) configMap.set(k, v);
  }
  const extrasMap = new Map(poolExtras.map((e) => [e.poolKey, e]));

  const usdcMintStr = USDC_MINTS[network].toBase58();
  const wsolMintStr = WSOL_MINT.toBase58();
  const records: PrintrTokenRecord[] = [];

  for (const item of uniqueCandidates) {
    const { poolAddress, pool, lastActivityMs } = item;
    const ps = pool.poolState;
    const configKey = ps.config.toBase58();
    const config = configMap.get(configKey);
    if (!config) continue;

    const baseMint = ps.baseMint.toBase58();
    const quoteMint = config.quoteMint.toBase58();
    const isUsdc = quoteMint === usdcMintStr;
    const isWsol = quoteMint === wsolMintStr;
    if (onlySupportedQuotes && !isUsdc && !isWsol) {
      continue;
    }
    const quoteAsset: QuoteAssetSymbol = isUsdc ? 'USDC' : 'SOL';
    const quoteDecimals = getQuoteDecimals(quoteAsset);
    const quoteUsd = quoteAsset === 'USDC' ? 1 : solPriceUsd;

    const das = dasMap.get(baseMint);
    const dex = dexMap.get(baseMint);
    const extras = extrasMap.get(poolAddress.toBase58());

    const tokenDecimal =
      typeof das?.decimals === 'number' && das.decimals >= 0 && das.decimals <= 12
        ? das.decimals
        : config.tokenDecimal || 6;

    const preMigSupply =
      Number(config.preMigrationTokenSupply.toString()) / 10 ** tokenDecimal;
    const totalSupply =
      das?.supply && das.supply > 0
        ? Math.round(das.supply)
        : Number.isFinite(preMigSupply) && preMigSupply > 0
          ? Math.round(preMigSupply)
          : 1_000_000_000;

    let spotPriceInQuote = 0;
    try {
      spotPriceInQuote = safeNumber(
        getPriceFromSqrtPrice(
          ps.sqrtPrice,
          tokenDecimal as Parameters<typeof getPriceFromSqrtPrice>[1],
          quoteDecimals
        ).toNumber(),
        0
      );
    } catch {
      spotPriceInQuote = 0;
    }

    const onChainPriceUsd = safeNumber(spotPriceInQuote * quoteUsd, 0);
    const onChainMarketCapUsd = safeNumber(onChainPriceUsd * totalSupply, 0);

    const priceUsd =
      dex?.priceUsd && dex.priceUsd > 0 ? dex.priceUsd : onChainPriceUsd;
    const priceQuote =
      quoteUsd > 0 && priceUsd > 0
        ? safeNumber(priceUsd / quoteUsd, spotPriceInQuote)
        : spotPriceInQuote;
    const marketCapUsd =
      dex?.marketCapUsd && dex.marketCapUsd > 0
        ? Number(dex.marketCapUsd.toFixed(2))
        : Number(onChainMarketCapUsd.toFixed(2));

    const quoteScale = 10 ** quoteDecimals;
    const quoteReserve = safeNumber(
      Number(ps.quoteReserve.toString()) / quoteScale,
      0
    );
    const migrationQuoteThreshold = safeNumber(
      Number(config.migrationQuoteThreshold.toString()) / quoteScale,
      0
    );

    const isMigrated = ps.isMigrated === 1;
    const computedProgress =
      extras?.progressRatio !== null && extras?.progressRatio !== undefined
        ? extras.progressRatio * 100
        : migrationQuoteThreshold > 0
          ? (quoteReserve / migrationQuoteThreshold) * 100
          : 0;
    const curveProgressPct = isMigrated
      ? 100
      : Math.min(100, Math.max(0, Number(safeNumber(computedProgress, 0).toFixed(2))));

    let dammV2PoolAddress: string | undefined;
    if (isMigrated) {
      const dammConfig =
        DAMM_V2_MIGRATION_FEE_ADDRESS[config.migrationFeeOption] ??
        DAMM_V2_MIGRATION_FEE_ADDRESS[6];
      if (dammConfig) {
        try {
          dammV2PoolAddress = deriveDammV2PoolAddress(
            dammConfig,
            ps.baseMint,
            config.quoteMint
          ).toBase58();
        } catch {
          dammV2PoolAddress = undefined;
        }
      }
    }

    const unclaimedCreatorRaw =
      extras?.feeMetrics?.current.creatorQuoteFee.toString() ??
      ps.creatorQuoteFee.toString();
    const totalTradingRaw =
      extras?.feeMetrics?.total.totalTradingQuoteFee.toString() ??
      ps.metrics.totalTradingQuoteFee.toString();
    const unclaimedCreatorFeeQuote = safeNumber(
      Number(unclaimedCreatorRaw) / quoteScale,
      0
    );
    const totalFeesGeneratedQuote = safeNumber(
      Number(totalTradingRaw) / quoteScale,
      0
    );

    let startingMcUsd = 5_000;
    let graduationMcUsd = 69_000;
    try {
      const startPriceQuote = getPriceFromSqrtPrice(
        config.sqrtStartPrice,
        tokenDecimal as Parameters<typeof getPriceFromSqrtPrice>[1],
        quoteDecimals
      ).toNumber();
      const migPriceQuote = getPriceFromSqrtPrice(
        config.migrationSqrtPrice,
        tokenDecimal as Parameters<typeof getPriceFromSqrtPrice>[1],
        quoteDecimals
      ).toNumber();
      if (Number.isFinite(startPriceQuote) && startPriceQuote > 0) {
        startingMcUsd = Number(
          (startPriceQuote * quoteUsd * totalSupply).toFixed(2)
        );
      }
      if (Number.isFinite(migPriceQuote) && migPriceQuote > 0) {
        graduationMcUsd = Number(
          (migPriceQuote * quoteUsd * totalSupply).toFixed(2)
        );
      }
    } catch {
      // Keep default MC bounds
    }

    const cliffFeeNumerator = Number(
      config.poolFees?.baseFee?.cliffFeeNumerator?.toString() ?? '0'
    );
    const cliffFeeBps = Math.max(
      0,
      Math.min(5000, Math.round(cliffFeeNumerator / 100_000))
    );
    const creatorSharePct = config.creatorTradingFeePercentage ?? 0;
    const customCurveBps = Math.min(
      120,
      Math.max(0, Math.round((Math.min(cliffFeeBps, 200) * creatorSharePct) / 100))
    );
    const customPostGradBps = Math.min(
      135,
      Math.max(
        0,
        config.migratedCollectFeeMode === 2
          ? config.migratedCompoundingFeeBps || 75
          : Math.round(((config.migratedPoolFeeBps || 50) * creatorSharePct) / 100)
      )
    );
    const antiSniperEnabled =
      (config.poolFees?.baseFee?.firstFactor ?? 0) > 0 && cliffFeeBps > 200;

    // Estimate createdAt from DexScreener pair timestamp, on-chain activation timestamp, or recent tx blockTime
    const activationNum = Number(ps.activationPoint.toString());
    const activationMs =
      config.activationType === 1 && activationNum > 1_700_000_000
        ? activationNum * 1000
        : undefined;
    const createdAt =
      dex?.pairCreatedAt ?? activationMs ?? lastActivityMs ?? Date.now();

    const shortLabel = `${baseMint.slice(0, 4)}...${baseMint.slice(-4)}`;
    const name = (das?.name || dex?.name || `Token ${shortLabel}`).slice(0, 48);
    const symbol = (
      das?.symbol ||
      dex?.symbol ||
      baseMint.slice(0, 5).toUpperCase()
    )
      .replace(/^\$/, '')
      .slice(0, 14);
    const description =
      das?.description ||
      `Live Meteora Dynamic Bonding Curve token on Solana ${network === 'mainnet-beta' ? 'Mainnet' : 'Devnet'}.`;
    const image = das?.image || dex?.imageUrl || '';

    const socials: TokenSocials | undefined =
      dex?.socials || (das?.externalUrl ? { website: das.externalUrl } : undefined);

    // Estimate minimum 24h volume from total on-chain quote fees if DexScreener hasn't indexed a brand-new pool yet
    const estimatedOnChainVolUsd =
      totalFeesGeneratedQuote > 0
        ? Number(((totalFeesGeneratedQuote / 0.01) * quoteUsd).toFixed(2))
        : Number((quoteReserve * quoteUsd).toFixed(2));
    const volume24hUsd =
      dex?.volume24hUsd !== undefined
        ? Number(dex.volume24hUsd.toFixed(2))
        : estimatedOnChainVolUsd;

    const supplyOnCurveRaw =
      Number(config.swapBaseAmount.toString()) / 10 ** tokenDecimal;
    const supplyOnCurvePct =
      totalSupply > 0 && Number.isFinite(supplyOnCurveRaw) && supplyOnCurveRaw > 0
        ? Math.min(99, Math.max(10, Math.round((supplyOnCurveRaw / totalSupply) * 100)))
        : 80;

    records.push({
      mint: baseMint,
      poolAddress: poolAddress.toBase58(),
      configAddress: configKey,
      network,
      name,
      symbol,
      description,
      image,
      metadataUri: das?.metadataUri || '',
      socials,
      creator: ps.creator.toBase58(),
      createdAt,
      profileId: inferProfileId(graduationMcUsd),
      feeSink: inferFeeSink(config),
      quoteAsset,
      totalSupply,
      supplyOnCurvePct,
      startingMcUsd,
      graduationMcUsd,
      fees: {
        platformCurveBps: PLATFORM_CURVE_FEE_BPS,
        meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
        customCurveBps,
        platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
        meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
        customPostGradBps,
        antiSniperEnabled,
        antiSniperStartBps: antiSniperEnabled ? cliffFeeBps : 0,
        antiSniperDurationSec: antiSniperEnabled ? 120 : 0,
      },
      priceUsd: Number(priceUsd.toFixed(10)),
      priceQuote: Number(priceQuote.toFixed(12)),
      marketCapUsd,
      volume24hUsd,
      txns24h: dex?.txns24h ?? (ps.hasSwap ? 1 : 0),
      holdersCount: 0,
      change24hPct: Number((dex?.change24hPct ?? 0).toFixed(2)),
      quoteReserve: Number(quoteReserve.toFixed(4)),
      migrationQuoteThreshold: Number(migrationQuoteThreshold.toFixed(4)),
      curveProgressPct,
      isMigrated,
      dammV2PoolAddress,
      unclaimedCreatorFeeQuote: Number(unclaimedCreatorFeeQuote.toFixed(6)),
      totalFeesGeneratedQuote: Number(totalFeesGeneratedQuote.toFixed(6)),
      stakedSupplyPct: 0,
      totalBurnedTokens: 0,
      antiVampActive: volume24hUsd >= 100_000,
      isDemo: false,
      isOnChain: true,
    });
  }

  return records;
}

function extractTxAccountKeys(tx: VersionedTransactionResponse): string[] {
  const keys: string[] = [];
  const msg = tx.transaction.message as unknown as {
    staticAccountKeys?: PublicKey[];
    accountKeys?: PublicKey[];
  };

  if (Array.isArray(msg.staticAccountKeys)) {
    for (const k of msg.staticAccountKeys) {
      keys.push(k.toBase58());
    }
  } else if (Array.isArray(msg.accountKeys)) {
    for (const k of msg.accountKeys) {
      keys.push(k.toBase58());
    }
  }

  const loaded = tx.meta?.loadedAddresses;
  if (loaded) {
    for (const k of loaded.writable ?? []) {
      keys.push(k.toBase58());
    }
    for (const k of loaded.readonly ?? []) {
      keys.push(k.toBase58());
    }
  }

  return keys;
}

/**
 * Discovers real live Meteora DBC pools on-chain using Helius RPC + Helius DAS + DexScreener.
 * Cached per-network in memory for 25s.
 */
export async function discoverLiveMeteoraPools(
  network: SolanaNetwork,
  solPriceUsd: number,
  limit = 18
): Promise<PrintrTokenRecord[]> {
  const safeLimit = Math.max(1, Math.min(30, limit));
  const cache = getDiscoveryCache();
  const cached = cache[network];
  const now = Date.now();

  if (cached && now - cached.fetchedAt < DISCOVERY_CACHE_TTL_MS) {
    return cached.tokens.slice(0, safeLimit);
  }

  const inFlight = getDiscoveryInFlight();
  if (inFlight[network]) {
    const tokens = await inFlight[network]!;
    return tokens.slice(0, safeLimit);
  }

  const fetchLimit = Math.max(safeLimit, 18);

  const runPromise = (async (): Promise<PrintrTokenRecord[]> => {
    try {
      const { connection, rpcUrl } = createServerConnection(network);
      const client = createDbcClient(connection);

      // 1. Fetch recent DBC program signatures & evenly sample up to 45 non-errored transactions
      // across a wider window so the feed captures many distinct pools rather than one hot pool.
      const sigInfos = await connection.getSignaturesForAddress(
        DBC_PROGRAM_ID,
        { limit: 200 },
        'confirmed'
      );
      const nonErrSigs = sigInfos.filter((s) => !s.err);
      const step = Math.max(1, Math.floor(nonErrSigs.length / 45));
      const validSigInfos = nonErrSigs
        .filter((_, idx) => idx % step === 0)
        .slice(0, 45);
      if (validSigInfos.length === 0) {
        cache[network] = { tokens: [], fetchedAt: Date.now() };
        return [];
      }

      const sigs = validSigInfos.map((s) => s.signature);
      const txs = await connection.getTransactions(sigs, {
        maxSupportedTransactionVersion: 1,
        commitment: 'confirmed',
      });

      // 2. Collect unique candidate account keys across all recent DBC transactions
      const keyLastSeenMs = new Map<string, number>();
      for (let i = 0; i < txs.length; i++) {
        const tx = txs[i];
        if (!tx || tx.meta?.err) continue;
        const blockTimeMs =
          typeof tx.blockTime === 'number' && tx.blockTime > 0
            ? tx.blockTime * 1000
            : (validSigInfos[i]?.blockTime ?? Math.floor(Date.now() / 1000)) *
              1000;

        for (const key of extractTxAccountKeys(tx)) {
          if (EXCLUDED_ACCOUNT_KEYS.has(key)) continue;
          if (!keyLastSeenMs.has(key)) {
            keyLastSeenMs.set(key, blockTimeMs);
          }
        }
      }

      const candidateKeys = Array.from(keyLastSeenMs.keys()).slice(0, 260);
      if (candidateKeys.length === 0) {
        cache[network] = { tokens: [], fetchedAt: Date.now() };
        return [];
      }

      // Batch getMultipleAccountsInfo (max 100 per Solana RPC call)
      const chunks: PublicKey[][] = [];
      for (let i = 0; i < candidateKeys.length; i += 100) {
        chunks.push(
          candidateKeys.slice(i, i + 100).map((k) => new PublicKey(k))
        );
      }

      const chunkInfos = await Promise.all(
        chunks.map((chunk) =>
          connection.getMultipleAccountsInfo(chunk, 'confirmed')
        )
      );

      // Filter to DBC-owned VirtualPool accounts (data.length >= 420; VirtualPool is ~424 bytes while PoolConfig is ~1048 bytes)
      const primaryPoolPubkeys: PublicKey[] = [];
      const secondaryPoolPubkeys: PublicKey[] = [];

      for (let c = 0; c < chunks.length; c++) {
        const pubkeys = chunks[c];
        const infos = chunkInfos[c];
        for (let i = 0; i < pubkeys.length; i++) {
          const info = infos[i];
          if (!info) continue;
          if (!info.owner.equals(DBC_PROGRAM_ID)) continue;
          if (info.data.length >= 420 && info.data.length <= 750) {
            primaryPoolPubkeys.push(pubkeys[i]);
          } else if (info.data.length > 750) {
            secondaryPoolPubkeys.push(pubkeys[i]);
          }
        }
      }

      const orderedPoolCandidates = [
        ...primaryPoolPubkeys,
        ...secondaryPoolPubkeys,
      ].slice(0, fetchLimit + 10);

      // 3. Decode up to fetchLimit unique VirtualPool accounts via client.state.getPool
      const decodedResults = await Promise.all(
        orderedPoolCandidates.map(async (pk) => {
          const pool = await client.state.getPool(pk).catch(() => null);
          return pool ? { poolAddress: pk, pool } : null;
        })
      );

      const validPools: HydratePoolCandidate[] = [];
      const seenBaseMints = new Set<string>();
      for (const entry of decodedResults) {
        if (!entry) continue;
        const mint = entry.pool.poolState.baseMint.toBase58();
        if (seenBaseMints.has(mint)) continue;
        seenBaseMints.add(mint);
        validPools.push({
          poolAddress: entry.poolAddress,
          pool: entry.pool,
          lastActivityMs: keyLastSeenMs.get(entry.poolAddress.toBase58()),
        });
        if (validPools.length >= fetchLimit) break;
      }

      // 4-6. Hydrate with PoolConfig + Progress + FeeMetrics + Helius DAS + DexScreener
      const hydrated = await hydrateDbcPoolsToRecords(
        validPools,
        network,
        solPriceUsd,
        client,
        rpcUrl,
        false,
        true
      );

      cache[network] = {
        tokens: hydrated,
        fetchedAt: Date.now(),
      };
      return hydrated;
    } catch (err) {
      console.warn(
        `[printr/live-discovery] discoverLiveMeteoraPools(${network}) failed:`,
        err instanceof Error ? err.message : 'Unknown error'
      );
      return cache[network]?.tokens ?? [];
    } finally {
      delete inFlight[network];
    }
  })();

  inFlight[network] = runPromise;
  const tokens = await runPromise;
  return tokens.slice(0, safeLimit);
}

/**
 * Resolves ANY live Meteora DBC token on-chain by its base mint OR DBC pool address.
 */
export async function fetchSingleOnChainPoolByMintOrPool(
  mintOrPool: string,
  network: SolanaNetwork,
  solPriceUsd: number
): Promise<PrintrTokenRecord | null> {
  const pk = parsePublicKey(mintOrPool);
  if (!pk) return null;

  try {
    const { connection, rpcUrl } = createServerConnection(network);
    const client = createDbcClient(connection);

    let candidate: HydratePoolCandidate | null = null;

    const byMint = await client.state.getPoolByBaseMint(pk).catch(() => null);
    if (byMint) {
      candidate = {
        poolAddress: byMint.publicKey,
        pool: byMint.account,
      };
    } else {
      const byPool = await client.state.getPool(pk).catch(() => null);
      if (byPool) {
        candidate = {
          poolAddress: pk,
          pool: byPool,
        };
      }
    }

    if (!candidate) return null;

    const hydrated = await hydrateDbcPoolsToRecords(
      [candidate],
      network,
      solPriceUsd,
      client,
      rpcUrl,
      true
    );
    return hydrated[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Fetches real top-20 on-chain SPL token holders via Helius getTokenLargestAccounts
 * and resolves token-account owners in a single batched RPC call.
 */
export async function fetchOnChainHolders(
  mint: string,
  network: SolanaNetwork,
  totalSupply: number,
  poolAddress?: string,
  creator?: string
): Promise<OnChainHolderRecord[]> {
  const mintPk = parsePublicKey(mint);
  if (!mintPk) return [];

  try {
    const { connection } = createServerConnection(network);

    const [largestRes, supplyRes] = await Promise.all([
      connection.getTokenLargestAccounts(mintPk, 'confirmed'),
      totalSupply <= 0
        ? connection.getTokenSupply(mintPk, 'confirmed').catch(() => null)
        : Promise.resolve(null),
    ]);

    const effectiveSupply =
      totalSupply > 0
        ? totalSupply
        : Number(supplyRes?.value.uiAmount ?? 0);

    const accounts = (largestRes.value ?? [])
      .filter((acc) => {
        const ui = Number(acc.uiAmount ?? 0);
        return Number.isFinite(ui) && ui > 0;
      })
      .slice(0, 20);

    if (accounts.length === 0) return [];

    // Resolve SPL Token / Token-2022 account owner pubkeys (always bytes 32..64 of token account data)
    const tokenAccInfos = await connection
      .getMultipleAccountsInfo(
        accounts.map((a) => a.address),
        'confirmed'
      )
      .catch(() => accounts.map(() => null));

    const holders: OnChainHolderRecord[] = [];
    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      const info = tokenAccInfos[i];
      let ownerAddr = acc.address.toBase58();
      if (info && info.data.length >= 64) {
        try {
          ownerAddr = new PublicKey(info.data.subarray(32, 64)).toBase58();
        } catch {
          ownerAddr = acc.address.toBase58();
        }
      }

      const amount = Number(acc.uiAmount ?? 0);
      const pct =
        effectiveSupply > 0
          ? Number(((amount / effectiveSupply) * 100).toFixed(2))
          : 0;

      let tag: 'pool' | 'creator' | 'holder' = 'holder';
      if (
        ownerAddr === DBC_POOL_AUTHORITY ||
        (poolAddress &&
          (ownerAddr === poolAddress || acc.address.toBase58() === poolAddress))
      ) {
        tag = 'pool';
      } else if (creator && ownerAddr === creator) {
        tag = 'creator';
      }

      holders.push({
        address: ownerAddr,
        amount: Number(amount.toFixed(4)),
        pct,
        tag,
      });
    }

    return holders.sort((a, b) => b.amount - a.amount);
  } catch {
    return [];
  }
}

function parseTradeFromTransaction(
  tx: ParsedTransactionWithMeta,
  signature: string,
  baseMint: string,
  quoteMint: string,
  quoteAsset: QuoteAssetSymbol,
  solPriceUsd: number
): TokenTradeRecord | null {
  if (!tx.meta || tx.meta.err) return null;

  const accountKeys = tx.transaction.message.accountKeys ?? [];
  const signerKey = accountKeys.find((k) => k.signer)?.pubkey?.toBase58();
  if (!signerKey) return null;

  // Map pre/post SPL token balances by (owner, mint)
  const basePreByOwner = new Map<string, number>();
  const basePostByOwner = new Map<string, number>();
  const quotePreByOwner = new Map<string, number>();
  const quotePostByOwner = new Map<string, number>();

  for (const b of tx.meta.preTokenBalances ?? []) {
    const owner = b.owner;
    if (!owner) continue;
    const amt = Number(b.uiTokenAmount?.uiAmountString ?? b.uiTokenAmount?.uiAmount ?? 0);
    if (!Number.isFinite(amt)) continue;
    if (b.mint === baseMint) {
      basePreByOwner.set(owner, (basePreByOwner.get(owner) ?? 0) + amt);
    } else if (b.mint === quoteMint) {
      quotePreByOwner.set(owner, (quotePreByOwner.get(owner) ?? 0) + amt);
    }
  }

  for (const b of tx.meta.postTokenBalances ?? []) {
    const owner = b.owner;
    if (!owner) continue;
    const amt = Number(b.uiTokenAmount?.uiAmountString ?? b.uiTokenAmount?.uiAmount ?? 0);
    if (!Number.isFinite(amt)) continue;
    if (b.mint === baseMint) {
      basePostByOwner.set(owner, (basePostByOwner.get(owner) ?? 0) + amt);
    } else if (b.mint === quoteMint) {
      quotePostByOwner.set(owner, (quotePostByOwner.get(owner) ?? 0) + amt);
    }
  }

  // Find the trader with the largest non-pool-authority baseMint balance delta
  const allBaseOwners = new Set([
    ...basePreByOwner.keys(),
    ...basePostByOwner.keys(),
  ]);
  let bestTrader = signerKey;
  let bestBaseDelta = 0;

  for (const owner of allBaseOwners) {
    if (owner === DBC_POOL_AUTHORITY) continue;
    const delta =
      (basePostByOwner.get(owner) ?? 0) - (basePreByOwner.get(owner) ?? 0);
    if (Math.abs(delta) > Math.abs(bestBaseDelta)) {
      bestBaseDelta = delta;
      bestTrader = owner;
    }
  }

  if (Math.abs(bestBaseDelta) <= 0) return null;

  const side: 'buy' | 'sell' = bestBaseDelta > 0 ? 'buy' : 'sell';
  const amountToken = Math.abs(bestBaseDelta);

  // Measure quote asset delta: prefer DBC pool authority quote vault delta (exact swap amount, no ATA rent noise)
  let amountQuote = 0;
  const poolQuoteDelta =
    (quotePostByOwner.get(DBC_POOL_AUTHORITY) ?? 0) -
    (quotePreByOwner.get(DBC_POOL_AUTHORITY) ?? 0);
  if (Math.abs(poolQuoteDelta) > 0) {
    amountQuote = Math.abs(poolQuoteDelta);
  } else {
    const traderQuoteDelta =
      (quotePostByOwner.get(bestTrader) ?? 0) -
      (quotePreByOwner.get(bestTrader) ?? 0);
    if (Math.abs(traderQuoteDelta) > 0) {
      amountQuote = Math.abs(traderQuoteDelta);
    } else if (quoteAsset === 'SOL') {
      // Fall back to signer native lamport delta adjusted for tx fee
      const signerIdx = accountKeys.findIndex(
        (k) => k.pubkey?.toBase58() === signerKey
      );
      if (signerIdx >= 0) {
        const preLamports = tx.meta.preBalances?.[signerIdx] ?? 0;
        const postLamports = tx.meta.postBalances?.[signerIdx] ?? 0;
        const feeLamports = tx.meta.fee ?? 0;
        const netLamports = Math.abs(postLamports - preLamports + feeLamports);
        amountQuote = netLamports / 1e9;
      }
    }
  }

  if (!Number.isFinite(amountQuote) || amountQuote <= 0) return null;

  const quoteUsd = quoteAsset === 'USDC' ? 1 : solPriceUsd;
  const usdValue = Number((amountQuote * quoteUsd).toFixed(2));
  const priceUsd =
    amountToken > 0 ? Number((usdValue / amountToken).toFixed(10)) : 0;

  return {
    id: `oc-${signature.slice(0, 12)}`,
    mint: baseMint,
    side,
    amountQuote: Number(amountQuote.toFixed(6)),
    amountToken: Number(amountToken.toFixed(2)),
    priceUsd,
    usdValue,
    trader: bestTrader,
    timestamp: (tx.blockTime ?? Math.floor(Date.now() / 1000)) * 1000,
    signature,
    feeQuote: Number((amountQuote * 0.01).toFixed(6)),
  };
}

/**
 * Fetches real on-chain recent BUY/SELL trades for a Meteora DBC pool via Helius RPC.
 */
export async function fetchOnChainRecentTrades(
  poolAddress: string,
  baseMint: string,
  network: SolanaNetwork,
  solPriceUsd: number,
  quoteAsset: QuoteAssetSymbol
): Promise<TokenTradeRecord[]> {
  const poolPk = parsePublicKey(poolAddress);
  if (!poolPk) return [];

  try {
    const { connection } = createServerConnection(network);
    const sigInfos = await connection.getSignaturesForAddress(
      poolPk,
      { limit: 15 },
      'confirmed'
    );
    const validSigs = sigInfos
      .filter((s) => !s.err)
      .map((s) => s.signature)
      .slice(0, 15);
    if (validSigs.length === 0) return [];

    const parsedTxs = await connection.getParsedTransactions(validSigs, {
      maxSupportedTransactionVersion: 1,
      commitment: 'confirmed',
    });

    const quoteMint =
      quoteAsset === 'USDC'
        ? USDC_MINTS[network].toBase58()
        : WSOL_MINT.toBase58();

    const trades: TokenTradeRecord[] = [];
    for (let i = 0; i < parsedTxs.length; i++) {
      const tx = parsedTxs[i];
      if (!tx) continue;
      const trade = parseTradeFromTransaction(
        tx,
        validSigs[i],
        baseMint,
        quoteMint,
        quoteAsset,
        solPriceUsd
      );
      if (trade) {
        trades.push(trade);
      }
    }

    return trades.sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

/**
 * Fetches all real on-chain Meteora DBC pools created by a specific Solana wallet.
 */
export async function fetchOnChainCreatorPools(
  creatorAddress: string,
  network: SolanaNetwork,
  solPriceUsd: number
): Promise<PrintrTokenRecord[]> {
  const creatorPk = parsePublicKey(creatorAddress);
  if (!creatorPk) return [];

  try {
    const { connection, rpcUrl } = createServerConnection(network);
    const client = createDbcClient(connection);
    const rawPools = await client.state.getPoolsByCreator(creatorPk);
    if (!rawPools || rawPools.length === 0) return [];

    const candidates: HydratePoolCandidate[] = rawPools
      .slice(0, 24)
      .map((p) => ({
        poolAddress: p.publicKey,
        pool: p.account,
      }));

    return await hydrateDbcPoolsToRecords(
      candidates,
      network,
      solPriceUsd,
      client,
      rpcUrl,
      false
    );
  } catch {
    return [];
  }
}
