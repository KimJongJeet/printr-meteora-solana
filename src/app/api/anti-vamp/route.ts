import { NextRequest, NextResponse } from 'next/server';
import { checkAntiVampLock } from '@/lib/store/registry';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const symbol = searchParams.get('symbol') ?? undefined;
  const imageHash = searchParams.get('imageHash') ?? undefined;

  if (!symbol && !imageHash) {
    return NextResponse.json({ locked: false });
  }

  const result = checkAntiVampLock(symbol, imageHash);
  return NextResponse.json(result);
}
