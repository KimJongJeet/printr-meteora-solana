import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  awardPrintrPoints,
  getLockMultiplier,
  getPrintrDbAsync,
  savePrintrDbAsync,
  type PrintrDatabase,
} from '@/lib/store/registry';
import type { StakingLockDays, StakingPositionRecord } from '@/types/printr';

export const dynamic = 'force-dynamic';

const VALID_LOCK_DAYS: StakingLockDays[] = [7, 14, 30, 60, 90, 180];

function recalculateStakedSupplyPct(db: PrintrDatabase, mint: string): void {
  const token = db.tokens.find((t) => t.mint === mint);
  if (!token) return;

  const totalStaked = db.stakingPositions
    .filter((p) => p.mint === mint && !p.closed)
    .reduce((acc, p) => acc + p.amount, 0);

  token.stakedSupplyPct = Number(
    Math.min(100, (totalStaked / Math.max(1, token.totalSupply)) * 100).toFixed(2)
  );
}

export async function GET(request: NextRequest) {
  const db = await getPrintrDbAsync();
  const params = request.nextUrl.searchParams;
  const mint = (params.get('mint') ?? '').trim();
  const owner = (params.get('owner') ?? '').trim();
  const includeClosed = params.get('includeClosed') === 'true';

  let positions = [...db.stakingPositions];

  if (!includeClosed) {
    positions = positions.filter((p) => !p.closed);
  }
  if (mint) {
    positions = positions.filter((p) => p.mint === mint);
  }
  if (owner) {
    positions = positions.filter(
      (p) => p.owner.toLowerCase() === owner.toLowerCase()
    );
  }

  positions.sort((a, b) => b.createdAt - a.createdAt);

  const totalStaked = positions.reduce((acc, p) => acc + p.amount, 0);
  const totalWeightedStake = positions.reduce(
    (acc, p) => acc + p.weightedStake,
    0
  );
  const totalClaimableQuote = Number(
    positions.reduce((acc, p) => acc + p.claimableQuote, 0).toFixed(6)
  );
  const totalClaimedQuote = Number(
    positions.reduce((acc, p) => acc + p.claimedQuote, 0).toFixed(6)
  );

  const token = mint ? db.tokens.find((t) => t.mint === mint) : undefined;

  return NextResponse.json({
    positions,
    summary: {
      activePositionsCount: positions.filter((p) => !p.closed).length,
      totalStaked,
      totalWeightedStake,
      stakedSupplyPct: token?.stakedSupplyPct ?? 0,
      totalClaimableQuote,
      totalClaimedQuote,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const db = await getPrintrDbAsync();
    const body = (await request.json()) as {
      action?: 'stake' | 'claim' | 'unstake';
      mint?: string;
      owner?: string;
      amount?: number;
      lockDays?: StakingLockDays;
      positionId?: string;
      allowDemoUnlock?: boolean;
    };

    const action = body.action;

    if (action === 'stake') {
      const mint = (body.mint ?? '').trim();
      const owner = (body.owner ?? '').trim();
      const amount = Number(body.amount ?? 0);
      const lockDays = Number(body.lockDays ?? 30) as StakingLockDays;

      if (!mint || !owner) {
        return NextResponse.json(
          { error: 'mint and owner wallet address are required.' },
          { status: 400 }
        );
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json(
          { error: 'Stake amount must be greater than 0.' },
          { status: 400 }
        );
      }
      if (!VALID_LOCK_DAYS.includes(lockDays)) {
        return NextResponse.json(
          { error: 'Invalid lockDays. Allowed tiers: 7, 14, 30, 60, 90, 180.' },
          { status: 400 }
        );
      }

      const token = db.tokens.find((t) => t.mint === mint);
      if (!token) {
        return NextResponse.json({ error: 'Token not found.' }, { status: 404 });
      }

      const multiplier = getLockMultiplier(lockDays);
      const weightedStake = Number((amount * multiplier).toFixed(2));
      const now = Date.now();
      const unlocksAt = now + lockDays * 24 * 60 * 60 * 1000;

      const position: StakingPositionRecord = {
        id: `pob-${crypto.randomBytes(4).toString('hex')}`,
        mint: token.mint,
        symbol: token.symbol,
        owner,
        amount: Math.round(amount),
        lockDays,
        multiplier,
        weightedStake,
        createdAt: now,
        unlocksAt,
        claimableQuote: 0,
        claimedQuote: 0,
        closed: false,
      };

      db.stakingPositions.unshift(position);
      recalculateStakedSupplyPct(db, token.mint);

      const stakedUsd = Number((amount * token.priceUsd).toFixed(2));
      awardPrintrPoints(db, owner, Math.max(50, Math.round(stakedUsd * multiplier)), {
        stakedDeltaUsd: stakedUsd,
      });

      await savePrintrDbAsync(db);
      return NextResponse.json({ position, token }, { status: 201 });
    }

    if (action === 'claim') {
      const position = db.stakingPositions.find(
        (p) => p.id === body.positionId && !p.closed
      );
      if (!position) {
        return NextResponse.json(
          { error: 'Active staking position not found.' },
          { status: 404 }
        );
      }

      const claimed = position.claimableQuote;
      position.claimedQuote = Number(
        (position.claimedQuote + claimed).toFixed(6)
      );
      position.claimableQuote = 0;

      await savePrintrDbAsync(db);
      return NextResponse.json({ position, claimedQuote: claimed });
    }

    if (action === 'unstake') {
      const position = db.stakingPositions.find(
        (p) => p.id === body.positionId && !p.closed
      );
      if (!position) {
        return NextResponse.json(
          { error: 'Active staking position not found.' },
          { status: 404 }
        );
      }

      const now = Date.now();
      if (position.unlocksAt > now && !body.allowDemoUnlock) {
        return NextResponse.json(
          {
            error:
              'Proof of Belief enforces fixed lock periods — early unstaking is not permitted until unlocksAt.',
            unlocksAt: position.unlocksAt,
          },
          { status: 400 }
        );
      }

      const claimed = position.claimableQuote;
      position.claimedQuote = Number(
        (position.claimedQuote + claimed).toFixed(6)
      );
      position.claimableQuote = 0;
      position.closed = true;

      recalculateStakedSupplyPct(db, position.mint);
      await savePrintrDbAsync(db);

      return NextResponse.json({
        position,
        withdrawnAmount: position.amount,
        claimedQuote: claimed,
      });
    }

    return NextResponse.json(
      { error: 'Unsupported action. Expected stake | claim | unstake.' },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to process staking action.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
