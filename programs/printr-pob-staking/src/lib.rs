use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("PoBStak111111111111111111111111111111111111");

/// Fixed-point reward accumulator precision (1e12).
pub const PRECISION: u128 = 1_000_000_000_000u128;

/// Denominator for lock-tier multiplier basis points (100 = 1.00x, 250 = 2.50x).
pub const MULTIPLIER_DENOM: u128 = 100u128;

/// Seconds per calendar day used to enforce immutable lock periods.
pub const SECONDS_PER_DAY: i64 = 86_400;

/// PDA seed prefixes.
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
        _ => err!(PobError::InvalidLockDuration),
    }
}

#[program]
pub mod printr_pob_staking {
    use super::*;

    /// Initializes the per-mint Proof-of-Belief StakePool PDA, its SPL `stake_vault` PDA
    /// (owned by `stake_pool`), and its system-owned SOL `reward_vault` PDA (funded to
    /// rent-exemption so full reward claims never violate Solana's rent floor).
    pub fn initialize_stake_pool(ctx: Context<InitializeStakePool>) -> Result<()> {
        let rent_min = Rent::get()?.minimum_balance(0);
        let current_vault_lamports = ctx.accounts.reward_vault.lamports();
        if current_vault_lamports < rent_min {
            let needed = rent_min
                .checked_sub(current_vault_lamports)
                .ok_or(PobError::MathOverflow)?;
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

        emit!(StakePoolInitialized {
            pool: stake_pool.key(),
            mint: stake_pool.mint,
            creator: stake_pool.creator,
            stake_vault: stake_pool.stake_vault,
            reward_vault: stake_pool.reward_vault,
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
        require!(amount > 0, PobError::ZeroAmount);
        let multiplier_bps = resolve_multiplier_bps(lock_days)?;

        let now = Clock::get()?.unix_timestamp;
        let lock_seconds = (lock_days as i64)
            .checked_mul(SECONDS_PER_DAY)
            .ok_or(PobError::MathOverflow)?;
        let unlocks_at = now
            .checked_add(lock_seconds)
            .ok_or(PobError::MathOverflow)?;

        let weighted_stake = (amount as u128)
            .checked_mul(multiplier_bps as u128)
            .ok_or(PobError::MathOverflow)?
            .checked_div(MULTIPLIER_DENOM)
            .ok_or(PobError::MathOverflow)?;

        let stake_pool = &mut ctx.accounts.stake_pool;
        let reward_debt = weighted_stake
            .checked_mul(stake_pool.acc_reward_per_weight)
            .ok_or(PobError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(PobError::MathOverflow)?;

        // Update state prior to CPI (checks-effects-interactions).
        stake_pool.total_staked = stake_pool
            .total_staked
            .checked_add(amount)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.total_weighted_stake = stake_pool
            .total_weighted_stake
            .checked_add(weighted_stake)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.open_positions = stake_pool
            .open_positions
            .checked_add(1)
            .ok_or(PobError::MathOverflow)?;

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

    /// Deposits native SOL fee revenue into the pool's `reward_vault` PDA and distributes
    /// it proportionally across all currently active weighted stakers via `acc_reward_per_weight`.
    pub fn deposit_rewards(ctx: Context<DepositRewards>, lamports: u64) -> Result<()> {
        require!(lamports > 0, PobError::ZeroAmount);

        let stake_pool = &mut ctx.accounts.stake_pool;
        require!(stake_pool.total_weighted_stake > 0, PobError::NoActiveStakers);

        let reward_delta = (lamports as u128)
            .checked_mul(PRECISION)
            .ok_or(PobError::MathOverflow)?
            .checked_div(stake_pool.total_weighted_stake)
            .ok_or(PobError::MathOverflow)?;

        stake_pool.acc_reward_per_weight = stake_pool
            .acc_reward_per_weight
            .checked_add(reward_delta)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.total_rewards_deposited = stake_pool
            .total_rewards_deposited
            .checked_add(lamports)
            .ok_or(PobError::MathOverflow)?;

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
        require!(!position.closed, PobError::PositionAlreadyClosed);

        let stake_pool = &mut ctx.accounts.stake_pool;
        let accumulated = position
            .weighted_stake
            .checked_mul(stake_pool.acc_reward_per_weight)
            .ok_or(PobError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(PobError::MathOverflow)?;

        let pending_u128 = accumulated
            .checked_sub(position.reward_debt)
            .ok_or(PobError::MathOverflow)?;
        let pending = u64::try_from(pending_u128).map_err(|_| PobError::MathOverflow)?;
        require!(pending > 0, PobError::NothingToClaim);

        // Preserve rent-exemption floor on the system-owned reward_vault PDA.
        let rent_min = Rent::get()?.minimum_balance(0);
        let available = ctx.accounts.reward_vault.lamports().saturating_sub(rent_min);
        let payout = pending.min(available);
        require!(payout > 0, PobError::NothingToClaim);

        position.reward_debt = accumulated;
        position.claimed_lamports = position
            .claimed_lamports
            .checked_add(payout)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.total_rewards_claimed = stake_pool
            .total_rewards_claimed
            .checked_add(payout)
            .ok_or(PobError::MathOverflow)?;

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
        require!(!position.closed, PobError::PositionAlreadyClosed);

        let now = Clock::get()?.unix_timestamp;
        require!(now >= position.unlocks_at, PobError::PositionStillLocked);

        let stake_pool = &mut ctx.accounts.stake_pool;
        let accumulated = position
            .weighted_stake
            .checked_mul(stake_pool.acc_reward_per_weight)
            .ok_or(PobError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(PobError::MathOverflow)?;

        let pending_u128 = accumulated
            .checked_sub(position.reward_debt)
            .ok_or(PobError::MathOverflow)?;
        let pending = u64::try_from(pending_u128).map_err(|_| PobError::MathOverflow)?;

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
            .ok_or(PobError::MathOverflow)?;
        position.closed = true;

        stake_pool.total_staked = stake_pool
            .total_staked
            .checked_sub(principal)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.total_weighted_stake = stake_pool
            .total_weighted_stake
            .checked_sub(weight)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.open_positions = stake_pool
            .open_positions
            .checked_sub(1)
            .ok_or(PobError::MathOverflow)?;
        stake_pool.total_rewards_claimed = stake_pool
            .total_rewards_claimed
            .checked_add(payout)
            .ok_or(PobError::MathOverflow)?;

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
}

// -----------------------------------------------------------------------------
// Instruction Accounts
// -----------------------------------------------------------------------------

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

// -----------------------------------------------------------------------------
// State Accounts
// -----------------------------------------------------------------------------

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
pub enum PobError {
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
    #[msg("Cannot deposit rewards while there are no active weighted stakers in the pool.")]
    NoActiveStakers,
    #[msg("Arithmetic overflow occurred during staking calculation.")]
    MathOverflow,
}
