import { NextRequest, NextResponse } from 'next/server';
import {
  checkAntiVampLockAsync,
  getPrintrDbAsync,
  registerNewPoolAsync,
  savePrintrDbAsync,
  type RegisterNewPoolInput,
} from '@/lib/store/registry';
import { getQuoteDecimals } from '@/lib/solana/constants';
import { createRpcConnection } from '@/lib/solana/dbc-client';
import { fetchPoolLiveState } from '@/lib/solana/fees';
import { fetchSingleOnChainPoolByMintOrPool } from '@/lib/solana/live-discovery';
import {
  fetchOnChainPrintrLaunches,
  getPrintrProgramId,
  type DecodedLaunchRecord,
} from '@/lib/solana/printr-protocol';
import { getLiveSolPrice } from '@/lib/solana/sol-price';
import type {
  FeeSinkModel,
  LaunchProfileId,
  PrintrTokenRecord,
  SolanaNetwork,
} from '@/types/printr';

export const dynamic = 'force-dynamic';

async function hydrateOnChainToken(
  token: PrintrTokenRecord,
  solPriceUsd: number
): Promise<boolean> {
  if (!token.isOnChain || !token.poolAddress) return false;
  try {
    const conn = createRpcConnection(token.network);
    const quoteDecimals = getQuoteDecimals(token.quoteAsset);
    const live = await Promise.race([
      fetchPoolLiveState(conn, token.poolAddress, quoteDecimals),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    if (!live) return false;

    const quoteUsd = token.quoteAsset === 'USDC' ? 1 : solPriceUsd;
    token.priceQuote = live.spotPriceInQuote;
    token.priceUsd = Number((live.spotPriceInQuote * quoteUsd).toFixed(10));
    token.marketCapUsd = Number((token.priceUsd * token.totalSupply).toFixed(2));
    token.quoteReserve = live.quoteReserve;
    token.migrationQuoteThreshold = live.migrationQuoteThreshold;
    token.curveProgressPct = live.curveProgressPct;
    token.isMigrated = live.isMigrated;
    if (live.dammV2PoolAddress) {
      token.dammV2PoolAddress = live.dammV2PoolAddress;
    }
    token.unclaimedCreatorFeeQuote = live.unclaimedCreatorQuoteFee;
    token.totalFeesGeneratedQuote = live.totalTradingQuoteFee;
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  const rawNetwork = params.get('network');
  const networkParam: SolanaNetwork | 'all' =
    rawNetwork === 'devnet'
      ? 'devnet'
      : rawNetwork === 'all'
        ? 'all'
        : 'mainnet-beta';
  const targetNetwork: SolanaNetwork =
    networkParam === 'devnet' ? 'devnet' : 'mainnet-beta';

  const search = (params.get('search') ?? '').trim().toLowerCase();
  const feeSink = params.get('feeSink') as FeeSinkModel | 'all' | null;
  const profile = params.get('profile') as LaunchProfileId | 'all' | null;
  const status = params.get('status') as 'new' | 'almost' | 'graduated' | 'all' | null;
  const sort = params.get('sort') ?? 'trending';
  const order = params.get('order') === 'asc' ? 'asc' : 'desc';
  const creator = (params.get('creator') ?? '').trim();
  const hydrate = params.get('hydrate') === 'true' || params.get('hydrate') === '1';
  const solPriceParam = Number(params.get('solPriceUsd') ?? '0');

  const [db, liveSolPrice] = await Promise.all([
    getPrintrDbAsync(),
    Number.isFinite(solPriceParam) && solPriceParam > 1
      ? Promise.resolve({ solPriceUsd: solPriceParam })
      : getLiveSolPrice(),
  ]);
  const solPriceUsd = liveSolPrice.solPriceUsd;

  // Live-hydrate Printr-launched on-chain pools from Helius RPC
  const printrNetworkTokens = db.tokens.filter(
    (t) =>
      !t.isDemo &&
      t.isOnChain &&
      (networkParam === 'all' || t.network === targetNetwork)
  );

  let dbMutated = false;

  if (printrNetworkTokens.length > 0) {
    const toHydrate = printrNetworkTokens.slice(0, hydrate ? 16 : 8);
    const results = await Promise.all(
      toHydrate.map((t) => hydrateOnChainToken(t, solPriceUsd))
    );
    if (results.some(Boolean)) {
      dbMutated = true;
    }
  }

  // Merge any on-chain printr-protocol LaunchRecord pools not yet in Neon Postgres
  const discoveredOnChainTokens: PrintrTokenRecord[] = [];
  const protocolProgramId = getPrintrProgramId(targetNetwork);
  if (protocolProgramId) {
    try {
      const conn = createRpcConnection(targetNetwork);
      const onChainLaunches = await Promise.race([
        fetchOnChainPrintrLaunches(conn, protocolProgramId),
        new Promise<DecodedLaunchRecord[]>((resolve) =>
          setTimeout(() => resolve([]), 3_000)
        ),
      ]);

      if (onChainLaunches.length > 0) {
        const knownMints = new Set(
          printrNetworkTokens.map((t) => t.mint.toLowerCase())
        );
        const knownPools = new Set(
          printrNetworkTokens.map((t) => t.poolAddress.toLowerCase())
        );
        const existingDbMints = new Set(
          db.tokens.map((t) => t.mint.toLowerCase())
        );

        const missingLaunches = onChainLaunches
          .filter(
            (rec) =>
              !knownMints.has(rec.baseMint.toLowerCase()) &&
              !knownPools.has(rec.dbcPool.toLowerCase())
          )
          .slice(0, 12);

        if (missingLaunches.length > 0) {
          const hydratedList = await Promise.all(
            missingLaunches.map(async (rec) => {
              try {
                const hydrated = await Promise.race([
                  fetchSingleOnChainPoolByMintOrPool(
                    rec.baseMint,
                    targetNetwork,
                    solPriceUsd
                  ),
                  new Promise<null>((resolve) =>
                    setTimeout(() => resolve(null), 3_500)
                  ),
                ]);
                if (!hydrated) return null;

                const createdAtMs =
                  rec.createdAt > 1_000_000_000_000
                    ? rec.createdAt
                    : rec.createdAt > 0
                      ? rec.createdAt * 1000
                      : hydrated.createdAt;

                const merged: PrintrTokenRecord = {
                  ...hydrated,
                  mint: rec.baseMint,
                  poolAddress: rec.dbcPool || hydrated.poolAddress,
                  configAddress: rec.dbcConfig || hydrated.configAddress,
                  creator: rec.creator || hydrated.creator,
                  feeSink: rec.feeSink,
                  profileId: rec.profileId,
                  createdAt: createdAtMs,
                  isMigrated: rec.graduated || hydrated.isMigrated,
                  dammV2PoolAddress: rec.dexPool || hydrated.dammV2PoolAddress,
                  totalBurnedTokens: Math.max(
                    hydrated.totalBurnedTokens,
                    rec.totalTokensBurned / 1_000_000
                  ),
                  isDemo: false,
                  isOnChain: true,
                };
                return merged;
              } catch {
                return null;
              }
            })
          );

          for (const token of hydratedList) {
            if (!token) continue;
            discoveredOnChainTokens.push(token);
            if (!existingDbMints.has(token.mint.toLowerCase())) {
              db.tokens.unshift(token);
              existingDbMints.add(token.mint.toLowerCase());
              dbMutated = true;
            }
          }
        }
      }
    } catch {
      // Gracefully fall back to Neon DB tokens if on-chain program query fails
    }
  }

  if (dbMutated) {
    await savePrintrDbAsync(db);
  }

  const allRealTokens = [...printrNetworkTokens, ...discoveredOnChainTokens].map(
    (t) => ({
      ...t,
      isDemo: false,
      isOnChain: true,
    })
  );

  let tokens = [...allRealTokens];

  if (creator) {
    tokens = tokens.filter(
      (t) => t.creator.toLowerCase() === creator.toLowerCase()
    );
  }

  if (search) {
    tokens = tokens.filter(
      (t) =>
        t.name.toLowerCase().includes(search) ||
        t.symbol.toLowerCase().includes(search) ||
        t.mint.toLowerCase().includes(search) ||
        t.poolAddress.toLowerCase().includes(search) ||
        t.description.toLowerCase().includes(search)
    );
  }

  if (feeSink && feeSink !== 'all') {
    tokens = tokens.filter((t) => t.feeSink === feeSink);
  }

  if (profile && profile !== 'all') {
    tokens = tokens.filter((t) => t.profileId === profile);
  }

  if (status && status !== 'all') {
    if (status === 'graduated') {
      tokens = tokens.filter((t) => t.isMigrated || t.curveProgressPct >= 100);
    } else if (status === 'almost') {
      tokens = tokens.filter(
        (t) => !t.isMigrated && t.curveProgressPct >= 80 && t.curveProgressPct < 100
      );
    } else if (status === 'new') {
      tokens = tokens.filter((t) => !t.isMigrated && t.curveProgressPct < 80);
    }
  }

  const dir = order === 'asc' ? 1 : -1;
  tokens.sort((a, b) => {
    switch (sort) {
      case 'mcap':
        return (a.marketCapUsd - b.marketCapUsd) * dir;
      case 'volume':
        return (a.volume24hUsd - b.volume24hUsd) * dir;
      case 'txns':
        return (a.txns24h - b.txns24h) * dir;
      case 'newest':
        return (a.createdAt - b.createdAt) * dir;
      case 'trending':
      default: {
        const scoreA =
          a.volume24hUsd * 1.2 + a.txns24h * 80 + a.marketCapUsd * 0.35;
        const scoreB =
          b.volume24hUsd * 1.2 + b.txns24h * 80 + b.marketCapUsd * 0.35;
        return (scoreA - scoreB) * dir;
      }
    }
  });

  const stats = {
    totalLaunched: allRealTokens.length,
    onChainLaunched: allRealTokens.length,
    totalVolume24hUsd: Math.round(
      allRealTokens.reduce((acc, t) => acc + t.volume24hUsd, 0)
    ),
    graduatedCount: allRealTokens.filter((t) => t.isMigrated).length,
    activeAntiVampCount: allRealTokens.filter((t) => t.antiVampActive).length,
  };

  return NextResponse.json({
    tokens,
    total: tokens.length,
    stats,
    network: targetNetwork,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RegisterNewPoolInput & {
      imageHash?: string;
    };

    if (!body.mint || !body.poolAddress || !body.name || !body.symbol || !body.creator) {
      return NextResponse.json(
        {
          error:
            'Missing required launch fields (mint, poolAddress, name, symbol, creator).',
        },
        { status: 400 }
      );
    }

    // Enforce 48h Anti-Vamp lock before registering
    const antiVamp = await checkAntiVampLockAsync(body.symbol, body.imageHash);
    if (antiVamp.locked) {
      return NextResponse.json(
        {
          error: `Anti-Vamp Protection: $${antiVamp.lock?.symbol} is locked for 48 hours due to >$100K 24h volume.`,
          lock: antiVamp.lock,
        },
        { status: 409 }
      );
    }

    const token = await registerNewPoolAsync(body);
    return NextResponse.json(
      {
        token,
        pointsAwarded: 500,
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to register pool.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
