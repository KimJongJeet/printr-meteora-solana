use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("56S93tnBR4NDR4tvwcsqJgvuGqhHyhnezZcjgdZ5NHV9");

/// Fixed-point reward accumulator precision (1e12).
pub const PRECISION: u128 = 1_000_000_000_000u128;

/// Denominator for lock-tier multiplier basis points (100 = 1.00x, 250 = 2.50x).
pub const MULTIPLIER_DENOM: u128 = 100u128;

/// Standard basis points denominator (10_000 = 100%).
pub const BPS_DENOM: u128 = 10_000u128;

/// Maximum protocol cut on routed fees (2500 bps = 25%).
pub const MAX_PROTOCOL_FEE_BPS: u16 = 2_500;

/// Seconds per calendar day used to enforce immutable lock periods.
pub const SECONDS_PER_DAY: i64 = 86_400;

/// Canonical fee sink identifiers stored in `LaunchRecord.fee_sink`.
pub const FEE_SINK_POB: u8 = 0;
pub const FEE_SINK_CREATOR: u8 = 1;
pub const FEE_SINK_BUYBACK: u8 = 2;
pub const FEE_SINK_LP_COMPOUND: u8 = 3;
pub const FEE_SINK_NONE: u8 = 4;
pub const MAX_FEE_SINK: u8 = 4;

/// Canonical launch profile identifiers stored in `LaunchRecord.profile_id`.
pub const PROFILE_MEMECOIN: u8 = 0;
pub const PROFILE_GROWTH: u8 = 1;
pub const PROFILE_BLUECHIP: u8 = 2;
pub const PROFILE_CUSTOM: u8 = 3;
pub const MAX_PROFILE_ID: u8 = 3;

/// PDA seed prefixes (7 canonical PDAs).
pub const PROTOCOL_CONFIG_SEED: &[u8] = b"protocol_config";
pub const LAUNCH_SEED: &[u8] = b"launch";
pub const FEE_ROUTER_SEED: &[u8] = b"fee_router";
pub const STAKE_POOL_SEED: &[u8] = b"stake_pool";
pub const STAKE_VAULT_SEED: &[u8] = b"stake_vault";
pub const REWARD_VAULT_SEED: &[u8] = b"reward_vault";
pub const POSITION_SEED: &[u8] = b"position";

/// Canonical Printr V2 Proof-of-Belief lock duration tiers -> multiplier (scaled by 100).
/// - 7 days   -> 1.00x (100)
/// - 14 days  -> 1.15x (115)
/// - 30 days  -> 1.30x (130)
/// - 60 days  -> 1.50x (150)
/// - 90 days  -> 1.75x (175)
/// - 180 days -> 2.50x (250)
pub fn resolve_multiplier_bps(lock_days: u16) -> Result<u16> {
    match lock_days {
        7 => Ok(100),
        14 => Ok(115),
        30 => Ok(130),
        60 => Ok(150),
        90 => Ok(175),
        180 => Ok(250),
        _ => err!(ProtocolError::InvalidLockDuration),
    }
}

#[program]
pub mod printr_protocol {
    use super::*;

    /// Initializes the global Printr `ProtocolConfig` singleton PDA.
    pub fn initialize_protocol(
        ctx: Context<InitializeProtocol>,
        treasury: Pubkey,
        protocol_fee_bps: u16,
    ) -> Result<()> {
        require!(treasury != Pubkey::default(), ProtocolError::InvalidAddress);
        require!(
            protocol_fee_bps <= MAX_PROTOCOL_FEE_BPS,
            ProtocolError::FeeBpsTooHigh
        );

        let config = &mut ctx.accounts.protocol_config;
        config.authority = ctx.accounts.authority.key();
        config.treasury = treasury;
        config.protocol_fee_bps = protocol_fee_bps;
        config.total_launches = 0;
        config.paused = false;
        config.bump = ctx.bumps.protocol_config;

        emit!(ProtocolInitialized {
            authority: config.authority,
            treasury: config.treasury,
            protocol_fee_bps: config.protocol_fee_bps,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Updates mutable governance parameters on `ProtocolConfig`. Restricted to `authority`.
    pub fn update_protocol(
        ctx: Context<UpdateProtocol>,
        treasury: Option<Pubkey>,
        protocol_fee_bps: Option<u16>,
        paused: Option<bool>,
    ) -> Result<()> {
        let config = &mut ctx.accounts.protocol_config;

        if let Some(new_treasury) = treasury {
            require!(
                new_treasury != Pubkey::default(),
                ProtocolError::InvalidAddress
            );
            config.treasury = new_treasury;
        }

        if let Some(new_fee_bps) = protocol_fee_bps {
            require!(
                new_fee_bps <= MAX_PROTOCOL_FEE_BPS,
                ProtocolError::FeeBpsTooHigh
            );
            config.protocol_fee_bps = new_fee_bps;
        }

        if let Some(new_paused) = paused {
            config.paused = new_paused;
        }

        emit!(ProtocolUpdated {
            authority: config.authority,
            treasury: config.treasury,
            protocol_fee_bps: config.protocol_fee_bps,
            paused: config.paused,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Registers a Printr token launch atomically in the on-chain `LaunchRecord` registry
    /// and ensures its immutable `FeeRouter` PDA (`[b"fee_router", base_mint]`) is funded
    /// to Solana's 0-byte rent-exemption floor.
    pub fn register_launch(
        ctx: Context<RegisterLaunch>,
        dbc_pool: Pubkey,
        dbc_config: Pubkey,
        quote_mint: Pubkey,
        fee_sink: u8,
        profile_id: u8,
    ) -> Result<()> {
        require!(
            !ctx.accounts.protocol_config.paused,
            ProtocolError::ProtocolPaused
        );
        require!(fee_sink <= MAX_FEE_SINK, ProtocolError::InvalidFeeSink);
        require!(profile_id <= MAX_PROFILE_ID, ProtocolError::InvalidProfileId);
        require!(
            dbc_pool != Pubkey::default()
                && dbc_config != Pubkey::default()
                && quote_mint != Pubkey::default(),
            ProtocolError::InvalidAddress
        );

        let now = Clock::get()?.unix_timestamp;

        // Effects first before external CPI.
        let config = &mut ctx.accounts.protocol_config;
        config.total_launches = config
            .total_launches
            .checked_add(1)
            .ok_or(ProtocolError::MathOverflow)?;
        let launch_index = config.total_launches;

        let launch_record = &mut ctx.accounts.launch_record;
        launch_record.base_mint = ctx.accounts.base_mint.key();
        launch_record.dbc_pool = dbc_pool;
        launch_record.dbc_config = dbc_config;
        launch_record.quote_mint = quote_mint;
        launch_record.creator = ctx.accounts.creator.key();
        launch_record.fee_router = ctx.accounts.fee_router.key();
        launch_record.dex_pool = Pubkey::default();
        launch_record.fee_sink = fee_sink;
        launch_record.profile_id = profile_id;
        launch_record.created_at = now;
        launch_record.graduated = false;
        launch_record.total_fees_routed = 0;
        launch_record.total_tokens_burned = 0;
        launch_record.bump = ctx.bumps.launch_record;
        launch_record.fee_router_bump = ctx.bumps.fee_router;

        // Ensure the system-owned FeeRouter PDA holds at least the 0-byte rent floor.
        let rent_min = Rent::get()?.minimum_balance(0);
        let current_router_lamports = ctx.accounts.fee_router.lamports();
        if current_router_lamports < rent_min {
            let needed = rent_min
                .checked_sub(current_router_lamports)
                .ok_or(ProtocolError::MathOverflow)?;
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.creator.to_account_info(),
                        to: ctx.accounts.fee_router.to_account_info(),
                    },
                ),
                needed,
            )?;
        }

        emit!(TokenLaunched {
            launch_record: ctx.accounts.launch_record.key(),
            base_mint: ctx.accounts.base_mint.key(),
            dbc_pool,
            dbc_config,
            quote_mint,
            creator: ctx.accounts.creator.key(),
            fee_router: ctx.accounts.fee_router.key(),
            fee_sink,
            profile_id,
            launch_index,
            timestamp: now,
        });

        Ok(())
    }

    /// Initializes the per-mint Proof-of-Belief `StakePool` PDA, SPL `stake_vault` PDA
    /// (owned by `stake_pool`), and system-owned SOL `reward_vault` PDA (funded to rent floor).
    pub fn initialize_stake_pool(ctx: Context<InitializeStakePool>) -> Result<()> {
        let stake_pool = &mut ctx.accounts.stake_pool;
        stake_pool.mint = ctx.accounts.mint.key();
        stake_pool.creator = ctx.accounts.creator.key();
        stake_pool.stake_vault = ctx.accounts.stake_vault.key();
        stake_pool.reward_vault = ctx.accounts.reward_vault.key();
        stake_pool.total_staked = 0;
        stake_pool.total_weighted_stake = 0;
        stake_pool.acc_reward_per_weight = 0;
        stake_pool.total_rewards_deposited = 0;
        stake_pool.total_rewards_claimed = 0;
        stake_pool.open_positions = 0;
        stake_pool.bump = ctx.bumps.stake_pool;
        stake_pool.reward_vault_bump = ctx.bumps.reward_vault;

        let rent_min = Rent::get()?.minimum_balance(0);
        let current_vault_lamports = ctx.accounts.reward_vault.lamports();
        if current_vault_lamports < rent_min {
            let needed = rent_min
                .checked_sub(current_vault_lamports)
                .ok_or(ProtocolError::MathOverflow)?;
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.creator.to_account_info(),
                        to: ctx.accounts.reward_vault.to_account_info(),
                    },
                ),
                needed,
            )?;
        }

        emit!(StakePoolInitialized {
            pool: ctx.accounts.stake_pool.key(),
            mint: ctx.accounts.mint.key(),
            creator: ctx.accounts.creator.key(),
            stake_vault: ctx.accounts.stake_vault.key(),
            reward_vault: ctx.accounts.reward_vault.key(),
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Permissionless crank: sweeps all SOL above the rent floor from a token's `fee_router`
    /// PDA, splits `protocol_fee_bps` to `treasury`, and routes the remainder into the
    /// Proof-of-Belief `reward_vault` PDA while updating `acc_reward_per_weight`.
    pub fn route_fees_to_pob(ctx: Context<RouteFeesToPob>) -> Result<()> {
        let protocol_config = &ctx.accounts.protocol_config;
        require!(!protocol_config.paused, ProtocolError::ProtocolPaused);

        let launch_record = &mut ctx.accounts.launch_record;
        require!(
            launch_record.fee_sink == FEE_SINK_POB,
            ProtocolError::InvalidFeeSinkForAction
        );

        let stake_pool = &mut ctx.accounts.stake_pool;
        require!(
            stake_pool.total_weighted_stake > 0,
            ProtocolError::NoActiveStakers
        );

        let rent_min = Rent::get()?.minimum_balance(0);
        let available = ctx.accounts.fee_router.lamports().saturating_sub(rent_min);
        require!(available > 0, ProtocolError::NoFeesToRoute);

        let protocol_cut_u128 = (available as u128)
            .checked_mul(protocol_config.protocol_fee_bps as u128)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(BPS_DENOM)
            .ok_or(ProtocolError::MathOverflow)?;
        let protocol_cut =
            u64::try_from(protocol_cut_u128).map_err(|_| ProtocolError::MathOverflow)?;
        let staker_share = available
            .checked_sub(protocol_cut)
            .ok_or(ProtocolError::MathOverflow)?;
        require!(staker_share > 0, ProtocolError::NoFeesToRoute);

        let reward_delta = (staker_share as u128)
            .checked_mul(PRECISION)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(stake_pool.total_weighted_stake)
            .ok_or(ProtocolError::MathOverflow)?;

        // Effects first (checks-effects-interactions).
        stake_pool.acc_reward_per_weight = stake_pool
            .acc_reward_per_weight
            .checked_add(reward_delta)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.total_rewards_deposited = stake_pool
            .total_rewards_deposited
            .checked_add(staker_share)
            .ok_or(ProtocolError::MathOverflow)?;
        launch_record.total_fees_routed = launch_record
            .total_fees_routed
            .checked_add(available)
            .ok_or(ProtocolError::MathOverflow)?;

        let fee_router_bump = launch_record.fee_router_bump;
        let new_acc_reward = stake_pool.acc_reward_per_weight;
        let base_mint_key = ctx.accounts.base_mint.key();
        let router_seeds: &[&[u8]] = &[
            FEE_ROUTER_SEED,
            base_mint_key.as_ref(),
            &[fee_router_bump],
        ];

        if protocol_cut > 0 {
            system_program::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.fee_router.to_account_info(),
                        to: ctx.accounts.treasury.to_account_info(),
                    },
                    &[router_seeds],
                ),
                protocol_cut,
            )?;
        }

        system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.fee_router.to_account_info(),
                    to: ctx.accounts.reward_vault.to_account_info(),
                },
                &[router_seeds],
            ),
            staker_share,
        )?;

        emit!(FeesRoutedToPob {
            base_mint: base_mint_key,
            cranker: ctx.accounts.cranker.key(),
            total_swept: available,
            protocol_cut,
            staker_share,
            acc_reward_per_weight: new_acc_reward,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Sweeps SOL above rent floor from `fee_router` PDA for creator-fee launches (`fee_sink == 1`),
    /// splitting `protocol_fee_bps` to `treasury` and the remainder to `creator`.
    pub fn claim_creator_fees(ctx: Context<ClaimCreatorFees>) -> Result<()> {
        let protocol_config = &ctx.accounts.protocol_config;
        require!(!protocol_config.paused, ProtocolError::ProtocolPaused);

        let launch_record = &mut ctx.accounts.launch_record;
        require!(
            launch_record.fee_sink == FEE_SINK_CREATOR,
            ProtocolError::InvalidFeeSinkForAction
        );

        let rent_min = Rent::get()?.minimum_balance(0);
        let available = ctx.accounts.fee_router.lamports().saturating_sub(rent_min);
        require!(available > 0, ProtocolError::NoFeesToRoute);

        let protocol_cut_u128 = (available as u128)
            .checked_mul(protocol_config.protocol_fee_bps as u128)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(BPS_DENOM)
            .ok_or(ProtocolError::MathOverflow)?;
        let protocol_cut =
            u64::try_from(protocol_cut_u128).map_err(|_| ProtocolError::MathOverflow)?;
        let creator_share = available
            .checked_sub(protocol_cut)
            .ok_or(ProtocolError::MathOverflow)?;

        // Effects first.
        launch_record.total_fees_routed = launch_record
            .total_fees_routed
            .checked_add(available)
            .ok_or(ProtocolError::MathOverflow)?;

        let fee_router_bump = launch_record.fee_router_bump;
        let base_mint_key = ctx.accounts.base_mint.key();
        let router_seeds: &[&[u8]] = &[
            FEE_ROUTER_SEED,
            base_mint_key.as_ref(),
            &[fee_router_bump],
        ];

        if protocol_cut > 0 {
            system_program::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.fee_router.to_account_info(),
                        to: ctx.accounts.treasury.to_account_info(),
                    },
                    &[router_seeds],
                ),
                protocol_cut,
            )?;
        }

        if creator_share > 0 {
            system_program::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.fee_router.to_account_info(),
                        to: ctx.accounts.creator.to_account_info(),
                    },
                    &[router_seeds],
                ),
                creator_share,
            )?;
        }

        emit!(CreatorFeesClaimed {
            base_mint: base_mint_key,
            creator: ctx.accounts.creator.key(),
            total_swept: available,
            protocol_cut,
            creator_share,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Releases accumulated SOL above rent floor from `fee_router` PDA for buyback-and-burn
    /// launches (`fee_sink == 2`), splitting `protocol_fee_bps` to `treasury` and the remainder
    /// to `creator` for atomic swap + SPL burn execution.
    pub fn release_fees_for_buyback(ctx: Context<ReleaseFeesForBuyback>) -> Result<()> {
        let protocol_config = &ctx.accounts.protocol_config;
        require!(!protocol_config.paused, ProtocolError::ProtocolPaused);

        let launch_record = &mut ctx.accounts.launch_record;
        require!(
            launch_record.fee_sink == FEE_SINK_BUYBACK,
            ProtocolError::InvalidFeeSinkForAction
        );

        let rent_min = Rent::get()?.minimum_balance(0);
        let available = ctx.accounts.fee_router.lamports().saturating_sub(rent_min);
        require!(available > 0, ProtocolError::NoFeesToRoute);

        let protocol_cut_u128 = (available as u128)
            .checked_mul(protocol_config.protocol_fee_bps as u128)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(BPS_DENOM)
            .ok_or(ProtocolError::MathOverflow)?;
        let protocol_cut =
            u64::try_from(protocol_cut_u128).map_err(|_| ProtocolError::MathOverflow)?;
        let buyback_share = available
            .checked_sub(protocol_cut)
            .ok_or(ProtocolError::MathOverflow)?;

        // Effects first.
        launch_record.total_fees_routed = launch_record
            .total_fees_routed
            .checked_add(available)
            .ok_or(ProtocolError::MathOverflow)?;

        let fee_router_bump = launch_record.fee_router_bump;
        let base_mint_key = ctx.accounts.base_mint.key();
        let router_seeds: &[&[u8]] = &[
            FEE_ROUTER_SEED,
            base_mint_key.as_ref(),
            &[fee_router_bump],
        ];

        if protocol_cut > 0 {
            system_program::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.fee_router.to_account_info(),
                        to: ctx.accounts.treasury.to_account_info(),
                    },
                    &[router_seeds],
                ),
                protocol_cut,
            )?;
        }

        if buyback_share > 0 {
            system_program::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.fee_router.to_account_info(),
                        to: ctx.accounts.creator.to_account_info(),
                    },
                    &[router_seeds],
                ),
                buyback_share,
            )?;
        }

        emit!(BuybackFeesReleased {
            base_mint: base_mint_key,
            creator: ctx.accounts.creator.key(),
            total_swept: available,
            protocol_cut,
            buyback_share,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Records verified buyback-and-burn token supply destroyed on-chain (`fee_sink == 2`).
    pub fn record_buyback_burn(
        ctx: Context<RecordBuybackBurn>,
        tokens_burned: u64,
    ) -> Result<()> {
        require!(tokens_burned > 0, ProtocolError::ZeroAmount);

        let launch_record = &mut ctx.accounts.launch_record;
        require!(
            launch_record.fee_sink == FEE_SINK_BUYBACK,
            ProtocolError::InvalidFeeSinkForAction
        );

        launch_record.total_tokens_burned = launch_record
            .total_tokens_burned
            .checked_add(tokens_burned)
            .ok_or(ProtocolError::MathOverflow)?;

        emit!(BuybackBurnRecorded {
            base_mint: launch_record.base_mint,
            creator: ctx.accounts.creator.key(),
            tokens_burned,
            total_tokens_burned: launch_record.total_tokens_burned,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Locks `amount` SPL tokens into the pool's `stake_vault` for an immutable Printr V2
    /// lock period (`7 | 14 | 30 | 60 | 90 | 180` days) and snapshots `reward_debt`.
    pub fn stake_tokens(
        ctx: Context<StakeTokens>,
        position_id: u64,
        amount: u64,
        lock_days: u16,
    ) -> Result<()> {
        require!(amount > 0, ProtocolError::ZeroAmount);
        let multiplier_bps = resolve_multiplier_bps(lock_days)?;

        let now = Clock::get()?.unix_timestamp;
        let lock_seconds = (lock_days as i64)
            .checked_mul(SECONDS_PER_DAY)
            .ok_or(ProtocolError::MathOverflow)?;
        let unlocks_at = now
            .checked_add(lock_seconds)
            .ok_or(ProtocolError::MathOverflow)?;

        let weighted_stake = (amount as u128)
            .checked_mul(multiplier_bps as u128)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(MULTIPLIER_DENOM)
            .ok_or(ProtocolError::MathOverflow)?;

        let stake_pool = &mut ctx.accounts.stake_pool;
        let reward_debt = weighted_stake
            .checked_mul(stake_pool.acc_reward_per_weight)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(ProtocolError::MathOverflow)?;

        // Update state prior to CPI (checks-effects-interactions).
        stake_pool.total_staked = stake_pool
            .total_staked
            .checked_add(amount)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.total_weighted_stake = stake_pool
            .total_weighted_stake
            .checked_add(weighted_stake)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.open_positions = stake_pool
            .open_positions
            .checked_add(1)
            .ok_or(ProtocolError::MathOverflow)?;

        let position = &mut ctx.accounts.position;
        position.pool = stake_pool.key();
        position.owner = ctx.accounts.owner.key();
        position.position_id = position_id;
        position.amount = amount;
        position.lock_days = lock_days;
        position.multiplier_bps = multiplier_bps;
        position.weighted_stake = weighted_stake;
        position.reward_debt = reward_debt;
        position.created_at = now;
        position.unlocks_at = unlocks_at;
        position.claimed_lamports = 0;
        position.closed = false;
        position.bump = ctx.bumps.position;

        // Transfer SPL tokens from staker's ATA into the pool's PDA-owned stake_vault.
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.owner_token_account.to_account_info(),
                    to: ctx.accounts.stake_vault.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
        )?;

        emit!(TokensStaked {
            pool: stake_pool.key(),
            position: position.key(),
            owner: position.owner,
            position_id,
            amount,
            lock_days,
            multiplier_bps,
            weighted_stake,
            unlocks_at,
        });

        Ok(())
    }

    /// Deposits native SOL fee revenue directly into the pool's `reward_vault` PDA and
    /// distributes it proportionally across all currently active weighted stakers.
    pub fn deposit_rewards(ctx: Context<DepositRewards>, lamports: u64) -> Result<()> {
        require!(lamports > 0, ProtocolError::ZeroAmount);

        let stake_pool = &mut ctx.accounts.stake_pool;
        require!(
            stake_pool.total_weighted_stake > 0,
            ProtocolError::NoActiveStakers
        );

        let reward_delta = (lamports as u128)
            .checked_mul(PRECISION)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(stake_pool.total_weighted_stake)
            .ok_or(ProtocolError::MathOverflow)?;

        stake_pool.acc_reward_per_weight = stake_pool
            .acc_reward_per_weight
            .checked_add(reward_delta)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.total_rewards_deposited = stake_pool
            .total_rewards_deposited
            .checked_add(lamports)
            .ok_or(ProtocolError::MathOverflow)?;

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.depositor.to_account_info(),
                    to: ctx.accounts.reward_vault.to_account_info(),
                },
            ),
            lamports,
        )?;

        emit!(RewardsDeposited {
            pool: stake_pool.key(),
            depositor: ctx.accounts.depositor.key(),
            lamports,
            acc_reward_per_weight: stake_pool.acc_reward_per_weight,
            total_weighted_stake: stake_pool.total_weighted_stake,
        });

        Ok(())
    }

    /// Claims accrued SOL fee rewards for an open staking position without unlocking principal.
    pub fn claim_rewards(ctx: Context<ClaimRewards>) -> Result<()> {
        let position = &mut ctx.accounts.position;
        require!(!position.closed, ProtocolError::PositionAlreadyClosed);

        let stake_pool = &mut ctx.accounts.stake_pool;
        let accumulated = position
            .weighted_stake
            .checked_mul(stake_pool.acc_reward_per_weight)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(ProtocolError::MathOverflow)?;

        let pending_u128 = accumulated
            .checked_sub(position.reward_debt)
            .ok_or(ProtocolError::MathOverflow)?;
        let pending = u64::try_from(pending_u128).map_err(|_| ProtocolError::MathOverflow)?;
        require!(pending > 0, ProtocolError::NothingToClaim);

        // Preserve rent-exemption floor on the system-owned reward_vault PDA.
        let rent_min = Rent::get()?.minimum_balance(0);
        let available = ctx.accounts.reward_vault.lamports().saturating_sub(rent_min);
        let payout = pending.min(available);
        require!(payout > 0, ProtocolError::NothingToClaim);

        position.reward_debt = accumulated;
        position.claimed_lamports = position
            .claimed_lamports
            .checked_add(payout)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.total_rewards_claimed = stake_pool
            .total_rewards_claimed
            .checked_add(payout)
            .ok_or(ProtocolError::MathOverflow)?;

        let mint_key = ctx.accounts.mint.key();
        let reward_vault_seeds: &[&[u8]] = &[
            REWARD_VAULT_SEED,
            mint_key.as_ref(),
            &[stake_pool.reward_vault_bump],
        ];

        system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.reward_vault.to_account_info(),
                    to: ctx.accounts.owner.to_account_info(),
                },
                &[reward_vault_seeds],
            ),
            payout,
        )?;

        emit!(RewardsClaimed {
            pool: stake_pool.key(),
            position: position.key(),
            owner: position.owner,
            lamports: payout,
        });

        Ok(())
    }

    /// Unstakes principal SPL tokens and pays any remaining SOL fee rewards once
    /// `Clock::get()?.unix_timestamp >= position.unlocks_at`. Early unstaking is forbidden.
    pub fn unstake_tokens(ctx: Context<UnstakeTokens>) -> Result<()> {
        let position = &mut ctx.accounts.position;
        require!(!position.closed, ProtocolError::PositionAlreadyClosed);

        let now = Clock::get()?.unix_timestamp;
        require!(now >= position.unlocks_at, ProtocolError::PositionStillLocked);

        let stake_pool = &mut ctx.accounts.stake_pool;
        let accumulated = position
            .weighted_stake
            .checked_mul(stake_pool.acc_reward_per_weight)
            .ok_or(ProtocolError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(ProtocolError::MathOverflow)?;

        let pending_u128 = accumulated
            .checked_sub(position.reward_debt)
            .ok_or(ProtocolError::MathOverflow)?;
        let pending = u64::try_from(pending_u128).map_err(|_| ProtocolError::MathOverflow)?;

        let rent_min = Rent::get()?.minimum_balance(0);
        let available = ctx.accounts.reward_vault.lamports().saturating_sub(rent_min);
        let payout = pending.min(available);

        let principal = position.amount;
        let weight = position.weighted_stake;
        let pool_bump = stake_pool.bump;
        let reward_vault_bump = stake_pool.reward_vault_bump;

        // Effects first before external CPIs.
        position.reward_debt = accumulated;
        position.claimed_lamports = position
            .claimed_lamports
            .checked_add(payout)
            .ok_or(ProtocolError::MathOverflow)?;
        position.closed = true;

        stake_pool.total_staked = stake_pool
            .total_staked
            .checked_sub(principal)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.total_weighted_stake = stake_pool
            .total_weighted_stake
            .checked_sub(weight)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.open_positions = stake_pool
            .open_positions
            .checked_sub(1)
            .ok_or(ProtocolError::MathOverflow)?;
        stake_pool.total_rewards_claimed = stake_pool
            .total_rewards_claimed
            .checked_add(payout)
            .ok_or(ProtocolError::MathOverflow)?;

        let mint_key = ctx.accounts.mint.key();

        if payout > 0 {
            let reward_vault_seeds: &[&[u8]] = &[
                REWARD_VAULT_SEED,
                mint_key.as_ref(),
                &[reward_vault_bump],
            ];
            system_program::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.reward_vault.to_account_info(),
                        to: ctx.accounts.owner.to_account_info(),
                    },
                    &[reward_vault_seeds],
                ),
                payout,
            )?;
        }

        let pool_seeds: &[&[u8]] = &[STAKE_POOL_SEED, mint_key.as_ref(), &[pool_bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.stake_vault.to_account_info(),
                    to: ctx.accounts.owner_token_account.to_account_info(),
                    authority: ctx.accounts.stake_pool.to_account_info(),
                },
                &[pool_seeds],
            ),
            principal,
        )?;

        emit!(TokensUnstaked {
            pool: ctx.accounts.stake_pool.key(),
            position: ctx.accounts.position.key(),
            owner: ctx.accounts.owner.key(),
            principal,
            rewards_paid_lamports: payout,
            timestamp: now,
        });

        Ok(())
    }

    /// Marks a Printr `LaunchRecord` as graduated to a DAMM v2 DEX pool.
    /// Callable by either the launch `creator` or the global `protocol_config.authority`.
    pub fn mark_graduated(ctx: Context<MarkGraduated>, dex_pool: Pubkey) -> Result<()> {
        require!(dex_pool != Pubkey::default(), ProtocolError::InvalidAddress);

        let launch_record = &mut ctx.accounts.launch_record;
        require!(!launch_record.graduated, ProtocolError::AlreadyGraduated);

        let signer_key = ctx.accounts.signer.key();
        require!(
            signer_key == launch_record.creator
                || signer_key == ctx.accounts.protocol_config.authority,
            ProtocolError::Unauthorized
        );

        launch_record.graduated = true;
        launch_record.dex_pool = dex_pool;

        emit!(LaunchGraduated {
            base_mint: launch_record.base_mint,
            dbc_pool: launch_record.dbc_pool,
            dex_pool,
            signer: signer_key,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }
}

// -----------------------------------------------------------------------------
// Instruction Accounts
// -----------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitializeProtocol<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + ProtocolConfig::INIT_SPACE,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateProtocol<'info> {
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = protocol_config.bump,
        has_one = authority @ ProtocolError::Unauthorized
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,
}

#[derive(Accounts)]
pub struct RegisterLaunch<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    pub base_mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = protocol_config.bump
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    #[account(
        init,
        payer = creator,
        space = 8 + LaunchRecord::INIT_SPACE,
        seeds = [LAUNCH_SEED, base_mint.key().as_ref()],
        bump
    )]
    pub launch_record: Account<'info, LaunchRecord>,

    #[account(
        mut,
        seeds = [FEE_ROUTER_SEED, base_mint.key().as_ref()],
        bump
    )]
    pub fee_router: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitializeStakePool<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = creator,
        space = 8 + StakePool::INIT_SPACE,
        seeds = [STAKE_POOL_SEED, mint.key().as_ref()],
        bump
    )]
    pub stake_pool: Account<'info, StakePool>,

    #[account(
        init,
        payer = creator,
        token::mint = mint,
        token::authority = stake_pool,
        seeds = [STAKE_VAULT_SEED, mint.key().as_ref()],
        bump
    )]
    pub stake_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [REWARD_VAULT_SEED, mint.key().as_ref()],
        bump
    )]
    pub reward_vault: SystemAccount<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RouteFeesToPob<'info> {
    pub cranker: Signer<'info>,

    pub base_mint: Account<'info, Mint>,

    #[account(
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = protocol_config.bump,
        has_one = treasury @ ProtocolError::InvalidTreasury
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    /// CHECK: Treasury destination strictly validated by `has_one = treasury` on `protocol_config`.
    #[account(mut)]
    pub treasury: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [LAUNCH_SEED, base_mint.key().as_ref()],
        bump = launch_record.bump,
        has_one = base_mint,
        has_one = fee_router
    )]
    pub launch_record: Account<'info, LaunchRecord>,

    #[account(
        mut,
        seeds = [FEE_ROUTER_SEED, base_mint.key().as_ref()],
        bump = launch_record.fee_router_bump
    )]
    pub fee_router: SystemAccount<'info>,

    #[account(
        mut,
        seeds = [STAKE_POOL_SEED, base_mint.key().as_ref()],
        bump = stake_pool.bump,
        constraint = stake_pool.mint == base_mint.key() @ ProtocolError::MintMismatch,
        has_one = reward_vault
    )]
    pub stake_pool: Account<'info, StakePool>,

    #[account(
        mut,
        seeds = [REWARD_VAULT_SEED, base_mint.key().as_ref()],
        bump = stake_pool.reward_vault_bump
    )]
    pub reward_vault: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimCreatorFees<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    pub base_mint: Account<'info, Mint>,

    #[account(
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = protocol_config.bump,
        has_one = treasury @ ProtocolError::InvalidTreasury
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    /// CHECK: Treasury destination strictly validated by `has_one = treasury` on `protocol_config`.
    #[account(mut)]
    pub treasury: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [LAUNCH_SEED, base_mint.key().as_ref()],
        bump = launch_record.bump,
        has_one = base_mint,
        has_one = creator @ ProtocolError::Unauthorized,
        has_one = fee_router
    )]
    pub launch_record: Account<'info, LaunchRecord>,

    #[account(
        mut,
        seeds = [FEE_ROUTER_SEED, base_mint.key().as_ref()],
        bump = launch_record.fee_router_bump
    )]
    pub fee_router: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ReleaseFeesForBuyback<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    pub base_mint: Account<'info, Mint>,

    #[account(
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = protocol_config.bump,
        has_one = treasury @ ProtocolError::InvalidTreasury
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    /// CHECK: Treasury destination strictly validated by `has_one = treasury` on `protocol_config`.
    #[account(mut)]
    pub treasury: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [LAUNCH_SEED, base_mint.key().as_ref()],
        bump = launch_record.bump,
        has_one = base_mint,
        has_one = creator @ ProtocolError::Unauthorized,
        has_one = fee_router
    )]
    pub launch_record: Account<'info, LaunchRecord>,

    #[account(
        mut,
        seeds = [FEE_ROUTER_SEED, base_mint.key().as_ref()],
        bump = launch_record.fee_router_bump
    )]
    pub fee_router: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RecordBuybackBurn<'info> {
    pub creator: Signer<'info>,

    pub base_mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [LAUNCH_SEED, base_mint.key().as_ref()],
        bump = launch_record.bump,
        has_one = base_mint,
        has_one = creator @ ProtocolError::Unauthorized
    )]
    pub launch_record: Account<'info, LaunchRecord>,
}

#[derive(Accounts)]
#[instruction(position_id: u64)]
pub struct StakeTokens<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [STAKE_POOL_SEED, mint.key().as_ref()],
        bump = stake_pool.bump,
        has_one = mint,
        has_one = stake_vault
    )]
    pub stake_pool: Account<'info, StakePool>,

    #[account(
        mut,
        seeds = [STAKE_VAULT_SEED, mint.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = stake_pool
    )]
    pub stake_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = owner
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = owner,
        space = 8 + StakePosition::INIT_SPACE,
        seeds = [
            POSITION_SEED,
            stake_pool.key().as_ref(),
            owner.key().as_ref(),
            &position_id.to_le_bytes()
        ],
        bump
    )]
    pub position: Account<'info, StakePosition>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DepositRewards<'info> {
    #[account(mut)]
    pub depositor: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [STAKE_POOL_SEED, mint.key().as_ref()],
        bump = stake_pool.bump,
        has_one = mint,
        has_one = reward_vault
    )]
    pub stake_pool: Account<'info, StakePool>,

    #[account(
        mut,
        seeds = [REWARD_VAULT_SEED, mint.key().as_ref()],
        bump = stake_pool.reward_vault_bump
    )]
    pub reward_vault: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimRewards<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [STAKE_POOL_SEED, mint.key().as_ref()],
        bump = stake_pool.bump,
        has_one = mint,
        has_one = reward_vault
    )]
    pub stake_pool: Account<'info, StakePool>,

    #[account(
        mut,
        seeds = [REWARD_VAULT_SEED, mint.key().as_ref()],
        bump = stake_pool.reward_vault_bump
    )]
    pub reward_vault: SystemAccount<'info>,

    #[account(
        mut,
        seeds = [
            POSITION_SEED,
            stake_pool.key().as_ref(),
            owner.key().as_ref(),
            &position.position_id.to_le_bytes()
        ],
        bump = position.bump,
        has_one = owner,
        constraint = position.pool == stake_pool.key()
    )]
    pub position: Account<'info, StakePosition>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UnstakeTokens<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [STAKE_POOL_SEED, mint.key().as_ref()],
        bump = stake_pool.bump,
        has_one = mint,
        has_one = stake_vault,
        has_one = reward_vault
    )]
    pub stake_pool: Account<'info, StakePool>,

    #[account(
        mut,
        seeds = [STAKE_VAULT_SEED, mint.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = stake_pool
    )]
    pub stake_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [REWARD_VAULT_SEED, mint.key().as_ref()],
        bump = stake_pool.reward_vault_bump
    )]
    pub reward_vault: SystemAccount<'info>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = owner
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            POSITION_SEED,
            stake_pool.key().as_ref(),
            owner.key().as_ref(),
            &position.position_id.to_le_bytes()
        ],
        bump = position.bump,
        has_one = owner,
        constraint = position.pool == stake_pool.key()
    )]
    pub position: Account<'info, StakePosition>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MarkGraduated<'info> {
    pub signer: Signer<'info>,

    pub base_mint: Account<'info, Mint>,

    #[account(
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = protocol_config.bump
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    #[account(
        mut,
        seeds = [LAUNCH_SEED, base_mint.key().as_ref()],
        bump = launch_record.bump,
        has_one = base_mint
    )]
    pub launch_record: Account<'info, LaunchRecord>,
}

// -----------------------------------------------------------------------------
// State Accounts
// -----------------------------------------------------------------------------

#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub protocol_fee_bps: u16,
    pub total_launches: u64,
    pub paused: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct LaunchRecord {
    pub base_mint: Pubkey,
    pub dbc_pool: Pubkey,
    pub dbc_config: Pubkey,
    pub quote_mint: Pubkey,
    pub creator: Pubkey,
    pub fee_router: Pubkey,
    pub dex_pool: Pubkey,
    pub fee_sink: u8,
    pub profile_id: u8,
    pub created_at: i64,
    pub graduated: bool,
    pub total_fees_routed: u64,
    pub total_tokens_burned: u64,
    pub bump: u8,
    pub fee_router_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct StakePool {
    pub mint: Pubkey,
    pub creator: Pubkey,
    pub stake_vault: Pubkey,
    pub reward_vault: Pubkey,
    pub total_staked: u64,
    pub total_weighted_stake: u128,
    pub acc_reward_per_weight: u128,
    pub total_rewards_deposited: u64,
    pub total_rewards_claimed: u64,
    pub open_positions: u64,
    pub bump: u8,
    pub reward_vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct StakePosition {
    pub pool: Pubkey,
    pub owner: Pubkey,
    pub position_id: u64,
    pub amount: u64,
    pub lock_days: u16,
    pub multiplier_bps: u16,
    pub weighted_stake: u128,
    pub reward_debt: u128,
    pub created_at: i64,
    pub unlocks_at: i64,
    pub claimed_lamports: u64,
    pub closed: bool,
    pub bump: u8,
}

// -----------------------------------------------------------------------------
// Events
// -----------------------------------------------------------------------------

#[event]
pub struct ProtocolInitialized {
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub protocol_fee_bps: u16,
    pub timestamp: i64,
}

#[event]
pub struct ProtocolUpdated {
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub protocol_fee_bps: u16,
    pub paused: bool,
    pub timestamp: i64,
}

#[event]
pub struct TokenLaunched {
    pub launch_record: Pubkey,
    pub base_mint: Pubkey,
    pub dbc_pool: Pubkey,
    pub dbc_config: Pubkey,
    pub quote_mint: Pubkey,
    pub creator: Pubkey,
    pub fee_router: Pubkey,
    pub fee_sink: u8,
    pub profile_id: u8,
    pub launch_index: u64,
    pub timestamp: i64,
}

#[event]
pub struct FeesRoutedToPob {
    pub base_mint: Pubkey,
    pub cranker: Pubkey,
    pub total_swept: u64,
    pub protocol_cut: u64,
    pub staker_share: u64,
    pub acc_reward_per_weight: u128,
    pub timestamp: i64,
}

#[event]
pub struct CreatorFeesClaimed {
    pub base_mint: Pubkey,
    pub creator: Pubkey,
    pub total_swept: u64,
    pub protocol_cut: u64,
    pub creator_share: u64,
    pub timestamp: i64,
}

#[event]
pub struct BuybackFeesReleased {
    pub base_mint: Pubkey,
    pub creator: Pubkey,
    pub total_swept: u64,
    pub protocol_cut: u64,
    pub buyback_share: u64,
    pub timestamp: i64,
}

#[event]
pub struct BuybackBurnRecorded {
    pub base_mint: Pubkey,
    pub creator: Pubkey,
    pub tokens_burned: u64,
    pub total_tokens_burned: u64,
    pub timestamp: i64,
}

#[event]
pub struct LaunchGraduated {
    pub base_mint: Pubkey,
    pub dbc_pool: Pubkey,
    pub dex_pool: Pubkey,
    pub signer: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct StakePoolInitialized {
    pub pool: Pubkey,
    pub mint: Pubkey,
    pub creator: Pubkey,
    pub stake_vault: Pubkey,
    pub reward_vault: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct TokensStaked {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub position_id: u64,
    pub amount: u64,
    pub lock_days: u16,
    pub multiplier_bps: u16,
    pub weighted_stake: u128,
    pub unlocks_at: i64,
}

#[event]
pub struct RewardsDeposited {
    pub pool: Pubkey,
    pub depositor: Pubkey,
    pub lamports: u64,
    pub acc_reward_per_weight: u128,
    pub total_weighted_stake: u128,
}

#[event]
pub struct RewardsClaimed {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub lamports: u64,
}

#[event]
pub struct TokensUnstaked {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub principal: u64,
    pub rewards_paid_lamports: u64,
    pub timestamp: i64,
}

// -----------------------------------------------------------------------------
// Custom Errors
// -----------------------------------------------------------------------------

#[error_code]
pub enum ProtocolError {
    #[msg("Unauthorized signer for this Printr protocol operation.")]
    Unauthorized,
    #[msg("Printr protocol is currently paused.")]
    ProtocolPaused,
    #[msg("Protocol fee basis points exceed maximum allowed (2500 bps / 25%).")]
    FeeBpsTooHigh,
    #[msg("Invalid public key address (cannot be default zero pubkey).")]
    InvalidAddress,
    #[msg("Treasury account does not match ProtocolConfig.treasury.")]
    InvalidTreasury,
    #[msg("Invalid fee sink identifier. Expected 0..=4.")]
    InvalidFeeSink,
    #[msg("Invalid launch profile identifier. Expected 0..=3.")]
    InvalidProfileId,
    #[msg("Launch fee sink does not match this routing/claim action.")]
    InvalidFeeSinkForAction,
    #[msg("No routable SOL fees above the rent-exemption floor in FeeRouter.")]
    NoFeesToRoute,
    #[msg("Launch record is already marked as graduated.")]
    AlreadyGraduated,
    #[msg("Stake pool mint does not match the launch base mint.")]
    MintMismatch,
    #[msg("Invalid lock duration. Allowed Printr V2 tiers: 7, 14, 30, 60, 90, or 180 days.")]
    InvalidLockDuration,
    #[msg("Amount must be greater than zero.")]
    ZeroAmount,
    #[msg("Position is still locked. Early unstaking is not permitted under Proof of Belief.")]
    PositionStillLocked,
    #[msg("Staking position has already been closed.")]
    PositionAlreadyClosed,
    #[msg("No claimable SOL rewards available for this position.")]
    NothingToClaim,
    #[msg("Cannot distribute rewards while there are no active weighted stakers in the pool.")]
    NoActiveStakers,
    #[msg("Arithmetic overflow occurred during protocol calculation.")]
    MathOverflow,
}
