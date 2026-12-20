import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import {
  DAMM_V2_MIGRATION_FEE_ADDRESS,
  deriveDammV2PoolAddress,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import { createDbcClient } from './dbc-client';

function toPublicKey(key: PublicKey | string): PublicKey {
  return typeof key === 'string' ? new PublicKey(key) : key;
}

export interface BuildGraduateToDammV2TxInput {
  connection: Connection;
  poolAddress: PublicKey | string;
  payer: PublicKey | string;
}

export interface GraduateToDammV2TxResult {
  transaction: Transaction;
  firstPositionNftKeypair: Keypair;
  secondPositionNftKeypair: Keypair;
  dammV2PoolAddress?: string;
}

/**
 * Builds a permissionless Meteora DBC -> DAMM v2 graduation transaction.
 * Both `firstPositionNftKeypair` and `secondPositionNftKeypair` MUST partialSign
 * the transaction before wallet adapter signing.
 */
export async function buildGraduateToDammV2Tx(
  input: BuildGraduateToDammV2TxInput
): Promise<GraduateToDammV2TxResult> {
  const client = createDbcClient(input.connection);
  const pool = toPublicKey(input.poolAddress);
  const payer = toPublicKey(input.payer);

  const { transaction, firstPositionNftKeypair, secondPositionNftKeypair } =
    await client.migration.migrateToDammV2({
      payer,
      pool,
    });

  const { blockhash } = await input.connection.getLatestBlockhash('confirmed');
  transaction.recentBlockhash = blockhash;
  transaction.feePayer = payer;

  let dammV2PoolAddress: string | undefined;
  try {
    const virtualPool = await client.state.getPool(pool);
    if (virtualPool) {
      const config = await client.state.getPoolConfig(
        virtualPool.poolState.config
      );
      if (config) {
        const dammConfig =
          DAMM_V2_MIGRATION_FEE_ADDRESS[config.migrationFeeOption] ??
          DAMM_V2_MIGRATION_FEE_ADDRESS[6];
        if (dammConfig) {
          dammV2PoolAddress = deriveDammV2PoolAddress(
            dammConfig,
            virtualPool.poolState.baseMint,
            config.quoteMint
          ).toBase58();
        }
      }
    }
  } catch {
    // Non-critical derivation fallback
  }

  return {
    transaction,
    firstPositionNftKeypair,
    secondPositionNftKeypair,
    dammV2PoolAddress,
  };
}
