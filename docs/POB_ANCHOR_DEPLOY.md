# Deploying Printr Proof-of-Belief (PoB) Anchor Staking Program

This guide walks through compiling, deploying, and activating the `printr_pob_staking` Anchor `0.31.1` smart contract (`programs/printr-pob-staking/`) on **Solana Devnet** or **Mainnet-Beta**, and switching the Printr web app from Companion Vault mode into live **Anchor On-Chain PoB Vault (PDA)** mode.

---

## Architecture Summary

| Account / PDA | Seeds | Purpose |
|---|---|---|
| **`StakePool`** | `["stake_pool", mint]` | Per-mint pool config, weighted stake accumulator (`PRECISION = 1e12`), reward counters, and vault authority. |
| **`stake_vault`** | `["stake_vault", mint]` | SPL Token Account holding locked principal tokens, owned by `StakePool` PDA. |
| **`reward_vault`** | `["reward_vault", mint]` | System-owned SOL vault PDA (kept permanently rent-exempt) receiving and disbursing SOL fee rewards. |
| **`StakePosition`** | `["position", stake_pool, owner, position_id_le_u64]` | Individual user lock position enforcing fixed Printr V2 tiers (`7d=1.0x`, `14d=1.15x`, `30d=1.3x`, `60d=1.5x`, `90d=1.75x`, `180d=2.5x`) with **no early unstaking**. |

---

## Option A: Deploy via Anchor CLI (Linux / macOS / WSL2)

### 1. Prerequisites
- Rust toolchain (`rustup`), Solana CLI (`>= 2.0`), and Anchor CLI `0.31.1` (`avm install 0.31.1 && avm use 0.31.1`).
- A funded deployer keypair at `~/.config/solana/id.json` (~`2.5 SOL` on Devnet via `solana airdrop 3 --url devnet`, or Mainnet SOL).

### 2. Sync Program ID & Build
```bash
cd programs/printr-pob-staking

# Generate / sync a fresh keypair and update declare_id! + Anchor.toml
anchor keys sync

# Compile BPF SBF program & generate IDL
anchor build
```

Verify the generated Program ID:
```bash
anchor keys list
# Example output: printr_pob_staking: <YOUR_DEPLOYED_PROGRAM_ID>
```

### 3. Deploy to Devnet (or Mainnet-Beta)
```bash
# Devnet
anchor deploy --provider.cluster devnet

# Mainnet-Beta (when ready for production)
anchor deploy --provider.cluster mainnet
```

### 4. Publish On-Chain IDL (Optional, Recommended for Explorer Inspection)
```bash
anchor idl init --filepath target/idl/printr_pob_staking.json <YOUR_DEPLOYED_PROGRAM_ID> --provider.cluster devnet
```

---

## Option B: Zero-Install Deploy via Solana Playground (`beta.solpg.io`)

Ideal on Windows machines where local BPF toolchains or `anchor.exe` are restricted by App Control:

1. Open **[https://beta.solpg.io](https://beta.solpg.io)** and create a new **Anchor (Rust)** project named `printr-pob-staking`.
2. Replace `src/lib.rs` with the contents of `programs/printr-pob-staking/src/lib.rs`.
3. Confirm `Cargo.toml` includes `anchor-lang = "0.31.1"` and `anchor-spl = "0.31.1"`.
4. Connect a Playground wallet (or Phantom) set to **Devnet** and request Devnet SOL (`solana airdrop 2`).
5. Click **Build** (Playground automatically updates `declare_id!`), then click **Deploy**.
6. Copy the deployed **Program ID** printed in the Playground console.

---

## Enabling Live On-Chain PoB Staking in Printr (Local & Vercel)

Once deployed, set a single environment variable to activate live Anchor PDA execution across `PobStakingPanel.tsx`:

### Local (`.env.local`)
```env
NEXT_PUBLIC_POB_STAKING_PROGRAM_ID=<YOUR_DEPLOYED_PROGRAM_ID>
```

### Vercel Production / Preview
1. Open **Vercel Dashboard -> Project Settings -> Environment Variables**.
2. Add:
   - **Key:** `NEXT_PUBLIC_POB_STAKING_PROGRAM_ID`
   - **Value:** `<YOUR_DEPLOYED_PROGRAM_ID>`
   - **Environments:** Production, Preview, Development
3. Trigger a redeploy (`vercel --prod` or Git push).

---

## Post-Deploy Smoke Test Checklist

1. Navigate to any real on-chain Printr token (`/trade/<mint>`) and open the **STAKING (PoB)** tab.
2. Confirm the top banner displays **`ANCHOR ON-CHAIN PoB VAULT (LIVE PDA)`**.
3. Expand **Contract Inspector** and verify `Program ID`, `StakePool PDA`, `StakeVault PDA`, and `RewardVault PDA` match your deployed program on Solana Explorer.
4. Click **`INITIALIZE ON-CHAIN STAKE POOL`** and approve the wallet transaction.
5. Stake a small SPL balance with a `7d` (`1.0x`) lock and verify the `StakePosition` PDA appears with a live Explorer link.
6. In **Contract Inspector**, deposit `0.01 SOL` via **`DEPOSIT SOL REWARDS`** and verify your position's **Claimable SOL** updates immediately and can be claimed via **`CLAIM REWARDS`**.
