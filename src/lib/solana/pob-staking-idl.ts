import type { StakingLockDays } from '@/types/printr';

export const POB_REFERENCE_PROGRAM_ID_STR =
  'PoBStak111111111111111111111111111111111111';

export const POB_PRECISION = 1_000_000_000_000n;
export const POB_MULTIPLIER_DENOM = 100n;
export const POB_SECONDS_PER_DAY = 86_400;

export const POB_SEEDS = {
  stakePool: 'stake_pool',
  stakeVault: 'stake_vault',
  rewardVault: 'reward_vault',
  position: 'position',
} as const;

export const POB_LOCK_TIER_MULTIPLIER_BPS: Record<StakingLockDays, number> = {
  7: 100,
  14: 115,
  30: 130,
  60: 150,
  90: 175,
  180: 250,
};

export const POB_ACCOUNT_SIZES = {
  stakePool: 8 + 32 * 4 + 8 + 16 + 16 + 8 + 8 + 8 + 1 + 1, // 202 bytes
  stakePosition: 8 + 32 * 2 + 8 + 8 + 2 + 2 + 16 + 16 + 8 + 8 + 8 + 1 + 1, // 150 bytes
} as const;

export interface PobIdlSeedConst {
  kind: 'const';
  value: number[];
}

export interface PobIdlSeedAccount {
  kind: 'account';
  path: string;
}

export interface PobIdlSeedArg {
  kind: 'arg';
  path: string;
}

export type PobIdlSeed = PobIdlSeedConst | PobIdlSeedAccount | PobIdlSeedArg;

export interface PobIdlInstructionAccount {
  name: string;
  writable?: boolean;
  signer?: boolean;
  address?: string;
  pda?: {
    seeds: PobIdlSeed[];
  };
}

export interface PobIdlField {
  name: string;
  type: 'pubkey' | 'u64' | 'u128' | 'i64' | 'u16' | 'u8' | 'bool';
}

export interface PobIdlInstruction {
  name: string;
  docs: string[];
  discriminator: readonly number[];
  accounts: PobIdlInstructionAccount[];
  args: PobIdlField[];
}

export interface PobIdlAccountDef {
  name: string;
  discriminator: readonly number[];
}

export interface PobIdlEventDef {
  name: string;
  discriminator: readonly number[];
}

export interface PobIdlErrorDef {
  code: number;
  name: string;
  msg: string;
}

export interface PobIdlTypeDef {
  name: string;
  type: {
    kind: 'struct';
    fields: PobIdlField[];
  };
}

export interface PrintrPobStakingIdl {
  address: string;
  metadata: {
    name: 'printr_pob_staking';
    version: string;
    spec: '0.1.0';
    description: string;
  };
  instructions: PobIdlInstruction[];
  accounts: PobIdlAccountDef[];
  events: PobIdlEventDef[];
  errors: PobIdlErrorDef[];
  types: PobIdlTypeDef[];
}

const asciiBytes = (s: string): number[] =>
  Array.from(s, (ch) => ch.charCodeAt(0));

export const PRINTR_POB_STAKING_IDL: PrintrPobStakingIdl = {
  address: POB_REFERENCE_PROGRAM_ID_STR,
  metadata: {
    name: 'printr_pob_staking',
    version: '0.1.0',
    spec: '0.1.0',
    description:
      'Printr V2 Proof-of-Belief (PoB) time-locked SPL staking and SOL fee distribution Anchor 0.31.1 program',
  },
  instructions: [
    {
      name: 'initialize_stake_pool',
      docs: [
        'Initializes StakePool PDA, SPL stake_vault PDA, and rent-exempt SOL reward_vault PDA for a token mint.',
      ],
      discriminator: [48, 189, 243, 73, 19, 67, 36, 83],
      accounts: [
        { name: 'creator', writable: true, signer: true },
        { name: 'mint' },
        {
          name: 'stake_pool',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakePool) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'stake_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakeVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.rewardVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'token_program',
          address: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        },
        {
          name: 'system_program',
          address: '11111111111111111111111111111111',
        },
      ],
      args: [],
    },
    {
      name: 'stake_tokens',
      docs: [
        'Locks SPL tokens for an immutable Printr V2 tier (7/14/30/60/90/180 days, 1.0x–2.5x weight).',
      ],
      discriminator: [136, 126, 91, 162, 40, 131, 13, 127],
      accounts: [
        { name: 'owner', writable: true, signer: true },
        { name: 'mint' },
        {
          name: 'stake_pool',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakePool) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'stake_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakeVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        { name: 'owner_token_account', writable: true },
        {
          name: 'position',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.position) },
              { kind: 'account', path: 'stake_pool' },
              { kind: 'account', path: 'owner' },
              { kind: 'arg', path: 'position_id' },
            ],
          },
        },
        {
          name: 'token_program',
          address: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        },
        {
          name: 'system_program',
          address: '11111111111111111111111111111111',
        },
      ],
      args: [
        { name: 'position_id', type: 'u64' },
        { name: 'amount', type: 'u64' },
        { name: 'lock_days', type: 'u16' },
      ],
    },
    {
      name: 'deposit_rewards',
      docs: [
        'Deposits SOL fee revenue into reward_vault PDA and increments acc_reward_per_weight.',
      ],
      discriminator: [52, 249, 112, 72, 206, 161, 196, 1],
      accounts: [
        { name: 'depositor', writable: true, signer: true },
        { name: 'mint' },
        {
          name: 'stake_pool',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakePool) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.rewardVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'system_program',
          address: '11111111111111111111111111111111',
        },
      ],
      args: [{ name: 'lamports', type: 'u64' }],
    },
    {
      name: 'claim_rewards',
      docs: [
        'Transfers accrued SOL fee rewards from reward_vault PDA to position owner.',
      ],
      discriminator: [4, 144, 132, 71, 116, 23, 151, 80],
      accounts: [
        { name: 'owner', writable: true, signer: true },
        { name: 'mint' },
        {
          name: 'stake_pool',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakePool) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.rewardVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'position',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.position) },
              { kind: 'account', path: 'stake_pool' },
              { kind: 'account', path: 'owner' },
              { kind: 'account', path: 'position.position_id' },
            ],
          },
        },
        {
          name: 'system_program',
          address: '11111111111111111111111111111111',
        },
      ],
      args: [],
    },
    {
      name: 'unstake_tokens',
      docs: [
        'Withdraws SPL principal and any pending SOL rewards once unlocks_at has passed. No early unstaking.',
      ],
      discriminator: [58, 119, 215, 143, 203, 223, 32, 86],
      accounts: [
        { name: 'owner', writable: true, signer: true },
        { name: 'mint' },
        {
          name: 'stake_pool',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakePool) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'stake_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.stakeVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.rewardVault) },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        { name: 'owner_token_account', writable: true },
        {
          name: 'position',
          writable: true,
          pda: {
            seeds: [
              { kind: 'const', value: asciiBytes(POB_SEEDS.position) },
              { kind: 'account', path: 'stake_pool' },
              { kind: 'account', path: 'owner' },
              { kind: 'account', path: 'position.position_id' },
            ],
          },
        },
        {
          name: 'token_program',
          address: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        },
        {
          name: 'system_program',
          address: '11111111111111111111111111111111',
        },
      ],
      args: [],
    },
  ],
  accounts: [
    {
      name: 'StakePool',
      discriminator: [121, 34, 206, 21, 79, 127, 255, 28],
    },
    {
      name: 'StakePosition',
      discriminator: [78, 165, 30, 111, 171, 125, 11, 220],
    },
  ],
  events: [
    {
      name: 'StakePoolInitialized',
      discriminator: [87, 0, 226, 242, 252, 77, 61, 16],
    },
    {
      name: 'TokensStaked',
      discriminator: [220, 130, 145, 142, 109, 123, 38, 100],
    },
    {
      name: 'RewardsDeposited',
      discriminator: [120, 19, 149, 33, 111, 163, 248, 156],
    },
    {
      name: 'RewardsClaimed',
      discriminator: [75, 98, 88, 18, 219, 112, 88, 121],
    },
    {
      name: 'TokensUnstaked',
      discriminator: [137, 203, 131, 80, 135, 107, 181, 150],
    },
  ],
  errors: [
    {
      code: 6000,
      name: 'InvalidLockDuration',
      msg: 'Invalid lock duration. Allowed Printr V2 tiers: 7, 14, 30, 60, 90, or 180 days.',
    },
    {
      code: 6001,
      name: 'ZeroAmount',
      msg: 'Amount must be greater than zero.',
    },
    {
      code: 6002,
      name: 'PositionStillLocked',
      msg: 'Position is still locked. Early unstaking is not permitted under Proof of Belief.',
    },
    {
      code: 6003,
      name: 'PositionAlreadyClosed',
      msg: 'Staking position has already been closed.',
    },
    {
      code: 6004,
      name: 'NothingToClaim',
      msg: 'No claimable SOL rewards available for this position.',
    },
    {
      code: 6005,
      name: 'NoActiveStakers',
      msg: 'Cannot deposit rewards while there are no active weighted stakers in the pool.',
    },
    {
      code: 6006,
      name: 'MathOverflow',
      msg: 'Arithmetic overflow occurred during staking calculation.',
    },
  ],
  types: [
    {
      name: 'StakePool',
      type: {
        kind: 'struct',
        fields: [
          { name: 'mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'stake_vault', type: 'pubkey' },
          { name: 'reward_vault', type: 'pubkey' },
          { name: 'total_staked', type: 'u64' },
          { name: 'total_weighted_stake', type: 'u128' },
          { name: 'acc_reward_per_weight', type: 'u128' },
          { name: 'total_rewards_deposited', type: 'u64' },
          { name: 'total_rewards_claimed', type: 'u64' },
          { name: 'open_positions', type: 'u64' },
          { name: 'bump', type: 'u8' },
          { name: 'reward_vault_bump', type: 'u8' },
        ],
      },
    },
    {
      name: 'StakePosition',
      type: {
        kind: 'struct',
        fields: [
          { name: 'pool', type: 'pubkey' },
          { name: 'owner', type: 'pubkey' },
          { name: 'position_id', type: 'u64' },
          { name: 'amount', type: 'u64' },
          { name: 'lock_days', type: 'u16' },
          { name: 'multiplier_bps', type: 'u16' },
          { name: 'weighted_stake', type: 'u128' },
          { name: 'reward_debt', type: 'u128' },
          { name: 'created_at', type: 'i64' },
          { name: 'unlocks_at', type: 'i64' },
          { name: 'claimed_lamports', type: 'u64' },
          { name: 'closed', type: 'bool' },
          { name: 'bump', type: 'u8' },
        ],
      },
    },
    {
      name: 'StakePoolInitialized',
      type: {
        kind: 'struct',
        fields: [
          { name: 'pool', type: 'pubkey' },
          { name: 'mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'stake_vault', type: 'pubkey' },
          { name: 'reward_vault', type: 'pubkey' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'TokensStaked',
      type: {
        kind: 'struct',
        fields: [
          { name: 'pool', type: 'pubkey' },
          { name: 'position', type: 'pubkey' },
          { name: 'owner', type: 'pubkey' },
          { name: 'position_id', type: 'u64' },
          { name: 'amount', type: 'u64' },
          { name: 'lock_days', type: 'u16' },
          { name: 'multiplier_bps', type: 'u16' },
          { name: 'weighted_stake', type: 'u128' },
          { name: 'unlocks_at', type: 'i64' },
        ],
      },
    },
    {
      name: 'RewardsDeposited',
      type: {
        kind: 'struct',
        fields: [
          { name: 'pool', type: 'pubkey' },
          { name: 'depositor', type: 'pubkey' },
          { name: 'lamports', type: 'u64' },
          { name: 'acc_reward_per_weight', type: 'u128' },
          { name: 'total_weighted_stake', type: 'u128' },
        ],
      },
    },
    {
      name: 'RewardsClaimed',
      type: {
        kind: 'struct',
        fields: [
          { name: 'pool', type: 'pubkey' },
          { name: 'position', type: 'pubkey' },
          { name: 'owner', type: 'pubkey' },
          { name: 'lamports', type: 'u64' },
        ],
      },
    },
    {
      name: 'TokensUnstaked',
      type: {
        kind: 'struct',
        fields: [
          { name: 'pool', type: 'pubkey' },
          { name: 'position', type: 'pubkey' },
          { name: 'owner', type: 'pubkey' },
          { name: 'principal', type: 'u64' },
          { name: 'rewards_paid_lamports', type: 'u64' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
  ],
};
