# Meteora Dynamic Bonding Curve (DBC) & DAMM v2 Architecture for Printr on Solana

> **Verification Basis:** All package versions, TypeScript interfaces, enum values, constants, and validation rules in this document were verified directly against the published `@meteora-ag/dynamic-bonding-curve-sdk@2.0.1` package (`dist/index.d.ts`, `dist/swapQuote-DitxSvkY.d.ts`, `docs.md`, `CHANGELOG.md`), `MeteoraAg/meteora-invent/scaffolds/fun-launch`, npm registry metadata, and live Solana Devnet JSON-RPC (`getMultipleAccounts`).

---

## 1. Verified Package Versions & Dependency Compatibility

### 1.1 Recommended `package.json` Dependency Matrix

| Package | Latest on npm | **Pinned Version for Printr** | Notes / Compatibility |
| :--- | :--- | :--- | :--- |
| `@meteora-ag/dynamic-bonding-curve-sdk` | `2.0.1` | `^2.0.1` | Core DBC SDK (syncs with on-chain DBC `0.2.2` & DAMM v2 `0.2.5`). |
| `@meteora-ag/cp-amm-sdk` | `1.5.1` | `^1.5.1` | Optional: needed only for post-graduation DAMM v2 swaps / LP fee claims directly against graduated pools. |
| `@solana/web3.js` | `3.2.1` | **`^1.98.4` (or `1.99.0`)** | **CRITICAL: DO NOT install v2/v3!** DBC SDK (`^1.98.0`), Anchor (`^1.69.0`), SPL-Token (`^1.95.5`), and Wallet Adapter (`^1.99.0`) all require **v1.x**. |
| `@solana/spl-token` | `0.4.15` | `^0.4.15` | Used for `NATIVE_MINT`, ATA derivation, and `createBurnInstruction` (Buyback & Burn). |
| `@coral-xyz/anchor` | `0.32.1` | **`^0.31.1`** | Pin `0.31.x` to match DBC SDK's `^0.31.0` range and prevent duplicate Anchor copies in `node_modules`. |
| `@solana/wallet-adapter-base` | `0.9.28` | `^0.9.28` | Core adapter types & `WalletAdapterNetwork`. |
| `@solana/wallet-adapter-react` | `0.15.40` | `^0.15.40` | `ConnectionProvider`, `WalletProvider`, `useWallet`, `useConnection`. |
| `@solana/wallet-adapter-react-ui` | `0.9.40` | `^0.9.40` | `WalletModalProvider`, `WalletMultiButton`, default CSS. |
| `@solana/wallet-adapter-wallets` | `0.19.40` | `^0.19.40` | `PhantomWalletAdapter`, `SolflareWalletAdapter`, etc. |
| `bn.js` | `5.2.5` | `^5.2.5` | Required for all `u64` / `u128` / Q64 `BN` amounts (`@types/bn.js: ^5.2.0`). |
| `decimal.js` | `10.6.0` | `^10.6.0` | High-precision price/MC math matching DBC SDK internals. |

> **Windows PowerShell Note:** Always run `npm.cmd` and `npx.cmd` (never bare `npm`/`npx`) to avoid PowerShell script execution policy errors.
>
> **Next.js Client Bundling Note:** `@coral-xyz/anchor` and `@solana/web3.js` reference Node builtins (`fs`, `path`, `crypto`, `stream`). Configure `next.config.ts` with `webpack` fallbacks (`fs: false, net: false, tls: false`) or build heavy DBC transactions inside Next.js Route Handlers (`/api/tx/*`) while returning unsigned base64 `Transaction` payloads for client-side wallet signing (the same pattern proven in `fun-launch`).

---

## 2. On-Chain Program IDs, Quote Mints & Devnet vs Mainnet Behavior

### 2.1 Core Meteora Program IDs (Identical on Mainnet-Beta & Devnet)

| Constant (exported from SDK) | Address | Devnet Verified | Role |
| :--- | :--- | :--- | :--- |
| `DYNAMIC_BONDING_CURVE_PROGRAM_ID` | `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN` | **LIVE** (executable) | Meteora DBC Program (curve creation, swaps, fees, migration). |
| `DAMM_V2_PROGRAM_ID` | `cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG` | **LIVE** (executable) | Meteora DAMM v2 (CP-AMM) — graduation target for all new DBC configs. |
| `DAMM_V1_PROGRAM_ID` | `Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB` | Legacy | **Deprecated** — new configs/pools with `MigrationOption.MET_DAMM` are rejected on-chain & by SDK v2.0.1. |
| `LOCKER_PROGRAM_ID` | `LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn` | Active | Meteora Token Locker for `lockedVesting` token schedules. |
| `METAPLEX_PROGRAM_ID` | `metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s` | Active | Metaplex Token Metadata (used when `TokenType.SPLToken`). |
| `VAULT_PROGRAM_ID` | `24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi` | Legacy | Dynamic Vault (DAMM v1 only). |
| `BASE_ADDRESS` | `HWzXGcGHy4tcpYfaRDCyLNzXqBTv3E6BttpCH2vJxArv` | Constant | Fixed PDA seed base for DAMM v2 pool authority. |

### 2.2 DAMM v2 Migration Config Keys (`DAMM_V2_MIGRATION_FEE_ADDRESS[i]`)

All `DAMM_V2_MIGRATION_FEE_ADDRESS` keys are identical on Mainnet-Beta and Devnet (verified live on Devnet RPC, owned by `cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG`):

| Enum Member | Index | Post-Graduation Fee | On-Chain DAMM v2 Config Address |
| :--- | :---: | :--- | :--- |
| `MigrationFeeOption.FixedBps25` | `0` | `0.25%` fixed | `7F6dnUcRuyM2TwR8myT1dYypFXpPSxqwKNSFNkxyNESd` |
| `MigrationFeeOption.FixedBps30` | `1` | `0.30%` fixed | `2nHK1kju6XjphBLbNxpM5XRGFj7p9U8vvNzyZiha1z6k` |
| `MigrationFeeOption.FixedBps100` | `2` | `1.00%` fixed | `Hv8Lmzmnju6m7kcokVKvwqz7QPmdX9XfKjJsXz8RXcjp` |
| `MigrationFeeOption.FixedBps200` | `3` | `2.00%` fixed | `2c4cYd4reUYVRAB9kUUkrq55VPyy2FNQ3FDL4o12JXmq` |
| `MigrationFeeOption.FixedBps400` | `4` | `4.00%` fixed | `AkmQWebAwFvWk55wBoCr5D62C6VVDTzi84NJuD9H7cFD` |
| `MigrationFeeOption.FixedBps600` | `5` | `6.00%` fixed | `DbCRBj8McvPYHJG1ukj8RE15h2dCNUdTAESG49XpQ44u` |
| `MigrationFeeOption.Customizable` | `6` | Custom `10..1000 bps`, Compounding, or MC Fee Scheduler | `A8gMrEPJkacWkcb3DGwtJwTe16HktSEfvwtuDh2MCtck` |

> **Recommended Default for Printr V2:** Use `MigrationFeeOption.Customizable` (`6`) with `MigrationOption.MET_DAMM_V2` (`1`) whenever the creator customizes post-graduation fees, enables LP Compounding, or uses Market-Cap Fee Scheduling. For simple fixed-fee profiles (`0.25%`–`6%`), `FixedBps*` options work with zero extra `migratedPoolFee` configuration.

### 2.3 Supported Quote Mints (Mainnet vs Devnet)

| Asset | Decimals | Mainnet-Beta Mint | Devnet Mint | Notes |
| :--- | :---: | :--- | :--- | :--- |
| **WSOL (`NATIVE_MINT`)** | `9` | `So11111111111111111111111111111111111111112` | `So11111111111111111111111111111111111111112` | Native SOL auto-wrapped/unwrapped by SDK during swaps & fee claims. **Default quote asset.** |
| **USDC** | `6` | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` | Verified live SPL mint on Devnet. Requires user to hold Devnet USDC (faucet) to trade. |

### 2.4 Critical Devnet vs Mainnet Operational Differences

1. **Market Cap Units in `buildCurveWithMarketCap`:** `initialMarketCap` and `migrationMarketCap` are expressed **in QUOTE TOKEN units** (SOL for WSOL pools, USDC for USDC pools) — **NOT USD**!
   - Example: If a creator chooses a `$4,000` starting MC and `$69,000` graduation MC on a SOL-quoted pool when `SOL = $150`, pass `initialMarketCap: 4000 / 150` (`26.67` SOL) and `migrationMarketCap: 69000 / 150` (`460` SOL).
   - On **Devnet**, offer a **"Devnet Fast-Test Mode"** toggle (e.g., `initialMarketCap: 1` SOL, `migrationMarketCap: 5` SOL — so graduation requires only ~`2–3` Devnet SOL!) so anyone can test full launch -> buy -> sell -> graduate -> claim fees with a single Devnet faucet airdrop.
2. **Graduation Keeper (Automated vs Manual):**
   - On **Mainnet-Beta**, Meteora's keeper automatically calls `migrateToDammV2` shortly after `quoteReserve >= migrationQuoteThreshold`.
   - On **Devnet**, automated migration may lag or require manual triggering. Expose a permissionless **"Graduate to DAMM v2"** button in the Token Terminal whenever `progress >= 1.0 && poolState.isMigrated === 0` calling `client.migration.migrateToDammV2({ payer, pool })` (or link to `https://migrator.meteora.ag`).
3. **RPC Pool Discovery (`getPools()` vs Filtered Queries):**
   - Calling `client.state.getPools()` runs an unfiltered `getProgramAccounts` across *every* DBC pool on Solana (thousands on Devnet, tens of thousands on Mainnet) — public RPCs will throttle or reject it.
   - **Printr Architecture Rule:** Always discover pools via:
     1. `client.state.getPoolsByConfig(configAddress)` for Printr's canonical shared Launch Profile configs, AND
     2. A lightweight Printr Pool Registry (Next.js API / JSON or SQLite/KV store + `localStorage` cache) storing `{ poolAddress, baseMint, configAddress, profileId, network, createdAt }` for custom per-launch configs, hydrated live from RPC via `client.state.getPool(poolAddress)` / `getPoolByBaseMint(baseMint)`.
4. **Metaplex On-Chain Metadata String Limits:**
   - `name`: max **32 bytes**
   - `symbol`: max **10 bytes**
   - `uri`: max **200 bytes** (NEVER pass a base64 `data:application/json` URI directly on-chain — it exceeds 200 bytes and will fail! Always host JSON at a short URL like `/api/metadata/<mint>` or IPFS/Arweave).

---

## 3. `@meteora-ag/dynamic-bonding-curve-sdk@2.0.1` Verified API Reference

### 3.1 Critical Breaking Changes (v1.x -> v2.0.1)

Many online tutorials and older scaffolds target `v1.1–v1.5.7`. **Do not use deprecated v1 patterns.** Exact v2.0.1 updates:

| Old (v1.x — BROKEN in v2.0.1) | Current (`@meteora-ag/dynamic-bonding-curve-sdk@2.0.1`) |
| :--- | :--- |
| `DynamicBondingCurveClient.create(conn, 'confirmed')` | `new DynamicBondingCurveClient(conn, 'confirmed')` |
| `client.pool.createPool(...)` | `client.creator.createPool(...)` |
| `client.pool.createPoolWithFirstBuy(...)` | `client.creator.createPoolWithFirstBuy(...)` |
| `client.pool.createConfigAndPool(...)` | `client.partner.createConfigAndPool(...)` |
| `client.pool.createConfigAndPoolWithFirstBuy(...)` | `client.partner.createConfigAndPoolWithFirstBuy(...)` |
| `client.partner.createConfig(...)` | `client.partner.createConfig2(...)` (`createConfig` is deprecated) |
| `pool.baseMint`, `pool.quoteReserve`, `pool.config` | **`pool.poolState.baseMint`**, **`pool.poolState.quoteReserve`**, **`pool.poolState.config`** |
| `client.state.getPoolCurveProgress(pool)` | `client.state.getPoolQuoteTokenCurveProgress(pool)` & `getPoolBaseTokenCurveProgress(pool)` |
| `TokenType.SPL` | `TokenType.SPLToken` (`0`) |
| `TokenUpdateAuthorityOption` / `tokenUpdateAuthority` | `TokenAuthorityOption` / `token.tokenAuthorityOption` (in `buildCurve*`) |
| `MigrationOption.MET_DAMM` (DAMM v1) | **Rejected** for new configs/pools — must use `MigrationOption.MET_DAMM_V2` (`1`) |
| `BaseFeeMode.RateLimiter` | **Rejected** for new configs/pools — use `FeeSchedulerLinear` (`0`) or `FeeSchedulerExponential` (`1`) |
| `tempWSolAcc` in `claimCreatorTradingFee` | Removed — SDK derives a temporary WSOL account internally and unwraps SOL straight to `receiver` |
| `virtualPool` field in migration/surplus params | Renamed to `pool` across `MigrateToDammV2Params`, `CreateLockerParams`, `WithdrawLeftoverParams`, `CreatorWithdrawSurplusParams`, `PartnerWithdrawSurplusParams`, `TransferPoolCreatorParams`, `WithdrawMigrationFeeParams` |

### 3.2 `DynamicBondingCurveClient` Service Map

```ts
const client = new DynamicBondingCurveClient(connection, 'confirmed');
```

| Service | Verified Methods in v2.0.1 |
| :--- | :--- |
| **`client.partner`** | `createConfig2`, `createConfig` *(deprecated)*, `createConfigWithTransferHook`, `createConfigAndPool`, `createConfigAndPoolWithFirstBuy`, `createConfigAndPoolWithTransferHook`, `createConfigAndPoolWithFirstBuyWithTransferHook`, `createPartnerMetadata`, `claimPartnerTradingFee`, `claimPartnerTradingFeeToReceiver`, `claimPartnerTradingFee2` *(transfer-hook)*, `partnerWithdrawSurplus`, `partnerWithdrawMigrationFee`, `claimPartnerPoolCreationFee` |
| **`client.creator`** | `createPool`, `createPoolWithFirstBuy`, `createPoolWithPartnerAndCreatorFirstBuy`, `createPoolWithTransferHook`, `createPoolWithFirstBuyWithTransferHook`, `createPoolWithPartnerAndCreatorFirstBuyWithTransferHook`, `createPoolMetadata`, `claimCreatorTradingFee`, `claimCreatorTradingFeeToReceiver`, `claimCreatorTradingFee2` *(transfer-hook)*, `creatorWithdrawSurplus`, `creatorWithdrawMigrationFee`, `transferPoolCreator` |
| **`client.pool`** | `swap`, `swap2`, `swap2WithTransferHook`, `swapQuote`, `swapQuote2`, `getQuoteFromInputAmount`, `getQuoteFromOutputAmount` |
| **`client.migration`** | `migrateToDammV2`, `createLocker`, `withdrawLeftover` *(plus legacy DAMM v1 methods)* |
| **`client.state`** | `getPools`, `getPoolsByConfig`, `getPoolsByCreator`, `getPool`, `getPoolWithKind`, `getPoolByBaseMint`, `getPoolConfig`, `getPoolConfigWithKind`, `getPoolConfigs`, `getPoolConfigsByOwner`, `getPoolMigrationQuoteThreshold`, `getPoolQuoteTokenCurveProgress`, `getPoolBaseTokenCurveProgress`, `getPoolFeeMetrics`, `getPoolFeeBreakdown`, `getPoolsFeesByConfig`, `getPoolsFeesByCreator`, `getPoolSurplus`, `getPoolMetadata`, `getPartnerMetadata`, `getTokenBadge` |

### 3.3 Core Enums (Exact Numeric Values from `swapQuote-DitxSvkY.d.ts`)

```ts
enum ActivationType { Slot = 0, Timestamp = 1 }
enum TokenType { SPLToken = 0, Token2022 = 1 }
enum TokenDecimal { SIX = 6, SEVEN = 7, EIGHT = 8, NINE = 9 }
enum CollectFeeMode { QuoteToken = 0, OutputToken = 1 }
enum MigratedCollectFeeMode { QuoteToken = 0, OutputToken = 1, Compounding = 2 }
enum DammV2DynamicFeeMode { Disabled = 0, Enabled = 1 }
enum DammV2BaseFeeMode {
  FeeTimeSchedulerLinear = 0,
  FeeTimeSchedulerExponential = 1,
  RateLimiter = 2,
  FeeMarketCapSchedulerLinear = 3,
  FeeMarketCapSchedulerExponential = 4,
}
enum MigrationOption { MET_DAMM = 0 /* deprecated */, MET_DAMM_V2 = 1 }
enum BaseFeeMode { FeeSchedulerLinear = 0, FeeSchedulerExponential = 1, RateLimiter = 2 /* deprecated */ }
enum MigrationFeeOption {
  FixedBps25 = 0, FixedBps30 = 1, FixedBps100 = 2, FixedBps200 = 3,
  FixedBps400 = 4, FixedBps600 = 5, Customizable = 6,
}
enum TokenAuthorityOption {
  CreatorUpdateAuthority = 0,
  Immutable = 1,
  PartnerUpdateAuthority = 2,
  CreatorUpdateAndMintAuthority = 3, // Transfer-hook configs only
  PartnerUpdateAndMintAuthority = 4, // Transfer-hook configs only
}
enum SwapMode { ExactIn = 0, PartialFill = 1, ExactOut = 2 }
```

### 3.4 Mandatory On-Chain Validation Constraints (Hard Protocol Rules)

Violation of any rule below throws inside `buildCurve*` / `validateConfigParameters` or fails simulation on-chain:

1. **Pre-Graduation Fee Bounds:** `MIN_FEE_BPS = 25` (`0.25%`) to `MAX_FEE_BPS = 9900` (`99.00%`). Both `startingFeeBps` and `endingFeeBps` must be `>= 25` and `<= 9900`, with `startingFeeBps >= endingFeeBps`.
2. **Protocol Fee Share:** `PROTOCOL_FEE_PERCENT = 20` (Meteora always receives `20%` of DBC trading fees; the remaining `80%` is split between Partner and Creator using `creatorTradingFeePercentage` from `0` to `100`).
3. **10% Minimum Day-1 Locked Migrated Liquidity (`MIN_LOCKED_LIQUIDITY_BPS = 1000`):** At 86,400s post-migration, permanently locked LP + still-vesting LP MUST total `>= 10%` of migrated liquidity.
4. **LP Distribution Must Sum to `100`:**
   `partnerLiquidityPercentage + partnerPermanentLockedLiquidityPercentage + (partnerLiquidityVestingInfoParams?.vestingPercentage ?? 0) + creatorLiquidityPercentage + creatorPermanentLockedLiquidityPercentage + (creatorLiquidityVestingInfoParams?.vestingPercentage ?? 0) === 100`.
5. **Post-Graduation DAMM v2 Custom Fee Bounds:** When `migrationFeeOption === MigrationFeeOption.Customizable` (`6`), `migratedPoolFee.poolFeeBps` MUST be between `10` (`0.10%`) and `1000` (`10.00%`).
   - If `collectFeeMode === MigratedCollectFeeMode.Compounding` (`2`), `compoundingFeeBps` must be `0..10_000` (`10_000` = 100% of fees compound back into LP; `0` = fees collected in quote token). Otherwise `compoundingFeeBps` must be `0`.
   - If `marketCapFeeSchedulerParams` is provided, `baseFeeMode` must be `FeeMarketCapSchedulerLinear` (`3`) or `FeeMarketCapSchedulerExponential` (`4`), `endingBaseFeeBps < poolFeeBps`, and `priceMultiple > 1`.
6. **Base Token Decimals:** Must be `6`, `7`, `8`, or `9` (`TokenDecimal`). Quote decimals can be any valid SPL decimal (e.g. `9` for WSOL, `6` for USDC).
7. **Transaction Size Limit (`1232 bytes`):** `client.partner.createConfigAndPool(...)` packs both config + pool into ONE tx, which **exceeds 1232 bytes if the curve has `>= 8` segments**. Always prefer `client.partner.createConfigAndPoolWithFirstBuy(...)` for custom per-launch configs (returns two separate txs `{ createConfigTx, createPoolWithFirstBuyTx }`, even when `firstBuyParam` is omitted!).

---

## 4. Verified TypeScript SDK Code Snippets (v2.0.1)

### 4.1 Build a Curve with Anti-Sniper Fee Decay & Custom DAMM v2 Migration

```ts
import {
  ActivationType,
  BaseFeeMode,
  buildCurveWithMarketCap,
  buildCurveWithTwoSegments,
  CollectFeeMode,
  DammV2DynamicFeeMode,
  MigratedCollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

// Example A: Single-segment constant-product curve with Anti-Sniper exponential fee decay
// + LP Compounding on graduation to DAMM v2
export function buildPrintrCurveConfig(opts: {
  initialMarketCapQuote: number;   // In SOL (or USDC)
  migrationMarketCapQuote: number; // In SOL (or USDC)
  totalSupply?: number;            // Default 1_000_000_000
  tokenType?: TokenType;           // SPLToken (0) or Token2022 (1)
  quoteDecimals?: number;          // 9 for WSOL, 6 for USDC
  antiSniperEnabled?: boolean;
  baseTradingFeeBps?: number;      // e.g. 100 (1.00%), min 25 bps
  creatorTradingFeePct?: number;   // 0..100 (% of non-protocol 80% fee pool)
  postGradFeeBps?: number;         // 10..1000 bps on DAMM v2
  lpCompoundingEnabled?: boolean;
  percentageSupplyOnMigration?: number; // If set (e.g. 20), uses buildCurveWithTwoSegments
}) {
  const baseFeeBps = Math.max(25, opts.baseTradingFeeBps ?? 100);
  const baseParams = {
    token: {
      tokenType: opts.tokenType ?? TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: opts.quoteDecimals ?? 9,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: opts.totalSupply ?? 1_000_000_000,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: opts.antiSniperEnabled
          ? BaseFeeMode.FeeSchedulerExponential
          : BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: opts.antiSniperEnabled
          ? {
              // Anti-Sniper: 50% fee at t=0 decaying exponentially to baseFeeBps over 120s
              startingFeeBps: 5000,
              endingFeeBps: baseFeeBps,
              numberOfPeriod: 20,
              totalDuration: 120, // seconds (ActivationType.Timestamp)
            }
          : {
              startingFeeBps: baseFeeBps,
              endingFeeBps: baseFeeBps,
              numberOfPeriod: 0,
              totalDuration: 0,
            },
      },
      dynamicFeeEnabled: true, // +20% volatility surge protection
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: opts.creatorTradingFeePct ?? 50,
      poolCreationFee: 0,
      // Allows creator's bundled launch buy to pay endingFeeBps instead of 50% sniper tax!
      enableFirstSwapWithMinFee: Boolean(opts.antiSniperEnabled),
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.Customizable,
      migrationFee: {
        feePercentage: 0,
        creatorFeePercentage: 0,
      },
      migratedPoolFee: {
        collectFeeMode: opts.lpCompoundingEnabled
          ? MigratedCollectFeeMode.Compounding
          : MigratedCollectFeeMode.QuoteToken,
        dynamicFee: DammV2DynamicFeeMode.Enabled,
        poolFeeBps: Math.min(1000, Math.max(10, opts.postGradFeeBps ?? 100)),
        compoundingFeeBps: opts.lpCompoundingEnabled ? 10_000 : 0,
      },
    },
    liquidityDistribution: {
      // Must sum to 100 AND lock >= 10% at Day 1
      partnerPermanentLockedLiquidityPercentage: 50,
      partnerLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: 50,
      creatorLiquidityPercentage: 0,
    },
    lockedVesting: {
      totalLockedVestingAmount: 0,
      numberOfVestingPeriod: 0,
      cliffUnlockAmount: 0,
      totalVestingDuration: 0,
      cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
  };

  if (opts.percentageSupplyOnMigration !== undefined) {
    return buildCurveWithTwoSegments({
      ...baseParams,
      initialMarketCap: opts.initialMarketCapQuote,
      migrationMarketCap: opts.migrationMarketCapQuote,
      percentageSupplyOnMigration: opts.percentageSupplyOnMigration,
    });
  }

  return buildCurveWithMarketCap({
    ...baseParams,
    initialMarketCap: opts.initialMarketCapQuote,
    migrationMarketCap: opts.migrationMarketCapQuote,
  });
}
```

### 4.2 Launch Token: Custom Curve (`createConfigAndPoolWithFirstBuy`) & Shared Config (`createPoolWithFirstBuy`)

```ts
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { NATIVE_MINT } from '@solana/spl-token';
import BN from 'bn.js';
import {
  DynamicBondingCurveClient,
  deriveDbcPoolAddress,
  SwapMode,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

export async function launchCustomPrintrToken({
  connection,
  walletPublicKey,
  signAllTransactions,
  curveConfig,
  feeClaimer,
  tokenMeta,
  firstBuySolLamports,
  quoteMint = NATIVE_MINT,
}: {
  connection: Connection;
  walletPublicKey: PublicKey;
  signAllTransactions: <T extends import('@solana/web3.js').Transaction>(txs: T[]) => Promise<T[]>;
  curveConfig: ReturnType<typeof buildPrintrCurveConfig>;
  feeClaimer: PublicKey; // Printr partner treasury wallet
  tokenMeta: { name: string; symbol: string; uri: string };
  firstBuySolLamports?: BN;
  quoteMint?: PublicKey;
}) {
  const client = new DynamicBondingCurveClient(connection, 'confirmed');
  const configKeypair = Keypair.generate();
  const baseMintKeypair = Keypair.generate();

  // Optional: simulate creator's first buy before pool exists
  let firstBuyParam = undefined;
  if (firstBuySolLamports && firstBuySolLamports.gtn(0)) {
    const simQuote = client.pool.getQuoteFromInputAmount({
      config: curveConfig,
      swapBaseForQuote: false,
      amountIn: firstBuySolLamports,
      slippageBps: 300, // 3% slippage buffer on launch
      swapMode: SwapMode.ExactIn,
      eligibleForFirstSwapWithMinFee: curveConfig.enableFirstSwapWithMinFee,
    });
    firstBuyParam = {
      buyer: walletPublicKey,
      buyAmount: firstBuySolLamports,
      minimumAmountOut: simQuote.minimumAmountOut ?? new BN(1),
      referralTokenAccount: null,
    };
  }

  const { createConfigTx, createPoolWithFirstBuyTx } =
    await client.partner.createConfigAndPoolWithFirstBuy({
      payer: walletPublicKey,
      config: configKeypair.publicKey,
      feeClaimer,
      leftoverReceiver: feeClaimer,
      quoteMint,
      ...curveConfig,
      preCreatePoolParam: {
        baseMint: baseMintKeypair.publicKey,
        name: tokenMeta.name.slice(0, 32),
        symbol: tokenMeta.symbol.slice(0, 10),
        uri: tokenMeta.uri,
        poolCreator: walletPublicKey,
      },
      firstBuyParam,
    });

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  createConfigTx.recentBlockhash = blockhash;
  createConfigTx.feePayer = walletPublicKey;
  createPoolWithFirstBuyTx.recentBlockhash = blockhash;
  createPoolWithFirstBuyTx.feePayer = walletPublicKey;

  // IMPORTANT: partialSign ephemeral keypairs BEFORE wallet adapter signs
  createConfigTx.partialSign(configKeypair);
  createPoolWithFirstBuyTx.partialSign(baseMintKeypair);

  const [signedConfigTx, signedPoolTx] = await signAllTransactions([
    createConfigTx,
    createPoolWithFirstBuyTx,
  ]);

  const configSig = await connection.sendRawTransaction(signedConfigTx.serialize());
  await connection.confirmTransaction({ signature: configSig, blockhash, lastValidBlockHeight }, 'confirmed');

  const poolSig = await connection.sendRawTransaction(signedPoolTx.serialize());
  await connection.confirmTransaction({ signature: poolSig, blockhash, lastValidBlockHeight }, 'confirmed');

  const poolAddress = deriveDbcPoolAddress(
    quoteMint,
    baseMintKeypair.publicKey,
    configKeypair.publicKey
  );

  return {
    configAddress: configKeypair.publicKey,
    baseMint: baseMintKeypair.publicKey,
    poolAddress,
    configSig,
    poolSig,
  };
}
```

> **Single-Tx Fast Path (Pre-deployed Launch Profile Configs):** When launching from a standard Printr Launch Profile whose `config` Pubkey already exists on-chain, call `client.creator.createPoolWithFirstBuy({ createPoolParam: { baseMint, config, name, symbol, uri, payer, poolCreator }, firstBuyParam })` — only **1 transaction** and **1 wallet signature**!

### 4.3 Live Swap Quoting & Execution (`swapQuote2` + `swap2`)

```ts
import {
  DynamicBondingCurveClient,
  getCurrentPoint,
  getSwapQuoteTransferFees,
  SwapMode,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import BN from 'bn.js';

export async function quoteAndBuildSwapTx({
  client,
  connection,
  poolAddress,
  owner,
  amountIn,
  swapBaseForQuote, // false = BUY base with quote (SOL->Token); true = SELL base for quote (Token->SOL)
  slippageBps = 100, // 1%
}: {
  client: DynamicBondingCurveClient;
  connection: import('@solana/web3.js').Connection;
  poolAddress: import('@solana/web3.js').PublicKey;
  owner: import('@solana/web3.js').PublicKey;
  amountIn: BN;
  swapBaseForQuote: boolean;
  slippageBps?: number;
}) {
  const virtualPool = await client.state.getPool(poolAddress);
  if (!virtualPool) throw new Error('DBC pool not found');

  const config = await client.state.getPoolConfig(virtualPool.poolState.config);
  if (!config) throw new Error('Pool config not found');

  const currentPoint = await getCurrentPoint(connection, config.activationType);
  const transferFees = await getSwapQuoteTransferFees(connection, config, {
    baseMint: virtualPool.poolState.baseMint,
  });

  // Use PartialFill for buys near migration cap so the final buy fills cleanly instead of reverting
  const swapMode = swapBaseForQuote ? SwapMode.ExactIn : SwapMode.PartialFill;

  const quote = client.pool.swapQuote2({
    virtualPool,
    config,
    swapBaseForQuote,
    amountIn,
    slippageBps,
    currentPoint,
    swapMode,
    ...transferFees,
  });

  const transaction = await client.pool.swap2({
    owner,
    pool: poolAddress,
    swapBaseForQuote,
    swapMode,
    amountIn,
    minimumAmountOut: quote.minimumAmountOut,
    referralTokenAccount: null,
  });

  return { quote, transaction };
}
```

### 4.4 Reading On-Chain Pool State, Price, Progress & Claiming Creator Fees

```ts
import {
  DynamicBondingCurveClient,
  getPriceFromSqrtPrice,
  U64_MAX,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

export async function fetchPoolSnapshot(
  client: DynamicBondingCurveClient,
  poolAddress: import('@solana/web3.js').PublicKey
) {
  const [pool, progressQuote, feeMetrics] = await Promise.all([
    client.state.getPool(poolAddress),
    client.state.getPoolQuoteTokenCurveProgress(poolAddress),
    client.state.getPoolFeeMetrics(poolAddress),
  ]);
  if (!pool) return null;

  const config = await client.state.getPoolConfig(pool.poolState.config);
  if (!config) return null;

  // Spot price in quote tokens per 1 base token
  const spotPriceInQuote = getPriceFromSqrtPrice(
    pool.poolState.sqrtPrice,
    config.tokenDecimal,
    9 // pass quote mint decimals (9 for WSOL, 6 for USDC)
  );

  return {
    poolAddress: poolAddress.toBase58(),
    baseMint: pool.poolState.baseMint.toBase58(),
    config: pool.poolState.config.toBase58(),
    creator: pool.poolState.creator.toBase58(),
    quoteReserve: pool.poolState.quoteReserve.toString(),
    migrationQuoteThreshold: config.migrationQuoteThreshold.toString(),
    progressPercent: Math.min(100, progressQuote * 100),
    isMigrated: pool.poolState.isMigrated === 1,
    spotPriceInQuote: spotPriceInQuote.toString(),
    unclaimedCreatorQuoteFee: feeMetrics.current.creatorQuoteFee.toString(),
    unclaimedPartnerQuoteFee: feeMetrics.current.partnerQuoteFee.toString(),
    totalTradingQuoteFee: feeMetrics.total.totalTradingQuoteFee.toString(),
  };
}

// Claim Creator Trading Fees (native SOL auto-unwraps to `receiver`; receiver does NOT need to sign)
export async function buildClaimCreatorFeeTx(
  client: DynamicBondingCurveClient,
  poolAddress: import('@solana/web3.js').PublicKey,
  creator: import('@solana/web3.js').PublicKey,
  receiver?: import('@solana/web3.js').PublicKey
) {
  return client.creator.claimCreatorTradingFee({
    creator,
    payer: creator,
    pool: poolAddress,
    maxBaseAmount: U64_MAX,
    maxQuoteAmount: U64_MAX,
    receiver: receiver ?? creator,
  });
}
```

### 4.5 Permissionless Graduation to DAMM v2 (`migrateToDammV2`)

```ts
export async function buildGraduateToDammV2Tx(
  client: DynamicBondingCurveClient,
  poolAddress: import('@solana/web3.js').PublicKey,
  payer: import('@solana/web3.js').PublicKey
) {
  // Returns tx + 2 ephemeral position NFT keypairs that must partialSign before wallet signs
  const { transaction, firstPositionNftKeypair, secondPositionNftKeypair } =
    await client.migration.migrateToDammV2({
      payer,
      pool: poolAddress,
      // dammConfig is optional in v2.0.1 — auto-resolved from poolConfig.migrationFeeOption
    });
  return { transaction, firstPositionNftKeypair, secondPositionNftKeypair };
}
```

---

## 5. Lessons from `MeteoraAg/meteora-invent` (`scaffolds/fun-launch`) & Printr Improvements

We inspected `scaffolds/fun-launch` directly on `MeteoraAg/meteora-invent/main` (already upgraded to `@meteora-ag/dynamic-bonding-curve-sdk@^2.0.0`):

| Dimension | `fun-launch` Reference Pattern | Printr-on-Solana Architecture (Improved) |
| :--- | :--- | :--- |
| **Framework & Wallet** | Next.js Pages Router + `@jup-ag/wallet-adapter` (`UnifiedWalletProvider`, mainnet-only `env: 'mainnet-beta'`). | Next.js App Router + `@solana/wallet-adapter-react` / `-react-ui` / `-wallets` (Phantom, Solflare) with a **Devnet / Mainnet-Beta network toggle**. |
| **Pool Creation Flow** | Client generates `Keypair.generate()` for `baseMint` -> sends metadata + `mint` pubkey to `/api/upload` -> server uploads to Cloudflare R2 & calls `client.creator.createPool` -> returns base64 tx -> client signs with `baseMint` keypair then wallet -> posts to `/api/send-transaction`. | Supports **both** shared Launch Profile configs (`creator.createPoolWithFirstBuy`, 1 tx) AND fully custom Printr V2 curves (`partner.createConfigAndPoolWithFirstBuy`, 2 txs via `signAllTransactions`), plus optional creator first-buy! |
| **Metadata Hosting** | Requires Cloudflare R2 credentials (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET`). | **Zero-config local/API metadata store** (`/api/metadata` + `/api/metadata/[mint]`) writing image + Metaplex JSON with optional Pinata/IPFS or R2 env upgrade — works immediately out-of-the-box on Devnet without external keys! |
| **Token Discovery** | Calls Jupiter's `https://datapi.jup.ag/v1/pools/gems` (**Mainnet-only**, breaks on Devnet). | **Direct Solana RPC** (`client.state.getPoolsByConfig` + Printr Pool Registry + `getPool` / `getPoolByBaseMint` hydration) so discovery works identically on **Devnet and Mainnet** with real-time curve progress, price, and fee metrics. |
| **Trading Terminal** | Embeds Jupiter Plugin (`window.Jupiter.init`) — **Mainnet-only**. | Native **Printr Trading Terminal** using `client.pool.swapQuote2` + `client.pool.swap2` directly on-chain (works on Devnet & Mainnet, shows real-time fee breakdown, price impact, slippage, anti-sniper live tax countdown, and Buyback & Burn). |
| **Graduation LP Inspector** | `/api/graduation-lp` reads `virtualPool.poolState.config` -> computes `lockedPct`, `vestingPct`, `withdrawablePct`. | Reuse this exact pattern directly in our Token Detail panel + add a 1-click **Graduate to DAMM v2** button (`migrateToDammV2`) when curve hits `100%`. |

---

## 6. Printr V2 -> Meteora DBC Feature Mapping (On-Chain vs App Layer)

This table explicitly separates **real on-chain Solana execution** via Meteora DBC/DAMM v2 from **app-layer augmentation/simulation** so users and developers have full transparency.

| Printr V2 Feature | Execution Layer | Exact Meteora DBC / Solana Mapping |
| :--- | :--- | :--- |
| **Launch Profiles** *(Meme / Classic, Creator Coin, Fair Launch, Anti-Sniper Pro, Custom)* | **Native On-Chain** | Pre-configured `buildCurveWithMarketCap` / `buildCurveWithTwoSegments` presets. Standard profiles can share deployed on-chain `config` Pubkeys (1-tx launch); Custom profile creates a dedicated `config` + pool (`createConfigAndPoolWithFirstBuy`). |
| **Starting MC & Graduation MC** | **Native On-Chain** | `buildCurveWithMarketCap({ initialMarketCap, migrationMarketCap })` (converted from USD -> Quote Token units). Sets `sqrtStartPrice`, `migrationQuoteThreshold`, and `curve[]` on-chain. |
| **Liquidity-to-MC Ratio / Supply Allocation** | **Native On-Chain** | `buildCurveWithTwoSegments({ initialMarketCap, migrationMarketCap, percentageSupplyOnMigration })` controls exact % of supply sold on curve vs migrated into DAMM v2 LP. |
| **Quote Asset (SOL / USDC)** | **Native On-Chain** | `quoteMint`: `NATIVE_MINT` (WSOL, 9 dec) or USDC (6 dec). SDK handles SOL wrap/unwrap automatically. |
| **Token Standard & Supply** | **Native On-Chain** | `token.tokenType` (`SPLToken` or `Token2022`), `token.totalTokenSupply` (default `1B`), `token.tokenBaseDecimal` (`6` or `9`), `token.tokenAuthorityOption` (`Immutable` by default). |
| **Creator / Team Token Vesting** | **Native On-Chain** | `lockedVesting` parameters (`totalLockedVestingAmount`, `cliffDurationFromMigrationTime`, `numberOfVestingPeriod`, `totalVestingDuration`) enforced by Meteora Locker (`LocpQguc...`). |
| **Anti-Sniper / Anti-Vamp Launch Protection** | **Native On-Chain + App-Layer** | **On-Chain:** `BaseFeeMode.FeeSchedulerExponential` (e.g., `5000 bps` -> `100 bps` over 60–300s) + `enableFirstSwapWithMinFee: true` (dev launch buy pays floor fee while snipers pay punitive tax) + `dynamicFeeEnabled: true` (+20% volatility surge) + `TokenAuthorityOption.Immutable` + `>= 10%` permanent LP lock. **App-Layer:** Anti-Vamp ticker/symbol collision check & live fee-decay countdown HUD. |
| **Pre-Graduation Fee Split (Platform vs Creator)** | **Native On-Chain** | Meteora protocol takes fixed `20%`; remaining `80%` splits between Printr `feeClaimer` (Partner) and `poolCreator` via `creatorTradingFeePercentage` (`0..100`). Read live via `state.getPoolFeeMetrics` / `getPoolFeeBreakdown`. |
| **Post-Graduation DAMM v2 Fee Tier & Scaling** | **Native On-Chain** | `MigrationOption.MET_DAMM_V2` + `MigrationFeeOption.Customizable` (`migratedPoolFee.poolFeeBps`: `10..1000 bps`) + optional `DammV2BaseFeeMode.FeeMarketCapSchedulerLinear/Exponential` (fees automatically step down as Market Cap grows!). |
| **Fee Routing -> Creator Wallet** | **Native On-Chain** | `client.creator.claimCreatorTradingFee({ creator, payer, pool, maxBaseAmount: U64_MAX, maxQuoteAmount: U64_MAX, receiver })` sends unwrapped SOL directly to any chosen creator/treasury wallet. |
| **Fee Routing -> LP Compounding** | **Native On-Chain** | Post-graduation DAMM v2 supports **`MigratedCollectFeeMode.Compounding` (`2`)** with `compoundingFeeBps` (`0..10_000`) — trading fees automatically compound directly into pool liquidity! |
| **Fee Routing -> Buyback & Burn** | **Hybrid On-Chain Action** | Meteora DBC does not auto-burn inside the swap instruction. Implemented as a **real 1-click atomic Solana transaction** in the Creator Dashboard: (1) `claimCreatorTradingFee` (SOL) -> (2) `client.pool.swap2` (SOL -> Base Token) -> (3) `@solana/spl-token` `createBurnInstruction` (permanently reduces on-chain mint supply & records burn signature). |
| **Fee Routing -> Proof of Belief (PoB) Staking (7–180d locks, multipliers, yield)** | **App-Layer / Companion Vault** | **Explicitly not native to Meteora DBC.** Meteora's Locker only vests creator allocations at migration, not open community staking with variable lock multipliers (`1x`–`4x` for 7–180 days). Implement as a dedicated Printr **Proof of Belief** module (clearly badged as *Companion Vault / Simulated Yield Routing* until a custom Anchor staking program is deployed), tracking user lock positions, multiplier weights, and fee allocation budgets sourced from real claimed DBC fees. |
| **Token Discovery & Live Terminal** | **Native On-Chain + App-Layer** | Real RPC state (`getPoolsByConfig`, `getPool`, `getPoolQuoteTokenCurveProgress`, `getPoolFeeMetrics`) + real on-chain swaps (`swapQuote2`, `swap2`) + app-layer OHLCV/trade history feed derived from on-chain `getSignaturesForAddress` / local tx log. |
| **`$PRINT` Points & Leaderboard** | **App-Layer Telemetry** | Off-chain points engine rewarding verified on-chain launch, swap, graduation, and burn transaction signatures per connected Solana wallet. |

---

## 7. Recommended Printr V2 Launch Profile Presets (Validated for DBC v2.0.1)

All presets below satisfy every v2.0.1 validation invariant (`MET_DAMM_V2`, `FeeScheduler*`, `MIN_FEE_BPS >= 25`, `MIN_LOCKED_LIQUIDITY_BPS >= 1000`, LP sum `= 100`, `leftover = 0`):

| Profile | Curve Builder | Initial -> Grad MC (Mainnet / Devnet Test) | Pre-Grad Fee & Anti-Sniper | Creator Share (of 80%) | Post-Grad DAMM v2 Fee | LP Lock Split (Partner / Creator) |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **1. Printr Classic** | `buildCurveWithMarketCap` | `30 -> 450 SOL` (`1 -> 5 SOL` Devnet) | Flat `100 bps` (`1%`) + Dynamic Fee | `50%` | `Customizable` `100 bps` (QuoteToken) | `50%` Perm Lock / `50%` Perm Lock |
| **2. Anti-Sniper Shield** | `buildCurveWithMarketCap` | `25 -> 400 SOL` (`1 -> 5 SOL` Devnet) | Exponential `5000 -> 100 bps` over `120s`, `enableFirstSwapWithMinFee: true` | `50%` | `Customizable` `100 bps` (QuoteToken) | `50%` Perm Lock / `50%` Perm Lock |
| **3. Compounding Flywheel** | `buildCurveWithTwoSegments` (`20%` on migration) | `35 -> 500 SOL` (`1 -> 6 SOL` Devnet) | Exponential `2500 -> 150 bps` over `90s` | `60%` | `Customizable` `150 bps`, **`Compounding` (`compoundingFeeBps: 10000`)** | `20%` Perm Lock / `80%` Perm Lock |
| **4. Creator Coin (Vested)** | `buildCurveWithTwoSegments` (`25%` on migration) | `50 -> 600 SOL` (`1 -> 8 SOL` Devnet) | Linear `1000 -> 200 bps` over `300s`, `5%` locked vesting (30d cliff, 180d linear) | `80%` | `Customizable` `200 -> 50 bps` via `FeeMarketCapSchedulerLinear` (`10x`) | `20%` Perm Lock / `80%` Perm Lock |
| **5. Custom Printr V2** | User-selected (`WithMarketCap` or `WithTwoSegments`) | User-defined MC + Quote (SOL/USDC) | User-defined (`25..9900 bps`, optional decay) | `0..100%` | User-defined (`10..1000 bps`, Quote or Compounding) | Configurable (enforces `>= 10%` Day-1 lock) |

---

## 8. Recommended Printr Next.js Module Structure

```text
src/
├── lib/
│   ├── solana/
│   │   ├── constants.ts          # Program IDs, WSOL/USDC mints (Mainnet & Devnet), DAMM v2 fee addresses
│   │   ├── dbc-client.ts         # DynamicBondingCurveClient factory per network/RPC
│   │   ├── curve-presets.ts      # Validated Printr V2 Launch Profile builders (buildPrintrCurveConfig)
│   │   ├── launch.ts             # createConfigAndPoolWithFirstBuy + createPoolWithFirstBuy + partialSign helpers
│   │   ├── trade.ts              # swapQuote2, swap2, Buyback & Burn atomic tx builder
│   │   ├── fees.ts               # getPoolFeeMetrics, getPoolFeeBreakdown, claimCreatorTradingFee
│   │   └── migrate.ts            # migrateToDammV2 permissionless graduation helper
│   └── store/
│       └── pool-registry.ts      # Hybrid RPC + local/API registry for custom & shared Printr pools
├── app/
│   ├── api/
│   │   ├── metadata/route.ts     # POST image+JSON upload (zero-config local store or IPFS/R2)
│   │   ├── metadata/[id]/route.ts# GET Metaplex-compliant JSON (<200 byte URI for on-chain pool creation)
│   │   └── pools/route.ts        # GET/POST indexed Printr pool registry hydrated with live RPC state
│   ├── launch/page.tsx           # Printr V2 Launchpad Wizard (Profiles, Curve Chart, Anti-Sniper, Fee Routing)
│   ├── token/[mint]/page.tsx     # Live Trading Terminal (swap2, curve progress, graduation button, fee panel)
│   ├── creator/page.tsx          # Creator Dashboard (Claim SOL Fees, 1-click Buyback & Burn, LP status)
│   └── stake/page.tsx            # Proof of Belief Staking (explicitly labeled App-Layer / Companion Vault)
```
