import { Connection } from '@solana/web3.js';
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk';
import type { SolanaNetwork } from '@/types/printr';
import { getRpcEndpoint } from './constants';

export function createDbcClient(
  connection: Connection
): DynamicBondingCurveClient {
  return new DynamicBondingCurveClient(connection, 'confirmed');
}

export function createRpcConnection(network: SolanaNetwork): Connection {
  return new Connection(getRpcEndpoint(network), 'confirmed');
}
