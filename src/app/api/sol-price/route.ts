import { NextResponse } from 'next/server';
import { getLiveSolPrice } from '@/lib/solana/sol-price';

export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await getLiveSolPrice();
  return NextResponse.json(result);
}
