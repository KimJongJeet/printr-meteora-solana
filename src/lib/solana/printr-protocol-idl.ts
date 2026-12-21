import type {
  FeeSinkModel,
  LaunchProfileId,
  StakingLockDays,
} from '@/types/printr';

/**
 * Live deployed Program ID for `printr_protocol` on Solana Devnet (`56S93tnBR4NDR4tvwcsqJgvuGqhHyhnezZcjgdZ5NHV9`).
 * Override per network via `NEXT_PUBLIC_PRINTR_DEVNET_PROGRAM_ID` / `NEXT_PUBLIC_PRINTR_MAINNET_PROGRAM_ID`.
 */
export const PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR =
  '56S93tnBR4NDR4tvwcsqJgvuGqhHyhnezZcjgdZ5NHV9';

export const PRINTR_PROTOCOL_PRECISION = 1_000_000_000_000n;
export const PRINTR_PROTOCOL_MULTIPLIER_DENOM = 100n;
export const PRINTR_PROTOCOL_BPS_DENOM = 10_000n;
export const PRINTR_PROTOCOL_MAX_FEE_BPS = 2_500;
export const PRINTR_PROTOCOL_SECONDS_PER_DAY = 86_400;

export const PRINTR_PROTOCOL_SEEDS = {
  protocolConfig: 'protocol_config',
  launch: 'launch',
  feeRouter: 'fee_router',
  stakePool: 'stake_pool',
  stakeVault: 'stake_vault',
  rewardVault: 'reward_vault',
  position: 'position',
} as const;

export const PRINTR_FEE_SINK_TO_U8: Record<FeeSinkModel, number> = {
  stake_pool: 0,
  dev: 1,
  buyback: 2,
  liquidity_pool: 3,
  none: 4,
};

export const PRINTR_U8_TO_FEE_SINK: Record<number, FeeSinkModel> = {
  0: 'stake_pool',
  1: 'dev',
  2: 'buyback',
  3: 'liquidity_pool',
  4: 'none',
};

export const PRINTR_PROFILE_ID_TO_U8: Record<LaunchProfileId, number> = {
  memecoin: 0,
  growth: 1,
  bluechip: 2,
  custom: 3,
};

export const PRINTR_U8_TO_PROFILE_ID: Record<number, LaunchProfileId> = {
  0: 'memecoin',
  1: 'growth',
  2: 'bluechip',
  3: 'custom',
};

export const PRINTR_LOCK_TIER_MULTIPLIER_BPS: Record<StakingLockDays, number> = {
  7: 100,
  14: 115,
  30: 130,
  60: 150,
  90: 175,
  180: 250,
};

export const PRINTR_ACCOUNT_SIZES = {
  protocolConfig: 8 + 32 + 32 + 2 + 8 + 1 + 1, // 84 bytes
  launchRecord: 8 + 32 * 7 + 1 + 1 + 8 + 1 + 8 + 8 + 1 + 1, // 261 bytes
  stakePool: 8 + 32 * 4 + 8 + 16 + 16 + 8 + 8 + 8 + 1 + 1, // 202 bytes
  stakePosition: 8 + 32 * 2 + 8 + 8 + 2 + 2 + 16 + 16 + 8 + 8 + 8 + 1 + 1, // 150 bytes
} as const;

export interface PrintrIdlSeedConst {
  kind: 'const';
  value: number[];
}

export interface PrintrIdlSeedAccount {
  kind: 'account';
  path: string;
}

export interface PrintrIdlSeedArg {
  kind: 'arg';
  path: string;
}

export type PrintrIdlSeed =
  | PrintrIdlSeedConst
  | PrintrIdlSeedAccount
  | PrintrIdlSeedArg;

export interface PrintrIdlInstructionAccount {
  name: string;
  writable?: boolean;
  signer?: boolean;
  address?: string;
  pda?: {
    seeds: PrintrIdlSeed[];
  };
}

export type PrintrIdlPrimitiveType =
  | 'pubkey'
  | 'u64'
  | 'u128'
  | 'i64'
  | 'u16'
  | 'u8'
  | 'bool';

export type PrintrIdlFieldType =
  | PrintrIdlPrimitiveType
  | { option: PrintrIdlPrimitiveType };

export interface PrintrIdlField {
  name: string;
  type: PrintrIdlFieldType;
}

export interface PrintrIdlInstruction {
  name: string;
  docs: string[];
  discriminator: readonly number[];
  accounts: PrintrIdlInstructionAccount[];
  args: PrintrIdlField[];
}

export interface PrintrIdlAccountDef {
  name: string;
  discriminator: readonly number[];
}

export interface PrintrIdlEventDef {
  name: string;
  discriminator: readonly number[];
}

export interface PrintrIdlErrorDef {
  code: number;
  name: string;
  msg: string;
}

export interface PrintrIdlTypeDef {
  name: string;
  type: {
    kind: 'struct';
    fields: PrintrIdlField[];
  };
}

export interface PrintrProtocolIdl {
  address: string;
  metadata: {
    name: 'printr_protocol';
    version: string;
    spec: '0.1.0';
    description: string;
  };
  instructions: PrintrIdlInstruction[];
  accounts: PrintrIdlAccountDef[];
  events: PrintrIdlEventDef[];
  errors: PrintrIdlErrorDef[];
  types: PrintrIdlTypeDef[];
}

const asciiBytes = (s: string): number[] =>
  Array.from(s, (ch) => ch.charCodeAt(0));

const SYSTEM_PROGRAM_ADDRESS = '11111111111111111111111111111111';
const TOKEN_PROGRAM_ADDRESS = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

export const PRINTR_PROTOCOL_IDL: PrintrProtocolIdl = {
  address: PRINTR_PROTOCOL_REFERENCE_PROGRAM_ID_STR,
  metadata: {
    name: 'printr_protocol',
    version: '0.1.0',
    spec: '0.1.0',
    description:
      'Printr unified Solana Anchor 0.31.1 program: ProtocolConfig, LaunchRecord registry, immutable FeeRouter PDA, and Proof-of-Belief (PoB) Staking',
  },
  instructions: [
    {
      name: 'initialize_protocol',
      docs: ['Initializes the global Printr ProtocolConfig singleton PDA.'],
      discriminator: [188, 233, 252, 106, 134, 146, 202, 91],
      accounts: [
        { name: 'authority', writable: true, signer: true },
        {
          name: 'protocol_config',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [
        { name: 'treasury', type: 'pubkey' },
        { name: 'protocol_fee_bps', type: 'u16' },
      ],
    },
    {
      name: 'update_protocol',
      docs: [
        'Updates treasury, protocol_fee_bps, or paused state on ProtocolConfig.',
      ],
      discriminator: [206, 25, 218, 114, 109, 41, 74, 173],
      accounts: [
        { name: 'authority', signer: true },
        {
          name: 'protocol_config',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
      ],
      args: [
        { name: 'treasury', type: { option: 'pubkey' } },
        { name: 'protocol_fee_bps', type: { option: 'u16' } },
        { name: 'paused', type: { option: 'bool' } },
      ],
    },
    {
      name: 'register_launch',
      docs: [
        'Registers a Printr launch atomically in LaunchRecord PDA and funds its FeeRouter PDA to rent-exemption.',
      ],
      discriminator: [114, 114, 67, 23, 41, 70, 0, 225],
      accounts: [
        { name: 'creator', writable: true, signer: true },
        { name: 'base_mint' },
        {
          name: 'protocol_config',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
        {
          name: 'launch_record',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.launch),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        {
          name: 'fee_router',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.feeRouter),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [
        { name: 'dbc_pool', type: 'pubkey' },
        { name: 'dbc_config', type: 'pubkey' },
        { name: 'quote_mint', type: 'pubkey' },
        { name: 'fee_sink', type: 'u8' },
        { name: 'profile_id', type: 'u8' },
      ],
    },
    {
      name: 'initialize_stake_pool',
      docs: [
        'Initializes StakePool PDA, SPL stake_vault PDA, and rent-exempt SOL reward_vault PDA for a Printr mint.',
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakePool),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'stake_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakeVault),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.rewardVault),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        { name: 'token_program', address: TOKEN_PROGRAM_ADDRESS },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [],
    },
    {
      name: 'route_fees_to_pob',
      docs: [
        'Permissionless crank sweeping SOL above rent floor from fee_router PDA to treasury and PoB reward_vault PDA.',
      ],
      discriminator: [135, 40, 247, 146, 131, 56, 145, 69],
      accounts: [
        { name: 'cranker', signer: true },
        { name: 'base_mint' },
        {
          name: 'protocol_config',
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
        { name: 'treasury', writable: true },
        {
          name: 'launch_record',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.launch),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        {
          name: 'fee_router',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.feeRouter),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        {
          name: 'stake_pool',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakePool),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.rewardVault),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [],
    },
    {
      name: 'claim_creator_fees',
      docs: [
        'Sweeps SOL above rent floor from fee_router PDA for creator-sink launches (fee_sink == 1).',
      ],
      discriminator: [0, 23, 125, 234, 156, 118, 134, 89],
      accounts: [
        { name: 'creator', writable: true, signer: true },
        { name: 'base_mint' },
        {
          name: 'protocol_config',
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
        { name: 'treasury', writable: true },
        {
          name: 'launch_record',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.launch),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        {
          name: 'fee_router',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.feeRouter),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [],
    },
    {
      name: 'release_fees_for_buyback',
      docs: [
        'Releases SOL above rent floor from fee_router PDA for buyback-and-burn launches (fee_sink == 2).',
      ],
      discriminator: [70, 42, 124, 74, 45, 5, 136, 8],
      accounts: [
        { name: 'creator', writable: true, signer: true },
        { name: 'base_mint' },
        {
          name: 'protocol_config',
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
        { name: 'treasury', writable: true },
        {
          name: 'launch_record',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.launch),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        {
          name: 'fee_router',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.feeRouter),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [],
    },
    {
      name: 'record_buyback_burn',
      docs: ['Increments total_tokens_burned on LaunchRecord after buyback burn.'],
      discriminator: [191, 49, 225, 231, 159, 111, 56, 89],
      accounts: [
        { name: 'creator', signer: true },
        { name: 'base_mint' },
        {
          name: 'launch_record',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.launch),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
      ],
      args: [{ name: 'tokens_burned', type: 'u64' }],
    },
    {
      name: 'stake_tokens',
      docs: [
        'Locks SPL tokens for an immutable Printr V2 tier (7/14/30/60/90/180 days, 1.0x-2.5x weight).',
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakePool),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'stake_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakeVault),
              },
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.position),
              },
              { kind: 'account', path: 'stake_pool' },
              { kind: 'account', path: 'owner' },
              { kind: 'arg', path: 'position_id' },
            ],
          },
        },
        { name: 'token_program', address: TOKEN_PROGRAM_ADDRESS },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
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
        'Deposits native SOL rewards into reward_vault PDA and increments acc_reward_per_weight.',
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakePool),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.rewardVault),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakePool),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.rewardVault),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'position',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.position),
              },
              { kind: 'account', path: 'stake_pool' },
              { kind: 'account', path: 'owner' },
              { kind: 'account', path: 'position.position_id' },
            ],
          },
        },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakePool),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'stake_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.stakeVault),
              },
              { kind: 'account', path: 'mint' },
            ],
          },
        },
        {
          name: 'reward_vault',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.rewardVault),
              },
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
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.position),
              },
              { kind: 'account', path: 'stake_pool' },
              { kind: 'account', path: 'owner' },
              { kind: 'account', path: 'position.position_id' },
            ],
          },
        },
        { name: 'token_program', address: TOKEN_PROGRAM_ADDRESS },
        { name: 'system_program', address: SYSTEM_PROGRAM_ADDRESS },
      ],
      args: [],
    },
    {
      name: 'mark_graduated',
      docs: ['Marks a LaunchRecord as graduated to a DAMM v2 DEX pool.'],
      discriminator: [125, 72, 57, 129, 59, 15, 247, 251],
      accounts: [
        { name: 'signer', signer: true },
        { name: 'base_mint' },
        {
          name: 'protocol_config',
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.protocolConfig),
              },
            ],
          },
        },
        {
          name: 'launch_record',
          writable: true,
          pda: {
            seeds: [
              {
                kind: 'const',
                value: asciiBytes(PRINTR_PROTOCOL_SEEDS.launch),
              },
              { kind: 'account', path: 'base_mint' },
            ],
          },
        },
      ],
      args: [{ name: 'dex_pool', type: 'pubkey' }],
    },
  ],
  accounts: [
    {
      name: 'ProtocolConfig',
      discriminator: [207, 91, 250, 28, 152, 179, 215, 209],
    },
    {
      name: 'LaunchRecord',
      discriminator: [146, 240, 197, 204, 6, 6, 87, 75],
    },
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
      name: 'ProtocolInitialized',
      discriminator: [173, 122, 168, 254, 9, 118, 76, 132],
    },
    {
      name: 'ProtocolUpdated',
      discriminator: [52, 35, 157, 26, 20, 117, 63, 218],
    },
    {
      name: 'TokenLaunched',
      discriminator: [225, 232, 190, 147, 213, 192, 220, 168],
    },
    {
      name: 'FeesRoutedToPob',
      discriminator: [198, 158, 65, 109, 255, 166, 44, 160],
    },
    {
      name: 'CreatorFeesClaimed',
      discriminator: [189, 178, 21, 181, 171, 179, 131, 1],
    },
    {
      name: 'BuybackFeesReleased',
      discriminator: [21, 89, 78, 161, 5, 6, 231, 141],
    },
    {
      name: 'BuybackBurnRecorded',
      discriminator: [157, 231, 161, 101, 34, 50, 156, 244],
    },
    {
      name: 'LaunchGraduated',
      discriminator: [79, 140, 188, 70, 185, 121, 130, 216],
    },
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
      name: 'Unauthorized',
      msg: 'Unauthorized signer for this Printr protocol operation.',
    },
    {
      code: 6001,
      name: 'ProtocolPaused',
      msg: 'Printr protocol is currently paused.',
    },
    {
      code: 6002,
      name: 'FeeBpsTooHigh',
      msg: 'Protocol fee basis points exceed maximum allowed (2500 bps / 25%).',
    },
    {
      code: 6003,
      name: 'InvalidAddress',
      msg: 'Invalid public key address (cannot be default zero pubkey).',
    },
    {
      code: 6004,
      name: 'InvalidTreasury',
      msg: 'Treasury account does not match ProtocolConfig.treasury.',
    },
    {
      code: 6005,
      name: 'InvalidFeeSink',
      msg: 'Invalid fee sink identifier. Expected 0..=4.',
    },
    {
      code: 6006,
      name: 'InvalidProfileId',
      msg: 'Invalid launch profile identifier. Expected 0..=3.',
    },
    {
      code: 6007,
      name: 'InvalidFeeSinkForAction',
      msg: 'Launch fee sink does not match this routing/claim action.',
    },
    {
      code: 6008,
      name: 'NoFeesToRoute',
      msg: 'No routable SOL fees above the rent-exemption floor in FeeRouter.',
    },
    {
      code: 6009,
      name: 'AlreadyGraduated',
      msg: 'Launch record is already marked as graduated.',
    },
    {
      code: 6010,
      name: 'MintMismatch',
      msg: 'Stake pool mint does not match the launch base mint.',
    },
    {
      code: 6011,
      name: 'InvalidLockDuration',
      msg: 'Invalid lock duration. Allowed Printr V2 tiers: 7, 14, 30, 60, 90, or 180 days.',
    },
    {
      code: 6012,
      name: 'ZeroAmount',
      msg: 'Amount must be greater than zero.',
    },
    {
      code: 6013,
      name: 'PositionStillLocked',
      msg: 'Position is still locked. Early unstaking is not permitted under Proof of Belief.',
    },
    {
      code: 6014,
      name: 'PositionAlreadyClosed',
      msg: 'Staking position has already been closed.',
    },
    {
      code: 6015,
      name: 'NothingToClaim',
      msg: 'No claimable SOL rewards available for this position.',
    },
    {
      code: 6016,
      name: 'NoActiveStakers',
      msg: 'Cannot distribute rewards while there are no active weighted stakers in the pool.',
    },
    {
      code: 6017,
      name: 'MathOverflow',
      msg: 'Arithmetic overflow occurred during protocol calculation.',
    },
  ],
  types: [
    {
      name: 'ProtocolConfig',
      type: {
        kind: 'struct',
        fields: [
          { name: 'authority', type: 'pubkey' },
          { name: 'treasury', type: 'pubkey' },
          { name: 'protocol_fee_bps', type: 'u16' },
          { name: 'total_launches', type: 'u64' },
          { name: 'paused', type: 'bool' },
          { name: 'bump', type: 'u8' },
        ],
      },
    },
    {
      name: 'LaunchRecord',
      type: {
        kind: 'struct',
        fields: [
          { name: 'base_mint', type: 'pubkey' },
          { name: 'dbc_pool', type: 'pubkey' },
          { name: 'dbc_config', type: 'pubkey' },
          { name: 'quote_mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'fee_router', type: 'pubkey' },
          { name: 'dex_pool', type: 'pubkey' },
          { name: 'fee_sink', type: 'u8' },
          { name: 'profile_id', type: 'u8' },
          { name: 'created_at', type: 'i64' },
          { name: 'graduated', type: 'bool' },
          { name: 'total_fees_routed', type: 'u64' },
          { name: 'total_tokens_burned', type: 'u64' },
          { name: 'bump', type: 'u8' },
          { name: 'fee_router_bump', type: 'u8' },
        ],
      },
    },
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
      name: 'ProtocolInitialized',
      type: {
        kind: 'struct',
        fields: [
          { name: 'authority', type: 'pubkey' },
          { name: 'treasury', type: 'pubkey' },
          { name: 'protocol_fee_bps', type: 'u16' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'ProtocolUpdated',
      type: {
        kind: 'struct',
        fields: [
          { name: 'authority', type: 'pubkey' },
          { name: 'treasury', type: 'pubkey' },
          { name: 'protocol_fee_bps', type: 'u16' },
          { name: 'paused', type: 'bool' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'TokenLaunched',
      type: {
        kind: 'struct',
        fields: [
          { name: 'launch_record', type: 'pubkey' },
          { name: 'base_mint', type: 'pubkey' },
          { name: 'dbc_pool', type: 'pubkey' },
          { name: 'dbc_config', type: 'pubkey' },
          { name: 'quote_mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'fee_router', type: 'pubkey' },
          { name: 'fee_sink', type: 'u8' },
          { name: 'profile_id', type: 'u8' },
          { name: 'launch_index', type: 'u64' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'FeesRoutedToPob',
      type: {
        kind: 'struct',
        fields: [
          { name: 'base_mint', type: 'pubkey' },
          { name: 'cranker', type: 'pubkey' },
          { name: 'total_swept', type: 'u64' },
          { name: 'protocol_cut', type: 'u64' },
          { name: 'staker_share', type: 'u64' },
          { name: 'acc_reward_per_weight', type: 'u128' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'CreatorFeesClaimed',
      type: {
        kind: 'struct',
        fields: [
          { name: 'base_mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'total_swept', type: 'u64' },
          { name: 'protocol_cut', type: 'u64' },
          { name: 'creator_share', type: 'u64' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'BuybackFeesReleased',
      type: {
        kind: 'struct',
        fields: [
          { name: 'base_mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'total_swept', type: 'u64' },
          { name: 'protocol_cut', type: 'u64' },
          { name: 'buyback_share', type: 'u64' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'BuybackBurnRecorded',
      type: {
        kind: 'struct',
        fields: [
          { name: 'base_mint', type: 'pubkey' },
          { name: 'creator', type: 'pubkey' },
          { name: 'tokens_burned', type: 'u64' },
          { name: 'total_tokens_burned', type: 'u64' },
          { name: 'timestamp', type: 'i64' },
        ],
      },
    },
    {
      name: 'LaunchGraduated',
      type: {
        kind: 'struct',
        fields: [
          { name: 'base_mint', type: 'pubkey' },
          { name: 'dbc_pool', type: 'pubkey' },
          { name: 'dex_pool', type: 'pubkey' },
          { name: 'signer', type: 'pubkey' },
          { name: 'timestamp', type: 'i64' },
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
