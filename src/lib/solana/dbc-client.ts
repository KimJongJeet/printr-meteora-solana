import { Connection } from '@solana/web3.js';
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk';
import type { SolanaNetwork } from '@/types/printr';
import { getRpcEndpoint, getServerRpcEndpoint } from './constants';

export function createDbcClient(
  connection: Connection
): DynamicBondingCurveClient {
  return new DynamicBondingCurveClient(connection, 'confirmed');
}

export function createRpcConnection(network: SolanaNetwork): Connection {
  const endpoint =
    typeof window === 'undefined'
      ? getServerRpcEndpoint(network)
      : getRpcEndpoint(network);
  return new Connection(endpoint, 'confirmed');
}
