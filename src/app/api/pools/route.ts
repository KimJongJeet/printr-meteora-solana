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
  const db = await getPrintrDbAsync();
  const params = request.nextUrl.searchParams;

  const network = params.get('network') as SolanaNetwork | 'all' | null;
  const search = (params.get('search') ?? '').trim().toLowerCase();
  const feeSink = params.get('feeSink') as FeeSinkModel | 'all' | null;
  const profile = params.get('profile') as LaunchProfileId | 'all' | null;
  const status = params.get('status') as 'new' | 'almost' | 'graduated' | 'all' | null;
  const sort = params.get('sort') ?? 'trending';
  const order = params.get('order') === 'asc' ? 'asc' : 'desc';
  const creator = (params.get('creator') ?? '').trim();
  const hydrate = params.get('hydrate') === 'true' || params.get('hydrate') === '1';
  const solPriceParam = Number(params.get('solPriceUsd') ?? '0');
  const solPriceUsd =
    Number.isFinite(solPriceParam) && solPriceParam > 1
      ? solPriceParam
      : (await getLiveSolPrice()).solPriceUsd;

  // Optionally hydrate real on-chain DBC pools via live Solana RPC
  if (hydrate) {
    const onChainPools = db.tokens.filter((t) => t.isOnChain).slice(0, 8);
    if (onChainPools.length > 0) {
      const results = await Promise.all(
        onChainPools.map((t) => hydrateOnChainToken(t, solPriceUsd))
      );
      if (results.some(Boolean)) {
        await savePrintrDbAsync(db);
      }
    }
  }

  let tokens = db.tokens.map((t) => {
    if (t.isDemo && t.quoteAsset === 'SOL' && solPriceUsd > 1) {
      return {
        ...t,
        priceQuote: Number((t.priceUsd / solPriceUsd).toPrecision(6)),
      };
    }
    return t;
  });

  // Network filter: real on-chain pools match their exact network; showcase demo tokens remain visible on both networks
  if (network && network !== 'all') {
    tokens = tokens.filter((t) => t.isDemo || t.network === network);
  }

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
        // Real newly-launched tokens + high volume/txns score float up naturally
        const scoreA =
          a.volume24hUsd * 1.2 +
          a.txns24h * 80 +
          a.marketCapUsd * 0.35 +
          (a.isOnChain ? 50_000 : 0);
        const scoreB =
          b.volume24hUsd * 1.2 +
          b.txns24h * 80 +
          b.marketCapUsd * 0.35 +
          (b.isOnChain ? 50_000 : 0);
        return (scoreA - scoreB) * dir;
      }
    }
  });

  const stats = {
    totalLaunched: db.tokens.length,
    onChainLaunched: db.tokens.filter((t) => t.isOnChain).length,
    totalVolume24hUsd: Math.round(
      db.tokens.reduce((acc, t) => acc + t.volume24hUsd, 0)
    ),
    graduatedCount: db.tokens.filter((t) => t.isMigrated).length,
    activeAntiVampCount: db.tokens.filter((t) => t.antiVampActive).length,
  };

  return NextResponse.json({
    tokens,
    total: tokens.length,
    stats,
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
