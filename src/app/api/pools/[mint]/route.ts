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
import { getLiveSolPrice } from '@/lib/solana/sol-price';
import type {
  BuybackBurnRecord,
  TokenCommentRecord,
  TokenTradeRecord,
} from '@/types/printr';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  const { mint } = await context.params;
  const db = await getPrintrDbAsync();
  const solPriceParam = Number(
    request.nextUrl.searchParams.get('solPriceUsd') ?? '0'
  );
  const solPriceUsd =
    Number.isFinite(solPriceParam) && solPriceParam > 1
      ? solPriceParam
      : (await getLiveSolPrice()).solPriceUsd;

  const token = db.tokens.find(
    (t) => t.mint === mint || t.poolAddress === mint || t.symbol.toLowerCase() === mint.toLowerCase()
  );

  if (!token) {
    return NextResponse.json({ error: 'Token not found.' }, { status: 404 });
  }

  // Refresh live on-chain DBC pool state for real Solana pools
  if (token.isOnChain && token.poolAddress) {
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
  }

  if (token.isDemo && token.quoteAsset === 'SOL' && solPriceUsd > 1) {
    token.priceQuote = Number((token.priceUsd / solPriceUsd).toPrecision(6));
  }

  const trades = db.trades
    .filter((tr) => tr.mint === token.mint)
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
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const { mint } = await context.params;
    const db = await getPrintrDbAsync();
    const token = db.tokens.find(
      (t) => t.mint === mint || t.poolAddress === mint
    );

    if (!token) {
      return NextResponse.json({ error: 'Token not found.' }, { status: 404 });
    }

    const body = (await request.json()) as {
      action?: 'trade' | 'burn' | 'comment' | 'graduate';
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

    const action = body.action;
    const solUsd =
      body.solPriceUsd && body.solPriceUsd > 1 ? body.solPriceUsd : 165;
    const quoteUsdRate = token.quoteAsset === 'USDC' ? 1 : solUsd;

    if (action === 'trade') {
      const side = body.side === 'sell' ? 'sell' : 'buy';
      const trader =
        (body.trader ?? '').trim() ||
        'DemoTrader111111111111111111111111111111111';

      const totalFeeBps =
        (token.isMigrated
          ? token.fees.platformPostGradBps + token.fees.customPostGradBps
          : token.fees.platformCurveBps + token.fees.customCurveBps) + 15;
      const customFeeBps = token.isMigrated
        ? token.fees.customPostGradBps
        : token.fees.customCurveBps;

      let amountQuote = Number(body.amountQuote ?? 0);
      let amountToken = Number(body.amountToken ?? 0);

      if (side === 'buy') {
        if (!Number.isFinite(amountQuote) || amountQuote <= 0) {
          return NextResponse.json(
            { error: 'Buy amount must be greater than 0.' },
            { status: 400 }
          );
        }
        const netQuote = amountQuote * (1 - totalFeeBps / 10_000);
        if (!amountToken || amountToken <= 0) {
          amountToken = Math.round(
            (netQuote * quoteUsdRate) / Math.max(1e-12, token.priceUsd)
          );
        }
      } else {
        if (!Number.isFinite(amountToken) || amountToken <= 0) {
          return NextResponse.json(
            { error: 'Sell token amount must be greater than 0.' },
            { status: 400 }
          );
        }
        if (!amountQuote || amountQuote <= 0) {
          const grossUsd = amountToken * token.priceUsd;
          amountQuote = Number(
            ((grossUsd / quoteUsdRate) * (1 - totalFeeBps / 10_000)).toFixed(6)
          );
        }
      }

      const usdValue = Number((amountQuote * quoteUsdRate).toFixed(2));
      const feeQuote = Number(((amountQuote * totalFeeBps) / 10_000).toFixed(6));
      const creatorFeeQuote = Number(
        ((amountQuote * customFeeBps) / 10_000).toFixed(6)
      );

      // Update curve price & reserves realistically
      const impactRatio = Math.min(
        0.18,
        usdValue / Math.max(token.marketCapUsd * 2.5, 25_000)
      );
      const priceMultiplier =
        side === 'buy' ? 1 + impactRatio : Math.max(0.7, 1 - impactRatio * 0.9);

      token.priceUsd = Number(
        Math.max(1e-10, token.priceUsd * priceMultiplier).toFixed(10)
      );
      token.priceQuote = Number((token.priceUsd / quoteUsdRate).toFixed(12));
      token.marketCapUsd = Number(
        (token.priceUsd * token.totalSupply).toFixed(2)
      );
      token.volume24hUsd = Number((token.volume24hUsd + usdValue).toFixed(2));
      token.txns24h += 1;
      token.change24hPct = Number(
        (
          token.change24hPct +
          (side === 'buy' ? impactRatio * 100 : -impactRatio * 90)
        ).toFixed(2)
      );

      if (!token.isMigrated) {
        token.quoteReserve = Number(
          Math.max(
            0,
            token.quoteReserve + (side === 'buy' ? amountQuote : -amountQuote * 0.95)
          ).toFixed(4)
        );
        token.curveProgressPct =
          token.migrationQuoteThreshold > 0
            ? Math.min(
                100,
                Number(
                  (
                    (token.quoteReserve / token.migrationQuoteThreshold) *
                    100
                  ).toFixed(2)
                )
              )
            : token.curveProgressPct;
      }

      token.totalFeesGeneratedQuote = Number(
        (token.totalFeesGeneratedQuote + feeQuote).toFixed(6)
      );
      if (token.feeSink !== 'none' && token.feeSink !== 'liquidity_pool') {
        token.unclaimedCreatorFeeQuote = Number(
          (token.unclaimedCreatorFeeQuote + creatorFeeQuote).toFixed(6)
        );
      }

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
        amountToken: Math.round(amountToken),
        priceUsd: token.priceUsd,
        usdValue,
        trader,
        timestamp: Date.now(),
        signature:
          body.signature ||
          `SimTx${crypto.randomBytes(16).toString('hex')}`,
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
      const executor =
        (body.executor ?? '').trim() || token.creator;
      const quoteSpent = Number(
        body.quoteSpent && body.quoteSpent > 0
          ? body.quoteSpent
          : Math.max(0.25, token.unclaimedCreatorFeeQuote)
      );
      const usdValue = Number((quoteSpent * quoteUsdRate).toFixed(2));
      const tokensBurned = Math.round(
        body.tokensBurned && body.tokensBurned > 0
          ? body.tokensBurned
          : usdValue / Math.max(1e-10, token.priceUsd)
      );

      const burn: BuybackBurnRecord = {
        id: `burn-${crypto.randomBytes(4).toString('hex')}`,
        mint: token.mint,
        quoteSpent: Number(quoteSpent.toFixed(5)),
        tokensBurned,
        usdValue,
        timestamp: Date.now(),
        signature:
          body.signature ||
          `BurnTx${crypto.randomBytes(16).toString('hex')}`,
        executor,
      };

      token.totalBurnedTokens += tokensBurned;
      token.unclaimedCreatorFeeQuote = Number(
        Math.max(0, token.unclaimedCreatorFeeQuote - quoteSpent).toFixed(6)
      );
      // Deflationary buyback nudges spot price up slightly
      token.priceUsd = Number((token.priceUsd * 1.018).toFixed(10));
      token.priceQuote = Number((token.priceUsd / quoteUsdRate).toFixed(12));
      token.marketCapUsd = Number(
        (token.priceUsd * token.totalSupply).toFixed(2)
      );

      db.burns.unshift(burn);
      awardPrintrPoints(db, executor, 250, { volumeDeltaUsd: usdValue });
      await savePrintrDbAsync(db);

      return NextResponse.json({ token, burn });
    }

    if (action === 'comment') {
      const text = (body.text ?? '').trim().slice(0, 400);
      const author =
        (body.author ?? '').trim() ||
        'AnonBeliever111111111111111111111111111111';
      if (!text) {
        return NextResponse.json(
          { error: 'Comment text cannot be empty.' },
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
      token.isMigrated = true;
      token.curveProgressPct = 100;
      token.quoteReserve = Math.max(
        token.quoteReserve,
        token.migrationQuoteThreshold
      );
      token.dammV2PoolAddress =
        body.dammV2PoolAddress ||
        token.dammV2PoolAddress ||
        `DAMM2${token.mint.slice(0, 39)}`;

      if (body.payer) {
        awardPrintrPoints(db, body.payer, 1000);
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
