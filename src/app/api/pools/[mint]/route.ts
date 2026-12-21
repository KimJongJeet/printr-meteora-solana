import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  awardPrintrPoints,
  generateOhlcvForToken,
  getPrintrDbAsync,
  savePrintrDbAsync,
  syncAntiVampLock,
} from '@/lib/store/registry';
import { getQuoteDecimals } from '@/lib/solana/constants';
import { createRpcConnection } from '@/lib/solana/dbc-client';
import { fetchPoolLiveState } from '@/lib/solana/fees';
import {
  fetchOnChainHolders,
  fetchOnChainRecentTrades,
  fetchSingleOnChainPoolByMintOrPool,
  type OnChainHolderRecord,
} from '@/lib/solana/live-discovery';
import { getLiveSolPrice } from '@/lib/solana/sol-price';
import type {
  BuybackBurnRecord,
  PrintrTokenRecord,
  SolanaNetwork,
  TokenCommentRecord,
  TokenTradeRecord,
} from '@/types/printr';

export const dynamic = 'force-dynamic';

function isValidOnChainSignature(sig: unknown): sig is string {
  if (typeof sig !== 'string') return false;
  const trimmed = sig.trim();
  if (trimmed.length < 32 || trimmed.length > 128) return false;
  if (
    trimmed.startsWith('SimTx') ||
    trimmed.startsWith('BurnTx') ||
    trimmed.startsWith('Demo')
  ) {
    return false;
  }
  return /^[1-9A-HJ-NP-Za-km-z]+$/.test(trimmed);
}

function parseNetwork(raw: string | null | undefined): SolanaNetwork {
  return raw === 'devnet' ? 'devnet' : 'mainnet-beta';
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  const { mint } = await context.params;
  const params = request.nextUrl.searchParams;
  const network = parseNetwork(params.get('network'));
  const solPriceParam = Number(params.get('solPriceUsd') ?? '0');

  const [db, liveSol] = await Promise.all([
    getPrintrDbAsync(),
    Number.isFinite(solPriceParam) && solPriceParam > 1
      ? Promise.resolve({ solPriceUsd: solPriceParam })
      : getLiveSolPrice(),
  ]);
  const solPriceUsd = liveSol.solPriceUsd;

  let token: PrintrTokenRecord | undefined = db.tokens.find(
    (t) =>
      !t.isDemo &&
      t.isOnChain &&
      (t.mint === mint ||
        t.poolAddress === mint ||
        t.symbol.toLowerCase() === mint.toLowerCase())
  );

  // If present in Neon, refresh live on-chain DBC pool state
  if (token && token.isOnChain && token.poolAddress) {
    try {
      const conn = createRpcConnection(token.network);
      const quoteDecimals = getQuoteDecimals(token.quoteAsset);
      const live = await Promise.race([
        fetchPoolLiveState(conn, token.poolAddress, quoteDecimals),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);
      if (live) {
        const quoteUsd = token.quoteAsset === 'USDC' ? 1 : solPriceUsd;
        token.priceQuote = live.spotPriceInQuote;
        token.priceUsd = Number((live.spotPriceInQuote * quoteUsd).toFixed(10));
        token.marketCapUsd = Number(
          (token.priceUsd * token.totalSupply).toFixed(2)
        );
        token.quoteReserve = live.quoteReserve;
        token.migrationQuoteThreshold = live.migrationQuoteThreshold;
        token.curveProgressPct = live.curveProgressPct;
        token.isMigrated = live.isMigrated;
        if (live.dammV2PoolAddress) {
          token.dammV2PoolAddress = live.dammV2PoolAddress;
        }
        token.unclaimedCreatorFeeQuote = live.unclaimedCreatorQuoteFee;
        token.totalFeesGeneratedQuote = live.totalTradingQuoteFee;
        await savePrintrDbAsync(db);
      }
    } catch {
      // Serve cached registry metrics gracefully if RPC times out
    }
  } else {
    // Resolve ANY real Meteora DBC pool live on-chain by mint or pool address
    const liveToken = await fetchSingleOnChainPoolByMintOrPool(
      mint,
      network,
      solPriceUsd
    );
    if (liveToken) {
      token = liveToken;
    }
  }

  if (!token) {
    return NextResponse.json(
      { error: 'Meteora DBC token not found on-chain.' },
      { status: 404 }
    );
  }

  // Fetch real on-chain SPL holders + real recent on-chain trades in parallel with safe timeouts
  const [holders, onChainTrades] = await Promise.all([
    Promise.race<OnChainHolderRecord[]>([
      fetchOnChainHolders(
        token.mint,
        token.network,
        token.totalSupply,
        token.poolAddress,
        token.creator
      ).catch(() => []),
      new Promise<OnChainHolderRecord[]>((resolve) =>
        setTimeout(() => resolve([]), 5500)
      ),
    ]),
    Promise.race<TokenTradeRecord[]>([
      fetchOnChainRecentTrades(
        token.poolAddress,
        token.mint,
        token.network,
        solPriceUsd,
        token.quoteAsset
      ).catch(() => []),
      new Promise<TokenTradeRecord[]>((resolve) =>
        setTimeout(() => resolve([]), 5500)
      ),
    ]),
  ]);

  if (holders.length > 0 && token.holdersCount < holders.length) {
    token = {
      ...token,
      holdersCount: Math.max(token.holdersCount, holders.length),
    };
  }

  // Merge on-chain parsed trades + persisted confirmed Printr trades, deduped by signature
  const tradeBySig = new Map<string, TokenTradeRecord>();
  for (const tr of db.trades) {
    if (tr.mint === token.mint) {
      tradeBySig.set(tr.signature, tr);
    }
  }
  for (const tr of onChainTrades) {
    if (!tradeBySig.has(tr.signature)) {
      tradeBySig.set(tr.signature, tr);
    }
  }
  const trades = Array.from(tradeBySig.values())
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 60);

  const burns = db.burns
    .filter((b) => b.mint === token.mint)
    .sort((a, b) => b.timestamp - a.timestamp);

  const comments = db.comments
    .filter((c) => c.mint === token.mint)
    .sort((a, b) => b.timestamp - a.timestamp);

  const stakingPositions = db.stakingPositions
    .filter((s) => s.mint === token.mint && !s.closed)
    .sort((a, b) => b.weightedStake - a.weightedStake);

  const ohlcv = generateOhlcvForToken(token, trades);

  return NextResponse.json({
    token,
    trades,
    burns,
    comments,
    stakingPositions,
    ohlcv,
    holders,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const { mint } = await context.params;
    const body = (await request.json()) as {
      action?: 'trade' | 'burn' | 'comment' | 'graduate';
      network?: SolanaNetwork;
      // trade fields
      side?: 'buy' | 'sell';
      amountQuote?: number;
      amountToken?: number;
      trader?: string;
      signature?: string;
      solPriceUsd?: number;
      // burn fields
      quoteSpent?: number;
      tokensBurned?: number;
      executor?: string;
      // comment fields
      author?: string;
      text?: string;
      // graduate fields
      dammV2PoolAddress?: string;
      payer?: string;
    };

    const network = parseNetwork(
      body.network ?? request.nextUrl.searchParams.get('network')
    );
    const solUsd =
      body.solPriceUsd && body.solPriceUsd > 1
        ? body.solPriceUsd
        : (await getLiveSolPrice()).solPriceUsd;

    const db = await getPrintrDbAsync();
    let token = db.tokens.find(
      (t) => !t.isDemo && (t.mint === mint || t.poolAddress === mint)
    );

    // Allow recording confirmed on-chain trades, burns, graduations, or comments for ANY live Meteora DBC token
    if (!token) {
      const liveToken = await fetchSingleOnChainPoolByMintOrPool(
        mint,
        network,
        solUsd
      );
      if (liveToken) {
        db.tokens.unshift(liveToken);
        token = liveToken;
      }
    }

    if (!token) {
      return NextResponse.json(
        { error: 'Meteora DBC token not found on-chain.' },
        { status: 404 }
      );
    }

    const action = body.action;
    const quoteUsdRate = token.quoteAsset === 'USDC' ? 1 : solUsd;

    if (action === 'trade') {
      if (!isValidOnChainSignature(body.signature)) {
        return NextResponse.json(
          {
            error:
              'A confirmed on-chain Solana transaction signature is required to record a trade.',
          },
          { status: 400 }
        );
      }

      const trader = (body.trader ?? '').trim();
      if (!trader || trader.length < 32) {
        return NextResponse.json(
          { error: 'A valid Solana trader wallet address is required.' },
          { status: 400 }
        );
      }

      // Deduplicate by signature
      const existingTrade = db.trades.find(
        (tr) => tr.signature === body.signature!.trim()
      );
      if (existingTrade) {
        return NextResponse.json({ token, trade: existingTrade });
      }

      const side = body.side === 'sell' ? 'sell' : 'buy';
      const amountQuote = Number(body.amountQuote ?? 0);
      const amountToken = Number(body.amountToken ?? 0);

      if (!Number.isFinite(amountQuote) || amountQuote <= 0) {
        return NextResponse.json(
          { error: 'Confirmed trade amountQuote must be greater than 0.' },
          { status: 400 }
        );
      }
      if (!Number.isFinite(amountToken) || amountToken <= 0) {
        return NextResponse.json(
          { error: 'Confirmed trade amountToken must be greater than 0.' },
          { status: 400 }
        );
      }

      const totalFeeBps =
        (token.isMigrated
          ? token.fees.platformPostGradBps + token.fees.customPostGradBps
          : token.fees.platformCurveBps + token.fees.customCurveBps) + 15;
      const customFeeBps = token.isMigrated
        ? token.fees.customPostGradBps
        : token.fees.customCurveBps;

      const usdValue = Number((amountQuote * quoteUsdRate).toFixed(2));
      const feeQuote = Number(((amountQuote * totalFeeBps) / 10_000).toFixed(6));
      const creatorFeeQuote = Number(
        ((amountQuote * customFeeBps) / 10_000).toFixed(6)
      );
      const tradePriceUsd = Number(
        (usdValue / Math.max(1e-9, amountToken)).toFixed(10)
      );

      token.priceUsd = tradePriceUsd > 0 ? tradePriceUsd : token.priceUsd;
      token.priceQuote = Number((token.priceUsd / quoteUsdRate).toFixed(12));
      token.marketCapUsd = Number(
        (token.priceUsd * token.totalSupply).toFixed(2)
      );
      token.volume24hUsd = Number((token.volume24hUsd + usdValue).toFixed(2));
      token.txns24h += 1;

      token.totalFeesGeneratedQuote = Number(
        (token.totalFeesGeneratedQuote + feeQuote).toFixed(6)
      );

      // Distribute custom fees to active PoB stakers proportionally by weightedStake
      if (token.feeSink === 'stake_pool' && creatorFeeQuote > 0) {
        const activeStakes = db.stakingPositions.filter(
          (s) => s.mint === token.mint && !s.closed
        );
        const totalWeight = activeStakes.reduce(
          (acc, s) => acc + s.weightedStake,
          0
        );
        if (totalWeight > 0) {
          for (const pos of activeStakes) {
            const share = pos.weightedStake / totalWeight;
            pos.claimableQuote = Number(
              (pos.claimableQuote + creatorFeeQuote * share).toFixed(6)
            );
          }
        }
      }

      // Check 48h Anti-Vamp activation at $100K 24h volume
      syncAntiVampLock(db, token);

      const trade: TokenTradeRecord = {
        id: `tr-${crypto.randomBytes(4).toString('hex')}`,
        mint: token.mint,
        side,
        amountQuote: Number(amountQuote.toFixed(6)),
        amountToken: Number(amountToken.toFixed(2)),
        priceUsd: token.priceUsd,
        usdValue,
        trader,
        timestamp: Date.now(),
        signature: body.signature.trim(),
        feeQuote,
      };

      db.trades.unshift(trade);
      // 2x trading points: 2 pts per $1 traded
      awardPrintrPoints(db, trader, Math.max(5, Math.round(usdValue * 2)), {
        volumeDeltaUsd: usdValue,
      });

      await savePrintrDbAsync(db);
      return NextResponse.json({ token, trade });
    }

    if (action === 'burn') {
      if (!isValidOnChainSignature(body.signature)) {
        return NextResponse.json(
          {
            error:
              'A confirmed on-chain Solana transaction signature is required to record a buyback & burn.',
          },
          { status: 400 }
        );
      }

      const executor = (body.executor ?? '').trim();
      if (!executor || executor.length < 32) {
        return NextResponse.json(
          { error: 'A valid Solana executor wallet address is required.' },
          { status: 400 }
        );
      }

      const quoteSpent = Number(body.quoteSpent ?? 0);
      const tokensBurned = Math.round(Number(body.tokensBurned ?? 0));
      if (!Number.isFinite(quoteSpent) || quoteSpent <= 0 || tokensBurned <= 0) {
        return NextResponse.json(
          { error: 'Confirmed quoteSpent and tokensBurned must be greater than 0.' },
          { status: 400 }
        );
      }

      const usdValue = Number((quoteSpent * quoteUsdRate).toFixed(2));
      const burn: BuybackBurnRecord = {
        id: `burn-${crypto.randomBytes(4).toString('hex')}`,
        mint: token.mint,
        quoteSpent: Number(quoteSpent.toFixed(5)),
        tokensBurned,
        usdValue,
        timestamp: Date.now(),
        signature: body.signature.trim(),
        executor,
      };

      token.totalBurnedTokens += tokensBurned;
      token.unclaimedCreatorFeeQuote = Number(
        Math.max(0, token.unclaimedCreatorFeeQuote - quoteSpent).toFixed(6)
      );

      db.burns.unshift(burn);
      awardPrintrPoints(db, executor, 250, { volumeDeltaUsd: usdValue });
      await savePrintrDbAsync(db);

      return NextResponse.json({ token, burn });
    }

    if (action === 'comment') {
      const text = (body.text ?? '').trim().slice(0, 400);
      const author = (body.author ?? '').trim();
      if (!text) {
        return NextResponse.json(
          { error: 'Comment text cannot be empty.' },
          { status: 400 }
        );
      }
      if (!author) {
        return NextResponse.json(
          { error: 'Connect a wallet to post a comment.' },
          { status: 400 }
        );
      }

      const comment: TokenCommentRecord = {
        id: `cmt-${crypto.randomBytes(4).toString('hex')}`,
        mint: token.mint,
        author,
        text,
        timestamp: Date.now(),
      };

      db.comments.unshift(comment);
      await savePrintrDbAsync(db);
      return NextResponse.json({ comment }, { status: 201 });
    }

    if (action === 'graduate') {
      if (!isValidOnChainSignature(body.signature)) {
        return NextResponse.json(
          {
            error:
              'A confirmed on-chain Solana graduation signature is required.',
          },
          { status: 400 }
        );
      }

      token.isMigrated = true;
      token.curveProgressPct = 100;
      token.quoteReserve = Math.max(
        token.quoteReserve,
        token.migrationQuoteThreshold
      );
      if (body.dammV2PoolAddress) {
        token.dammV2PoolAddress = body.dammV2PoolAddress;
      }

      if (body.payer && body.payer.trim().length >= 32) {
        awardPrintrPoints(db, body.payer.trim(), 1000);
      }

      await savePrintrDbAsync(db);
      return NextResponse.json({ token });
    }

    return NextResponse.json(
      { error: 'Unsupported action. Expected trade | burn | comment | graduate.' },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to process pool action.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
