'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import type { SolanaNetwork } from '@/types/printr';

import '@solana/wallet-adapter-react-ui/styles.css';

const NETWORK_STORAGE_KEY = 'printr:solana-network';
const SOL_PRICE_STORAGE_KEY = 'printr:sol-price-usd';
const DEFAULT_SOL_PRICE_USD = 60;

export interface PrintrNetworkContextValue {
  network: SolanaNetwork;
  setNetwork: (n: SolanaNetwork) => void;
  rpcUrl: string;
  solPriceUsd: number;
  solPriceLoaded: boolean;
}

const NetworkContext = createContext<PrintrNetworkContextValue | null>(null);

function resolveRpcEndpoint(network: SolanaNetwork): string {
  if (network === 'mainnet-beta') {
    return (
      process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC ||
      'https://api.mainnet-beta.solana.com'
    );
  }
  return (
    process.env.NEXT_PUBLIC_SOLANA_DEVNET_RPC ||
    'https://api.devnet.solana.com'
  );
}

export function usePrintrNetwork(): PrintrNetworkContextValue {
  const ctx = useContext(NetworkContext);
  if (!ctx) {
    throw new Error('usePrintrNetwork must be used within <SolanaProvider>');
  }
  return ctx;
}

export function SolanaProvider({ children }: { children: React.ReactNode }) {
  const [network, setNetworkState] = useState<SolanaNetwork>('devnet');
  const [solPriceUsd, setSolPriceUsd] = useState<number>(DEFAULT_SOL_PRICE_USD);
  const [solPriceLoaded, setSolPriceLoaded] = useState<boolean>(false);

  // Hydrate persisted network selection & last cached SOL price on client mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(NETWORK_STORAGE_KEY);
      if (saved === 'devnet' || saved === 'mainnet-beta') {
        setNetworkState(saved);
      }
      const savedPrice = Number(window.localStorage.getItem(SOL_PRICE_STORAGE_KEY));
      if (Number.isFinite(savedPrice) && savedPrice > 1) {
        setSolPriceUsd(savedPrice);
        setSolPriceLoaded(true);
      }
    } catch {
      // Ignore storage access errors in restricted environments
    }
  }, []);

  const setNetwork = useCallback((next: SolanaNetwork) => {
    setNetworkState(next);
    try {
      window.localStorage.setItem(NETWORK_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Poll /api/sol-price every 60s for live SOL/USD valuation
  useEffect(() => {
    let cancelled = false;

    async function fetchSolPrice() {
      try {
        const res = await fetch('/api/sol-price', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { solPriceUsd?: number };
        if (
          !cancelled &&
          typeof data.solPriceUsd === 'number' &&
          Number.isFinite(data.solPriceUsd) &&
          data.solPriceUsd > 0
        ) {
          setSolPriceUsd(data.solPriceUsd);
          setSolPriceLoaded(true);
          try {
            window.localStorage.setItem(
              SOL_PRICE_STORAGE_KEY,
              String(data.solPriceUsd)
            );
          } catch {
            // Ignore storage errors
          }
        }
      } catch {
        // Keep fallback or last known price
      }
    }

    fetchSolPrice();
    const timer = window.setInterval(fetchSolPrice, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const rpcUrl = useMemo(() => resolveRpcEndpoint(network), [network]);

  // Wallet Standard wallets auto-register; Phantom + Solflare included explicitly
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    []
  );

  const contextValue = useMemo<PrintrNetworkContextValue>(
    () => ({
      network,
      setNetwork,
      rpcUrl,
      solPriceUsd,
      solPriceLoaded,
    }),
    [network, setNetwork, rpcUrl, solPriceUsd, solPriceLoaded]
  );

  return (
    <NetworkContext.Provider value={contextValue}>
      <ConnectionProvider endpoint={rpcUrl}>
        <WalletProvider wallets={wallets} autoConnect>
          <WalletModalProvider>{children}</WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </NetworkContext.Provider>
  );
}
