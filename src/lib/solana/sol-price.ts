const FALLBACK_SOL_PRICE_USD = 60;
const CACHE_TTL_MS = 60_000;

let cachedSolPrice: {
  solPriceUsd: number;
  source: string;
  fetchedAt: number;
} | null = null;

async function fetchLiveSolPrice(): Promise<{
  solPriceUsd: number;
  source: string;
}> {
  // Attempt 1: Coinbase Spot API (fast, reliable, no regional blocks)
  try {
    const res = await fetch(
      'https://api.coinbase.com/v2/prices/SOL-USD/spot',
      { signal: AbortSignal.timeout(2500), cache: 'no-store' }
    );
    if (res.ok) {
      const json = (await res.json()) as { data?: { amount?: string } };
      const price = Number(json.data?.amount);
      if (Number.isFinite(price) && price > 1) {
        return { solPriceUsd: Number(price.toFixed(2)), source: 'coinbase' };
      }
    }
  } catch {
    // Fall through to CoinGecko
  }

  // Attempt 2: CoinGecko Simple Price API
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd',
      { signal: AbortSignal.timeout(2500), cache: 'no-store' }
    );
    if (res.ok) {
      const json = (await res.json()) as { solana?: { usd?: number } };
      const price = Number(json.solana?.usd);
      if (Number.isFinite(price) && price > 1) {
        return { solPriceUsd: Number(price.toFixed(2)), source: 'coingecko' };
      }
    }
  } catch {
    // Fall through to Jupiter
  }

  // Attempt 3: Jupiter Price API v2
  try {
    const res = await fetch(
      'https://api.jup.ag/price/v2?ids=So11111111111111111111111111111111111111112',
      { signal: AbortSignal.timeout(2500), cache: 'no-store' }
    );
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Record<string, { price?: string | number }>;
      };
      const raw =
        json.data?.['So11111111111111111111111111111111111111112']?.price;
      const price = Number(raw);
      if (Number.isFinite(price) && price > 1) {
        return { solPriceUsd: Number(price.toFixed(2)), source: 'jupiter' };
      }
    }
  } catch {
    // Fall through to last known or fallback
  }

  if (cachedSolPrice) {
    return {
      solPriceUsd: cachedSolPrice.solPriceUsd,
      source: `${cachedSolPrice.source}-stale`,
    };
  }

  return { solPriceUsd: FALLBACK_SOL_PRICE_USD, source: 'fallback' };
}

export async function getLiveSolPrice(): Promise<{
  solPriceUsd: number;
  source: string;
  cached: boolean;
}> {
  const now = Date.now();
  if (cachedSolPrice && now - cachedSolPrice.fetchedAt < CACHE_TTL_MS) {
    return {
      solPriceUsd: cachedSolPrice.solPriceUsd,
      source: cachedSolPrice.source,
      cached: true,
    };
  }

  const fresh = await fetchLiveSolPrice();
  cachedSolPrice = {
    solPriceUsd: fresh.solPriceUsd,
    source: fresh.source,
    fetchedAt: now,
  };

  return {
    solPriceUsd: fresh.solPriceUsd,
    source: fresh.source,
    cached: false,
  };
}
