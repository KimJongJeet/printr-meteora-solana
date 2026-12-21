# Deploying `printr-protocol` (Unified Printr Anchor `0.31.1` Program)

This guide covers deploying Printr's own unified Solana smart contract (`programs/printr-protocol/`), initializing the global `ProtocolConfig` PDA, and activating live on-chain launch registration, immutable fee routing, and Proof-of-Belief (PoB) staking in the Printr web app.

---

## Architecture: Why Printr Owns Its Own Program AND Settles on Meteora DBC -> DAMM v2

Every major Solana trading terminal and aggregator (**Axiom, Photon, GMGN, BullX, DexScreener, Birdeye, and Jupiter**) maintains dedicated real-time indexers for audited Meteora Dynamic Bonding Curve (DBC) pools and Meteora DAMM v2 graduated liquidity pools.

By combining Printr's own **`printr-protocol`** Anchor `0.31.1` program with Meteora DBC -> DAMM v2 settlement:

1. **100% Instant Terminal & Aggregator Indexing:** Every Printr token is a standard SPL mint whose bonding curve executes on Meteora DBC and graduates automatically into permanent locked DAMM v2 liquidity — so **Axiom, Photon, GMGN, BullX, DexScreener, Birdeye, and Jupiter** index every coin from block 0 with zero custom integration delay.
2. **Full On-Chain Printr Protocol Ownership:** Every Printr launch atomically writes an immutable `LaunchRecord` PDA on **`printr-protocol`** (enabling zero-noise, 100% Printr-native discovery via `getProgramAccounts` without third-party token leakage).
3. **Trustless Fee Routing via `FeeRouter` PDA:** Each token's DBC `feeClaimer` is set to its deterministic **`FeeRouter` PDA** (`["fee_router", base_mint]`), enforcing the token's chosen fee sink on-chain:
   - **`0` (`stake_pool` / Proof-of-Belief):** Anyone can permissionlessly crank `route_fees_to_pob` to split `protocol_fee_bps` to `treasury` and stream the remainder straight into the token's PoB `reward_vault` PDA.
   - **`1` (`dev` / Creator):** Only `launch_record.creator` can sweep fees via `claim_creator_fees`.
   - **`2` (`buyback` / Buyback & Burn):** Creator releases SOL via `release_fees_for_buyback` for atomic market buyback + SPL burn, recorded via `record_buyback_burn`.
   - **`3` (`liquidity_pool` / LP Compound):** Auto-compounds post-graduation DAMM v2 fees back into liquidity.
   - **`4` (`none` / Zero Custom Fee):** Minimal protocol-only curve fee.
4. **Unified Proof-of-Belief Staking:** The same single program owns `StakePool`, SPL `stake_vault`, SOL `reward_vault`, and time-locked `StakePosition` PDAs (`7d=1.00x`, `14d=1.15x`, `30d=1.30x`, `60d=1.50x`, `90d=1.75x`, `180d=2.50x`, strict `Clock >= unlocks_at`).

---

## On-Chain Accounts & Canonical PDAs (All 7 PDAs)

| PDA / Account | Seeds | Size | Purpose |
|---|---|---|---|
| **`ProtocolConfig`** | `["protocol_config"]` | `84 B` | Singleton governance config: `authority`, `treasury`, `protocol_fee_bps` (max `2500` = 25%), `total_launches`, `paused`. |
| **`LaunchRecord`** | `["launch", base_mint]` | `261 B` | Immutable per-token registry linking `base_mint`, `dbc_pool`, `dbc_config`, `quote_mint`, `creator`, `fee_router`, `dex_pool`, `fee_sink`, `profile_id`, `graduated`, `total_fees_routed`, `total_tokens_burned`. |
| **`fee_router`** | `["fee_router", base_mint]` | `0 B` (SystemAccount) | Per-mint rent-exempt SOL vault PDA receiving Meteora DBC / DAMM v2 fees and splitting them per `LaunchRecord.fee_sink`. |
| **`StakePool`** | `["stake_pool", base_mint]` | `202 B` | Per-mint PoB staking accumulator (`PRECISION = 1e12`), totals, and vault authority. |
| **`stake_vault`** | `["stake_vault", base_mint]` | `165 B` (SPL TokenAccount) | Holds locked SPL principal tokens, owned by `StakePool` PDA. |
| **`reward_vault`** | `["reward_vault", base_mint]` | `0 B` (SystemAccount) | Rent-exempt SOL vault PDA holding accrued PoB staker rewards. |
| **`StakePosition`** | `["position", stake_pool, owner, position_id_u64_le]` | `150 B` | Individual immutable time-locked staking position with `reward_debt` snapshot. |

---

## Option A: 1-Click Zero-Install Deploy via Solana Playground (`beta.solpg.io`)

Recommended on Windows (no local BPF toolchain or `anchor.exe` required):

1. Open **[https://beta.solpg.io](https://beta.solpg.io)** and create a new **Anchor (Rust)** project named `printr-protocol`.
2. Replace `src/lib.rs` with the full contents of [`programs/printr-protocol/src/lib.rs`](../programs/printr-protocol/src/lib.rs).
3. Open `Cargo.toml` in Playground and verify dependencies:
   ```toml
   [dependencies]
   anchor-lang = "0.31.1"
   anchor-spl = "0.31.1"
   ```
4. Connect your Playground wallet (or Phantom) set to **Devnet** (or **Mainnet-Beta**) and ensure it has ~`3.5 SOL` for program deployment rent (`solana airdrop 4` on Devnet).
5. Click **Build** (Solana Playground automatically generates a fresh keypair and updates `declare_id!`).
6. Click **Deploy** and wait for confirmation.
7. Copy the deployed **Program ID** from the Playground terminal output.

---

## Option B: Deploy via Anchor `0.31.1` CLI (Linux / macOS / WSL2)

### 1. Prerequisites
- Rust (`rustup`), Solana CLI (`>= 2.0`), and Anchor CLI `0.31.1` (`avm install 0.31.1 && avm use 0.31.1`).
- Funded deployer keypair at `~/.config/solana/id.json` (~`3.5 SOL` on Devnet or Mainnet-Beta).

### 2. Sync Program ID & Build
```bash
cd programs/printr-protocol

# Generate/sync keypair and update declare_id! + Anchor.toml
anchor keys sync

# Compile SBF binary and generate Anchor 0.31.1 IDL
anchor build

# Inspect your deployed Program ID
anchor keys list
```

### 3. Deploy & Publish IDL
```bash
# Devnet
anchor deploy --provider.cluster devnet
anchor idl init --filepath target/idl/printr_protocol.json <YOUR_PROGRAM_ID> --provider.cluster devnet

# Mainnet-Beta (production)
anchor deploy --provider.cluster mainnet
anchor idl init --filepath target/idl/printr_protocol.json <YOUR_PROGRAM_ID> --provider.cluster mainnet
```

---

## Required Post-Deploy Step: Initialize `ProtocolConfig` (`initialize_protocol`)

Before any token launches can call `register_launch`, you **must** initialize the singleton `ProtocolConfig` PDA once using your protocol admin wallet.

### Method 1: Directly in Solana Playground (`beta.solpg.io`)
1. Open the **Test** (wrench) tab in Solana Playground.
2. Expand **`initializeProtocol`**.
3. Enter arguments:
   - **`treasury`**: Your Printr protocol treasury wallet PublicKey (receives `protocol_fee_bps` of routed fees).
   - **`protocolFeeBps`**: Basis points (`0` to `2500`, e.g. `1000` = `10%` of routed fees to treasury, `90%` to PoB stakers / creator / buyback; or `0` for 100% pass-through).
4. Keep **`protocolConfig`** auto-resolved (`["protocol_config"]`), **`authority`** = your connected wallet, **`systemProgram`** = `11111111111111111111111111111111`.
5. Click **Test** and confirm the transaction.

### Method 2: Via Node.js + `buildInitializeProtocolTx`
```ts
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { buildInitializeProtocolTx } from './src/lib/solana/printr-protocol';

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
const authority = Keypair.fromSecretKey(Uint8Array.from(/* your deployer keypair */));
const programId = new PublicKey('<YOUR_DEPLOYED_PROGRAM_ID>');
const treasury = new PublicKey('<YOUR_TREASURY_WALLET>');

const tx = await buildInitializeProtocolTx({
  connection,
  authority: authority.publicKey,
  treasury,
  protocolFeeBps: 1000, // 10% protocol cut of routed fees (max 2500 = 25%)
  programId,
});
tx.sign(authority);
const sig = await connection.sendRawTransaction(tx.serialize());
await connection.confirmTransaction(sig, 'confirmed');
console.log('ProtocolConfig initialized:', sig);
```

To adjust `treasury`, `protocol_fee_bps`, or emergency `paused` later, call `update_protocol` from the same `authority` wallet.

---

## Activate Live On-Chain Protocol in Printr (Local & Vercel)

Setting **`NEXT_PUBLIC_PRINTR_PROGRAM_ID`** activates **both**:
- Atomic `LaunchRecord` registration + `FeeRouter` PDA fee routing + on-chain Printr Launch Discovery
- Proof-of-Belief (PoB) On-Chain Staking (`pob-staking.ts` automatically prefers `NEXT_PUBLIC_PRINTR_PROGRAM_ID`)

### Local Development (`.env.local`)
```env
NEXT_PUBLIC_PRINTR_PROGRAM_ID=<YOUR_DEPLOYED_PROGRAM_ID>
```

### Vercel (Production & Preview)
1. Open **Vercel Dashboard -> Project Settings -> Environment Variables**.
2. Add:
   - **Key:** `NEXT_PUBLIC_PRINTR_PROGRAM_ID`
   - **Value:** `<YOUR_DEPLOYED_PROGRAM_ID>`
   - **Environments:** Production, Preview, Development
3. Trigger a redeploy (`vercel --prod` or push to `main`).

---

## Verification & Smoke Test Checklist

1. **Offline Byte-Size & Borsh Suite:**
   ```bash
   node scripts/verify-printr-protocol.mjs
   ```
   Confirms 32-byte Program ID, all 30 Anchor `0.31.1` SHA-256 discriminators, all 7 PDAs, Borsh roundtrip decoding (`ProtocolConfig=84B`, `LaunchRecord=261B`), and atomic `createPoolWithFirstBuyTx + register_launch <= 1232 bytes`.
2. **Launch Smoke Test (Devnet):**
   - Launch a coin on `/launch` with `Proof of Belief (Staking)` fee sink.
   - Verify the Launch Receipt displays the derived **`Fee Router` PDA** and the pool tx includes `register_launch` on Solana Explorer.
   - Verify the coin immediately appears in `/` and `/pulse` directly from `fetchOnChainPrintrLaunches`.
3. **Fee Routing & PoB Staking Smoke Test:**
   - Open `/trade/<mint>` -> **STAKING (PoB)** tab -> initialize stake pool & stake a small token amount (`7d` lock).
   - Send a small test SOL transfer (or execute swaps + claim DBC fees) into the token's `FeeRouter` PDA.
   - Click **`ROUTE FEES TO STAKERS`** (`route_fees_to_pob`), confirm `treasury` receives `protocol_fee_bps` and `reward_vault` receives the remainder, then claim staker SOL via **`CLAIM REWARDS`**.
