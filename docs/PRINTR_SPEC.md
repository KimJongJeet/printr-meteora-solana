# Printr V2 Product Specification & Historical UI Architecture

> **Purpose:** Complete product specification, protocol mechanics, API/SDK schemas, brand design system, and historical UI anatomy extracted from `printr.gitbook.io/printr-docs` (all 21 pages via `llms-full.txt`), `PrintrFi/printr-mcp` (OpenAPI & protobuf definitions), and pre-shutdown 2025–2026 Wayback Machine snapshots of `www.printr.money` and `app.printr.money`. Tailored as the authoritative blueprint for our Meteora DBC / DAMM v2 Solana implementation.

---

## 1. Executive Overview & Core Launchpad Flow

**Printr** (`printr.money` / `app.printr.money`, operated by Imprensa Ltd. / Imprensa Foundation, backed by Bybit Venture Studio, Axelar, LayerZero, Sfermion, Mantle EcoFund, and Mirana Ventures) is a chain-abstracted token launchpad ("Built for holders, powered by believers") enabling humans and autonomous AI agents to **launch**, **discover**, **trade**, and **stake** tokens.

### Core Positioning & Differentiation (Printr vs. Pump / Bonk / Bags)
| Feature | Printr V2 | Pump.fun | LetsBonk | Bags |
|---|---|---|---|---|
| **Multi-chain** | 12+ chains (Solana, Base, BNB, ETH, Arb, Avax, Mantle, Monad, Unichain, HyperEVM, MegaETH, Plasma) | Solana | Solana | Solana |
| **Fee Distribution Models** | 5 models: Staking Pool (PoB), Creator Wallet, Buyback & Burn, Liquidity Compounding, No Custom Fee | Royalty + fee sharing, Trader cashback, Agent buyback | Balanced mode | Royalty + fee sharing |
| **Custom Fees** | Up to 1.2% on DBC / up to 1.35% on DEX | Fixed | Fixed | Fixed |
| **Launch Profiles** | Memecoin, Growth, Bluechip, Custom | Fixed | Fixed | Fixed |
| **Cross-Chain Swaps & Bridging** | One-click cross-chain swaps + LayerZero OFT instant bridging | No | No | No |
| **Anti-Vamp Cooldown** | 48-hour ticker & image lock at $100K daily volume | No | No | No |
| **Developer & AI Tooling** | White-label API, TypeScript SDK (`@printr/sdk`), live MCP Server (`@printr/mcp`) | No | No | White-label API |
| **Points / Referrals** | Points Program, Campaigns, Leaderboards, `$PRINT` | No | No | No |

### Core Token Lifecycle (Solana / Meteora)
1. **Configure & Preview (`/print`):** Creator uploads token artwork (JPG/PNG/GIF, max 4MB UI / 500KB base64 API), enters Name (`≤31 chars`), `$SYMBOL` (`≤10 chars`), Description (`≤255 chars`), optional social links (`website`, `x`, `telegram`, `github`), selects Launch Profile (or custom curve params), Quote Mint (`SOL` / `USDC` / `USDT` / `USD1`), Custom Fee % & Fee Distribution Model, and optional Developer Initial Buy (`0%–69%` via `supply_percent`, `spend_usd`, or `spend_native`).
2. **Quote & Deploy:** Platform calculates itemized deployment costs (rent, gas, initial buy) and builds an unsigned Solana transaction (Meteora DBC pool creation + SPL Token / Token-2022 mint + optional atomic first buy). Printr's historical SVM contract address: `T8HsGYv7sMk3kTnyaRqZrbRPuntYzdh12evXBkprint` (EVM: `0xb77726291b125515d0a7affeea2b04f2ff243172`).
3. **Bonding Curve Phase (Meteora DBC):** Token is immediately live on `/`, `/pulse` (`newly created`), and `/trade/{tokenId}`. Every buy/sell accrues the 3-layer trading fee. Progress bar tracks quote reserve collected toward the graduation market cap.
4. **Almost Graduated (`≥80%` curve progress):** Token surfaces in `/pulse` (`almost graduated`) with animated CMY progress indicators.
5. **Auto-Graduation to DEX (Meteora DAMM v2):** Upon reaching the graduation market cap threshold:
   - Liquidity auto-migrates from the Meteora Dynamic Bonding Curve (DBC) into a **Meteora DAMM v2** pool (triggered by Printr migrator, Meteora migrator, or the graduating swap tx).
   - LP tokens are permanently locked (GoPlus / Meteora locked LP config) so liquidity cannot be pulled.
   - Token transitions to `graduated` in `/pulse` and trades on open DEX markets with post-graduation fee rules.

---

## 2. Printr V2 Features

### 2.1 Launch Profiles & Customizable Bonding Curves
Instead of a single rigid bonding curve, Printr V2 lets creators select a preset **Launch Profile** or fully customize curve parameters.

#### Official Launch Profile Presets (GitBook V2 Canonical)
| Profile | Starting Market Cap | Graduation Market Cap | Default Supply | Best For |
|---|---:|---:|---:|---|
| **Memecoin** | `$3,000` | `$69,000` | `1,000,000,000` (1B) | Quick launches, viral plays, low-entry tokens |
| **Growth** | `$5,000` | `$100,000` | `1,000,000,000` (1B) | Steady growth and sustainable momentum |
| **Bluechip** | `$20,000` | `$200,000` | `1,000,000,000` (1B) | Serious projects, stronger price floors, deeper liquidity |
| **Custom** | Creator-defined | Creator-defined | Creator-defined | Full control for sophisticated launches |

*(Note: Early V2 marketing copy in `www.printr.money/llms.txt` also referenced 2 presets—Memecoin `$5K → $50K` and Bluechip `$10K → $100K`—before GitBook finalized the 4-tier table above.)*

#### Custom Curve Parameters (Verified from OpenAPI `api.gen.d.ts` & GitBook)
- **Total Token Supply (`max_telecoin_supply`):** Enum presets `"100_million"` (100M), `"1_billion"` (1B, default), `"10_billion"` (10B), or custom in Solana DBC.
- **Starting Market Cap:** Determines initial token price (`initialPriceRefAtomic`) and early-buyer entry valuation.
- **Graduation Market Cap (`graduation_threshold_per_chain_usd`):** Min `$15,000`, Max `$1,000,000`, Default `$69,000` USD. Higher graduation cap produces deeper post-migration DEX pools and lower slippage.
- **Supply Allocation / Liquidity-to-MC Ratio (`telecoin_supply_on_curve_ratio_bps`):** Basis points of total supply sold on the bonding curve (e.g., 8000 bps = 80% on curve, 20% reserved for AMM migration liquidity). Directly governs the **liquidity-to-market-cap ratio** at graduation and starting price elasticity.
- **Quote Mint:** Native `SOL` (WSOL) default; V2 adds stablecoin pairing (`USDC`, `USDT`, `USD1`).
- **Developer Initial Buy (`initial_buy`):** Optional atomic first buy at creation. Exactly one of:
  - `supply_percent`: `0.01%` to `69%` (API cap `69%`; marketing UI displays `0%–60% capped`)
  - `spend_usd`: Fixed USD spend (`>= 0`)
  - `spend_native`: Atomic lamports (`>= 0`)

---

### 2.2 Custom Fees & Three-Layer Fee Architecture

Every Printr token has **three transparent fee layers** displayed directly on the trading terminal before execution:

#### Canonical Solana Fee Schedule (GitBook `custom-fees.md`, May 2026)
| Fee Layer | Bonding Curve (Meteora DBC) | Post-Graduation (Meteora DAMM v2) |
|---|---|---|
| **Platform Fee (fixed)** | `0.40%` (`40 bps`) | `0.25%` (`25 bps`) |
| **DBC / DLMM / DAMM Dynamic Fee** | Up to `0.40%` (`40 bps`) | Up to `0.40%` (`40 bps`) |
| **Custom Fee (creator-configured)** | Up to `1.20%` (`120 bps`, default `0.40%` / `40 bps`) | Up to `1.35%` (`135 bps`, default `0.20%` / `20 bps`) |
| **Maximum Total Trading Fee** | **`2.00%`** (`200 bps`) | **`2.00%`** (`200 bps`) |

*(Note: Alternate V2 marketing summary in `www.printr.money/llms.txt` quoted post-graduation as: Platform `0.20%`, Meteora capped `0.10%`, Custom up to `0.75%` default `0.10%`, Max Total `1.00%`. API fields: `custom_fees.bonding_curve_dev_fee_bps` and `custom_fees.amm_dev_fee_bps`.)*

---

### 2.3 Five Fee Distribution Models (`fee_sink`)

Creators select **one of five immutable fee routing models** at token launch (governing 100% of the Custom Fee layer). Every token displays a clear **Fee Distribution Badge** (`Staking`, `Creator`, `Buyback & Burn`, `LP Compound`, `0% Fee`) so traders immediately understand the creator's incentive alignment.

| # | Model Name | API `fee_sink` | Routing Mechanics | Availability / Notes |
|---|---|---|---|---|
| 1 | **Proof of Belief (PoB) Staking Pool** | `"stake_pool"` | 100% of custom fees flow to the token's on-chain staking pool and distribute periodically to stakers in base quote asset (e.g. SOL) + token rewards. **Creators must also stake to earn a share** ("no free rides"). | Bonding Curve & Post-Grad. CTO-ready (community survives even if creator exits). |
| 2 | **Creator Keeps Fees (Creator Wallet)** | `"dev"` (default) | 100% of custom fees accrue to the creator's wallet, claimable at any time via `claimFees`. | Bonding Curve & Post-Grad. Legacy royalty model; transparently labeled. |
| 3 | **Buyback & Burn** | `"buyback"` | 100% of custom fees automatically buy back the token on the open market and burn it, permanently reducing circulating supply. Tracked via `GetTelecoinDeploymentBuybackAndBurnDetail` (`totalTrades`, `totalBurned`, `totalBoughtBack`, tx log). | **Solana-only** in Printr V2. Passive value accrual without requiring staking. |
| 4 | **Liquidity Compounding** | `"liquidity_pool"` | 100% of custom fees compound back into the token's liquidity pool, deepening liquidity and reducing slippage over time. | **Solana-only**, **Post-Graduation only** (*no custom fees collected during the bonding curve phase*). |
| 5 | **No Custom Fee** | `"dev"` with `0 bps` | Custom fee set to `0%` pre- and post-graduation. Traders pay only base platform + Meteora pool fees. | Lowest friction for pure community / meme launches. |

---

### 2.4 Proof of Belief (PoB) Staking Mechanics

Proof of Belief is Printr V2's flagship anti-extraction primitive ("Fees Go to Stakers. Not Creators.").

#### Core Flow
1. Creator selects **Staking Pool (`stake_pool`)** at launch.
2. Any holder (including the creator) stakes tokens via the token page's **Staking Dashboard**, choosing a token amount and a fixed lock duration.
3. Trading fees accumulate in the staking pool from every buy and sell.
4. Rewards distribute periodically in the **quote asset (e.g., SOL)** (and optionally telecoin rewards, per `claimableQuoteRewards` / `claimableTelecoinRewards` in `staking-api.ts`).
5. Tokens unlock automatically at `unlocksAt`. **No early unstaking is permitted.** Once unlocked, holders withdraw principal + unclaimed rewards via `claimStakingRewards`.

#### Lock Durations & Multipliers (Canonical)
| Lock Duration | Proto Enum (`StakingLockPeriod`) | Weight Multiplier |
|---|---|---:|
| **7 days** | `SEVEN_DAYS` (`"7_DAYS"`) | **`1.0x`** |
| **14 days** | `FOURTEEN_DAYS` (`"14_DAYS"`) | **`1.15x`** |
| **30 days** | `THIRTY_DAYS` (`"30_DAYS"`) | **`1.3x`** |
| **60 days** | `SIXTY_DAYS` (`"60_DAYS"`) | **`1.5x`** |
| **90 days** | `NINETY_DAYS` (`"90_DAYS"`) | **`1.75x`** |
| **180 days** | `ONE_HUNDRED_EIGHTY_DAYS` (`"180_DAYS"`) | **`2.5x`** |

#### Reward Distribution Formula
```text
Weighted Stake = Staked Amount × Lock Multiplier
Pool Share (%) = Weighted Stake ÷ Total Weighted Stake
Period Reward  = Pool Share × Custom Fee Revenue Distributed
```
*Worked Example (from GitBook):* Staking `10,000` tokens for `180 days` (`2.5x`) gives a weighted stake of `25,000`. If total weighted stake across all stakers is `250,000`, the staker earns `10%` of all distributed custom fee revenue.

#### Real-Time Staking Dashboard Telemetry (Displayed on Every PoB Token)
- **Staked Supply (%):** `totalStaked / totalSupply` (plus `totalUnlockedStaked`, `totalOpenPositions`, `totalWeight`)
- **Lock Durations & Unlock Timelines:** Breakdown of locked supply by tier & upcoming unlock schedule
- **Last 24h Fees Earned:** Recent custom fee inflow from trading activity
- **Total Fees Paid:** Cumulative fees distributed to stakers
- **Interactive Yield Calculator:** Allows users to simulate `Stake Duration` (`7/14/30/60/90/180 Days`) → `Multiplier`, projected `Pool Share %`, and `Est. APY %`.
- **Position Data Model (`SimpleStakePositionWithRewards`):** `telecoinId`, `owner`, `position`, `lockPeriod`, `staked`, `createdAt`, `unlocksAt`, `wasClosed`, `creationTx`, `shareInStakePoolBps`, `claimableQuoteRewards`, `claimableTelecoinRewards`, `claimedQuoteRewards`, `claimedTelecoinRewards`.

---

### 2.5 Anti-Vamp & Anti-Sniper Protections

#### Anti-Vamp Protection (Ticker & Image Cooldown)
- **Trigger Threshold:** Activates automatically the moment any token reaches **$100,000 in 24-hour daily trading volume**.
- **Lock Scope:** Blocks any new launch using the **same ticker symbol** (normalized) OR **identical/perceptually matching token image**.
- **Lock Duration:** **48 hours** from activation/renewal. Dead tokens below volume threshold release their ticker naturally.
- **UI Affordance:** Protected tokens display an Anti-Vamp shield badge; attempting to launch a copycat ticker/image during the cooldown surfaces a clear validation error on `/print`.

#### Anti-Sniper & Fair-Launch Protections
- **Dynamic Fee Decay (Meteora DBC Fee Scheduler):** Dynamic DBC fee tier (up to `0.40%` standard, configurable early-block anti-sniper fee decay in Meteora DBC `feeSchedulerParam`) penalizes zero-block MEV/sniper bots while quickly decaying to normal fees for organic traders.
- **Contract-Managed Fair Launch:** During bonding, the launchpad/DBC contract governs minting and graduation mechanics, ensuring zero hidden mint authority or premature rug pulls.
- **On-Chain Quality Signals:** Built-in **Holder Distribution Table** + **Bubble Maps** to expose bundled dev/sniper wallets, transparent fee badges, and verifiable PoB creator stake commitment.

---

### 2.6 Discovery, Trading Terminal, Points (`$PRINT`), & Agent/SDK Ecosystem

#### Token Discovery Surfaces
1. **Marketplace Home (`/`):**
   - **3D Coverflow "🔥 NOW TRENDING" Carousel** of curated/featured tokens (`/api/getFeaturedTokens`)
   - **Filterable / Sortable Token Discovery Grid & Table** (`/api/getMarketplaceTokens`): chain filter (`?chain=sol`), sort tabs (`Trending`, `By Market Cap` `?tab=by-market-cap`, `24h Volume`, `Newest`, `PoB Staking Enabled`), search bar (`Search tokens...`), quick-launch CTA (`Create tokens on any blockchain now — LAUNCH TOKEN`).
2. **Printr Pulse (`/pulse`, formerly `/memescope`):**
   - Full-viewport 3-column real-time Kanban terminal (`/api/getPulseTokens/{category}`):
     - Column 1: **`NEWLY CREATED`**
     - Column 2: **`ALMOST GRADUATED`**
     - Column 3: **`GRADUATED`**
   - Top Quick-Buy toolbar (`BuyFromChainSelector`) with EVM/SOL wallet pill selectors, quick-buy preset amount, multi-chain filter dropdown, per-column search filter input (`Filter...`), and sort/filter icon buttons.
   - Live card animations: `new-trade-row-buy` (green flash `#22c55e26`), `new-trade-row-sell` (red flash `#ef444426`), `receiptSlideOut` for fresh prints.
3. **Market Rankings (`/rankings`):**
   - Dual-column Market Leaderboard: **Highest Market Cap** and **Highest Volume (24h)**.
4. **Points & Leaderboard (`/leaderboard`, `points.printr.money`):**
   - **Points Program:** Rewards launching, trading, staking, and referrals. Example campaign incentives from Wayback snapshot: `2x points for trading` (`2 pts / $1 traded`), `10x points for launching` (`500 pts / token`), **MCAP Milestones** (e.g., `$250K` milestone points drops), Creator Awards, and Points Airdrop History table (`Ticker`, `MCAP Achieved`, `Points Distributed`, `Distributed Date`).
   - **Season 1 Snapshot:** Taken May 1, 2026; subsequent points earned via partner-led campaigns.
   - **`$PRINT` Token (from MiCAR Whitepaper `2026-01-22`):** Digital Token Identifier `P2SFF0SK8`, issued by Imprensa Ltd. (BVI) / Imprensa Foundation (Cayman). Pure on-chain ecosystem governance token (chain expansion votes, ecosystem incentive allocation, protocol governance).
5. **User Profile (`/profile/{walletAddress}`):**
   - Holdings (`/api/getWalletBalances`), Created Tokens (`/api/getTokensByAddress`), Trade History, Claimable Creator Fees, and Active Staking Positions.

#### Developer SDK & AI Agent MCP (`PrintrFi/printr-mcp`)
- **Packages:** `@printr/sdk` (TypeScript + Zod + `neverthrow` `ResultAsync`), `@printr/mcp` (Model Context Protocol server), `@printr/cli` (`npx @printr/cli setup`).
- **REST API Endpoints (`api.gen.d.ts`):** `POST /print/quote`, `POST /print`, `GET /tokens/{id}`, `GET /tokens/{id}/deployments`.
- **Internal App API Endpoints (`app.printr.money/llms.txt`):** `/api/getMarketplaceTokens`, `/api/getPulseTokens/{category}`, `/api/getFeaturedTokens`, `/api/getToken/{tokenId}`, `/api/getTokenHolders`, `/api/getTokenTrades`, `/api/getTokenPrices`, `/api/getBars`, `/api/getWalletBalances`, `/api/getTokensByAddress`, `/api/getUserLeaderboard`, `/api/getPointsLeaderboard`.
- **23+ MCP Tools:** `printr_quote`, `printr_create_token`, `printr_launch_token`, `printr_get_token`, `printr_get_deployments`, `printr_sign_and_submit_evm`, `printr_sign_and_submit_svm`, `printr_open_web_signer`, `printr_wallet_*`, `printr_set_treasury_wallet`, `printr_fund_deployment_wallet`, `printr_drain_deployment_wallet`, `printr_get_balance`, `printr_get_token_balance`, `printr_transfer`, `printr_get_creator_fees`, `printr_claim_fees`, `printr_create_stake_position`, `printr_get_staking_positions`, `printr_claim_staking_rewards`, `printr_generate_image`, `printr_supported_chains`.
- **Keystore Security:** Local AES-256-GCM + scrypt keystore (`~/.printr/wallets.json`), browser-based Phantom/MetaMask signing (`127.0.0.1` 30-min TTL), or headless `AGENT_MODE=1`.

---

## 3. Historical Brand & Design System (Extracted from Production CSS & Brand Kit)

All tokens below were extracted directly from `app.printr.money/assets/root-C9LN6xr0.css` (March 25, 2026 Wayback snapshot) and `printr.gitbook.io/printr-docs/community/brand-kit`.

### 3.1 Color Palette & CSS Custom Properties
```css
:root {
  /* Core Canvas & Elevation Ladder (Near-Black Dark Terminal) */
  --color-background: #0a0a0a;         /* Primary app canvas (marketing hero uses #000) */
  --color-card-dark: #101010;          /* Featured coverflow card surface */
  --color-elevation-00: #151515;       /* Recessed panels, shimmer base */
  --color-elevation-01: #191919;       /* Cards, inputs, trade widget boxes */
  --color-elevation-02: #1f1f1f;       /* Hover states, pills, secondary surfaces */
  --color-elevation-03: #303030;       /* Elevated interactive controls */

  /* Hairline Borders */
  --color-border: #2b2b2b;             /* Standard 1px hairline border */
  --color-border-hover: #3f3f3f;
  --color-border-lighter: #333333;
  --color-border-lighter-hover: #555555;

  /* Text Hierarchy */
  --color-main: #f0f0f0;               /* Primary text */
  --color-main-medium: #dddddd;
  --color-main-darker: #bebebe;        /* Secondary headings, active inputs */
  --color-subdue-light: #a6a6a6;       /* Form labels, metadata */
  --color-subdue: #757575;             /* Muted labels, nav links, timestamps */
  --color-subdue-darker: #525252;

  /* Signature CMY Printer-Ink Brand Accents */
  --color-cyan: #04aef0;               /* Brand Kit official hex: #01AEF0 */
  --color-magenta: #e84393;            /* Brand Kit official hex: #D1157A */
  --color-yellow: #f8ec1d;             /* Brand Kit official hex: #F8EC1D */
  --color-violet-pink: #ec6bff;

  /* CMY Gradient Stops (used in shimmer-conic-button, progress bars, logo underline) */
  --color-gradient-from: #04aef0;      /* 0% Cyan */
  --color-gradient-via: #d1157a;       /* 46% Magenta */
  --color-gradient-to: #f8ec1d;        /* 100% Yellow */

  /* Semantic Status & Trading Colors */
  --color-success-300: #bafa77;        /* Active BUY tab text, positive delta */
  --color-success-500: #4ec217;
  --color-success-800: #1a3102;
  --color-error-300: #fa7777;          /* Required asterisks, SELL accent, coral */
  --color-error-500: #f83b3b;
  --color-error-800: #550808;
  --color-warning-300: #fcf79c;
  --color-warning-500: #eee20f;
  --color-warning-800: #564a06;

  /* Leaderboard Medal Accents */
  --color-gold: #edca07;
  --color-silver: #d9d9d9;
  --color-bronze: #d19849;

  /* Solana / Chain Theme Accents */
  --color-theme-primary: #00ff94;      /* Solana green (Base #0052ff, Monad #6e54ff) */
  --color-theme-secondary: #00cc75;

  /* Ambient Hero Radial Glow */
  /* background: radial-gradient(50% 50%, #d1157959 0%, #0a0a0a 64%); */
}
```

### 3.2 Typography
| Role | Official Typeface | CSS Variable / Weights | Open-Source / `next/font/google` Mapping |
|---|---|---|---|
| **Primary Display / Headings** | **PP Monument Extended** | `--font-monument` (`400`, `400i`, `700`, `700i`), tight tracking (`--tracking-monument-sm: -.54px`, `--tracking-monument-lg: -.84px`), uppercase | `Syne` or `Unbounded` / `Syncopate` (wide extended geometric display) |
| **Secondary UI / Body** | **Geist** | `--font-sans` (Variable `100–900`) | `Geist` (`next/font/google` native!) |
| **Data / Nav / Terminal / Footer** | **Geist Mono** | `--font-mono` (Variable `100–900`) | `Geist_Mono` (`next/font/google` native!) |

### 3.3 Layout Metrics & Sizing Tokens
```css
--breakpoint-3xl: 1920px;
--breakpoint-4xl: 2560px;              /* Trading terminal max width */
--height-table-row: 3.75rem;           /* 60px marketplace table row */
--height-featured-card: 94px;
--height-slider-input: 3rem;
--width-slider-input: 132px;
--radius-button: 0.25rem;              /* Crisp 4px–8px technical corners */
--radius-action-btn: 0.5rem;
--spacing-action-btn-x: 0.75rem;
--spacing-action-btn-y: 0.5rem;
```

### 3.4 Signature Logo, Mascot, & Printer Animations

#### Official Vector Wordmark (`LogoColor.svg`, `viewBox="0 0 740 259"`)
Italicized bold geometric `"printr"` letterforms inside a skewed white outer border (`#fff`) and solid black inner plate (`#000`), underscored by **3 segmented parallelograms** filled with a diagonal CMY linear gradient (`#01AEF0` at `0%` → `#D1157A` at `46%` → `#F8EC1D` at `100%`):
```xml
<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 740 259">
  <path fill="#fff" d="M644.286 14.846v-.075H617.97L622.965.533h-87.694L523.393 14.77H86.24L.335 258.918h602.402l50.966-145.966h51.29l34.342-98.081h-95.049z"/>
  <path fill="#000" d="M622.916 29.756v-.074h-25.968l4.995-14.24h-59.664l-11.878 14.24h-433.6L21.384 244.009h570.694l51.041-145.966h51.29l23.905-68.262h-95.397z"/>
  <path fill="#fff" d="M152.166 172.864h-38.443l-8.324-12.847-24.527 69.056H42.43l64.907-184.457h25.67l8.324 12.847 17.345-12.848h38.442l16.65 25.67-26.937 76.959-34.64 25.67-.075-.075h.05zm-37.747-38.442h38.442l17.967-51.29h-38.443zM305.487 83.132h-51.289l-31.435 89.806h-38.442l44.903-128.322h38.442l-4.523 12.847 17.345-12.848h38.443l-13.469 38.443v.074zM338.189 172.864h-38.442l31.435-89.806h-19.234l13.469-38.443h57.75l-44.903 128.249zM421.534 172.864l31.435-89.806h-38.442l-31.435 89.806H344.65l44.903-128.248h38.442l-4.522 12.847 17.345-12.848h38.442l16.649 25.67-35.957 102.579h-38.443zM580.894 30.377l-4.995 14.238h25.669l-9.442 25.67h-25.67l-22.489 64.137h25.67l-13.469 38.442h-44.903l-5.765-38.442 22.489-64.137h-25.67l9.369-25.67h25.669l11.878-14.238h31.708-.074zM683.821 83.132h-51.289l-31.435 89.806h-38.442l44.903-128.249H646l-4.522 12.847 17.344-12.847h38.443l-13.469 38.443z"/>
  <path fill="url(#a)" d="M108.38 196.198 96.8 229.099h343.495l11.655-32.901z"/>
  <path fill="url(#b)" d="m553.933 196.198-11.579 32.901h41.225l11.654-32.901z"/>
  <path fill="url(#c)" d="m467.481 196.198-11.58 32.901h71.145l11.654-32.901z"/>
  <defs>
    <linearGradient id="a" x1="220.601" x2="433.859" y1="181.612" y2="304.741" gradientUnits="userSpaceOnUse">
      <stop stop-color="#01AEF0"/><stop offset=".46" stop-color="#D1157A"/><stop offset="1" stop-color="#F8EC1D"/>
    </linearGradient>
    <linearGradient id="b" x1="447.205" x2="555.226" y1="142.474" y2="204.821" gradientUnits="userSpaceOnUse">
      <stop stop-color="#01AEF0"/><stop offset=".46" stop-color="#D1157A"/><stop offset="1" stop-color="#F8EC1D"/>
    </linearGradient>
    <linearGradient id="c" x1="371.09" x2="509.253" y1="139.79" y2="219.557" gradientUnits="userSpaceOnUse">
      <stop stop-color="#01AEF0"/><stop offset=".46" stop-color="#D1157A"/><stop offset="1" stop-color="#F8EC1D"/>
    </linearGradient>
  </defs>
</svg>
```
*(Monochrome variant `LogoMono.svg` uses `#757575` fill and `#101010` plate for subtle footer/watermark usage. Mascot: **"Fat Choi"** panda/bear with diagonal CMY gradient sunglasses + repeating `"BRRRRRR"` motif.)*

#### Signature Micro-Interactions & CSS Effects
- **Expanding Monospace Bracket Links (Nav & Footer):**
  ```tsx
  <a className="group text-subdue hover:text-main-darker cursor-pointer transition-colors font-mono text-sm">
    <span className="ml-1 transition-all group-hover:mr-1 group-hover:ml-0">[</span>
    <span className="whitespace-nowrap uppercase">Launch Token</span>
    <span className="mr-1 transition-all group-hover:mr-0 group-hover:ml-1">]</span>
  </a>
  ```
- **CMY Conic Shimmer Button (`.shimmer-conic-button`):** Animated `conic-gradient(from var(--gradient-angle), #04aef0, #d1157a, #f8ec1d, #04aef0)` rotating over `3s` with diagonal specular `shimmer-sweep` pseudo-element + optional `.long-rattle` tactile shake on print/trade.
- **CMY Gradient Border Wrapper (`.theme-gradient-bg` / `.shimmer-border`):** `p-0.5 rounded-lg` CMY gradient outer container wrapping a `bg-[#0a0a0a] rounded-md` inner button (`group-hover:bg-[#0a0a0a]/70`).
- **Bonding Progress Bar (`.shimmer-progress-gradient`):** `linear-gradient(90deg, #04aef0, #d1157a, #f8ec1d)` with infinite `1.5s shimmer-sweep` glint.
- **Receipt Printer Emergence (`.receipt-slot-container` / `.receipt-emerge`):** `receiptSlideOut` (`1.1s ease-out forwards`, sliding down from `translateY(-100%)`) mimicking a freshly printed thermal receipt when a new token prints!
- **Live Trade Highlights:** `.new-trade-row-buy` (`#22c55e26` fade-out over `2s`) and `.new-trade-row-sell` (`#ef444426` fade-out over `2s`).

---

## 4. Page Routes & UI Component Anatomy

### 4.1 Global Shell (`<nav>` & `<footer>`)
- **Top Navbar (`h-20 w-full flex justify-between items-center py-3 pr-8 pl-5 font-mono`):**
  - **Left:** Printr SVG Wordmark (`/`), bracketed links `[ Explore ]`, `[ Launch Token ]` (`/print`), `[ Pulse ]` (`/pulse`), `[ Rankings ]` (`/rankings`), `[ Leaderboard ]` (`/leaderboard`).
  - **Right:** Global token search input (`h-12 w-48 rounded-md border border-border bg-transparent pl-9 pr-3 text-sm font-mono placeholder:text-subdue`, placeholder `"Search tokens..."`), CMY gradient-bordered Profile/Brand menu button, `Connect Wallet` button, and Slide-out Drawer (`SOCIALS`, `LEGAL & DOCS`, `HOW IT WORKS`, `UI OPTIONS: Terminal Mode`).
- **Footer (`flex flex-col gap-8 px-8 py-20 font-mono`):**
  - Row 1: Monochrome Printr mark + `[ TERMS ] [ PRIVACY ] [ DOCS ]` on left; `[ X ] [ DISCORD ] [ TG ]` on right.
  - Row 2: Standard risk/non-security disclaimer copy in `text-xs text-subdue`.

### 4.2 Marketplace Home (`/`)
1. **3D Coverflow Featured Carousel (`🔥 NOW TRENDING`):**
   - Container: `relative flex h-[340px] md:h-[380px] w-full items-center justify-center overflow-hidden perspective-distant`
   - Cards: `w-[320px] h-[320px] rounded border border-[#2b2b2b] bg-[#101010] transform-3d`, rotated in depth (`rotateY(-30deg / -20deg / -10deg / 0deg / +10deg / +20deg / +30deg)`).
   - Card anatomy: `aspect-4/3 h-[212px]` artwork with bottom fade `bg-linear-to-b from-transparent to-black`, overlapping chain icons (`size-5 rounded-full`), `$TICKER` + Name, `h-1.5 rounded-full` CMY bonding progress bar, compact stats row (`MC`, `24h Vol`, `txns`, Fee Model badge).
2. **Hero CTA Strip:** `"Create tokens on any blockchain now"` + CMY `LAUNCH TOKEN` button.
3. **Filter Bar & Token Table / Grid:**
   - Filter pills: `All`, `PoB Staking`, `Buyback & Burn`, `LP Compound`, `Graduated`, `New`, plus sort selector (`Trending`, `Market Cap`, `24h Volume`, `Newest`) and `FILTERS` modal.
   - Rows (`--height-table-row: 3.75rem`): Token avatar + Name + `$SYMBOL`, Fee Model pill, Price, 24h %, Market Cap, Volume, Bonding Progress %, Staked %, Quick Trade button.

### 4.3 Token Launch Studio (`/print`)
- **Layout:** `grid grid-cols-1 md:grid-cols-3 xl:grid-cols-10 gap-4`
  - **Header (`col-span-full text-center`):** `READY TO PRINT?` (`text-subdue font-mono text-xs`) + `PRINT YOUR TOKEN` (`font-monument text-4xl font-bold`).
  - **Left/Main Form (`md:col-span-2 xl:col-span-6 xl:col-start-2`, `border-border bg-elevation-01/80 rounded-lg border p-6`):**
    1. **Identity Row:** Circular dashed upload dropzone (`h-36 w-36 rounded-full border-2 border-dashed border-subdue hover:border-subdue-light`, `"DRAG OR CLICK TO UPLOAD IMAGE"`, `JPG/PNG/GIF MAX 4MB`) beside `TOKEN NAME *` (`0/31`) and `TOKEN SYMBOL *` (`$` prefix, `0/10`).
    2. **Description (`0/255`)** & collapsible **`Add Social Links`** (`Website`, `X`, `Telegram`, `GitHub`).
    3. **V2 Launch Profile Selector:** 4 selectable cards (`Memecoin $3K→$69K`, `Growth $5K→$100K`, `Bluechip $20K→$200K`, `Custom` with sliders for Starting MC, Graduation MC `$15K–$1M`, Supply `100M / 1B / 10B`, Curve Supply Allocation Ratio / Liquidity-to-MC %).
    4. **V2 Custom Fee & Distribution Model Selector:**
       - 5 model cards: **PoB Staking Pool**, **Creator Wallet**, **Buyback & Burn**, **Liquidity Compounding**, **No Custom Fee**.
       - Custom Fee sliders: Bonding Curve Custom Fee (`0%–1.20%`, default `0.40%`) & Post-Graduation Custom Fee (`0%–1.35%`, default `0.20%`), showing real-time total fee breakdown (Platform + Meteora Dynamic + Custom ≤ 2.0%).
    5. **Quote Mint & Developer Initial Buy:** `SOL` / `USDC` selector + optional initial buy input (`SOL` / `USD` / `% of Supply` up to 69%).
    6. **Submit Button:** Full-width CMY `.shimmer-conic-button` (`PRINT TOKEN`) showing itemized cost quote + receipt printer animation on success.
  - **Right Column (`md:col-span-1 xl:col-span-2`):** Sticky **Live Token Card Preview** (`$TICKER`, Name, Image, Launch Profile badge, Fee Model badge, live Curve Math preview: Starting MC, Graduation MC, Est. Graduation Liquidity, Total Fee %).

### 4.4 Trading Terminal (`/trade/{tokenId}`)
- **Container:** `w-full max-w-(--breakpoint-4xl) flex flex-col gap-4 px-4`
- **Token Header:** `max-w-20 aspect-square rounded border border-border` image, `font-monument text-xl font-bold text-main-darker` Name, `$SYMBOL`, live USD price, Market Cap, 24h Volume, Fee Model + Anti-Vamp status pills, Bonding Curve progress bar (`XX%` / `SOL LEFT` or `GRADUATED TO METEORA DAMM V2`).
- **2-Column Workspace (`lg:grid lg:grid-cols-[2fr_1fr] lg:gap-5`):**
  - **Left Column (`2fr`):**
    1. **Chain / Pool Status Bar** (`h-[54px] rounded border border-border bg-elevation-01 p-3`) with Solana pool address, Mint CA copy button, Explorer link.
    2. **Interactive Price / Market Cap Candlestick Chart** (OHLCV bars via `/api/getBars`, timeframes `1m / 5m / 15m / 1h / 4h / 1d`).
    3. **Tabbed Bottom Panel:**
       - **`TRADES`** (Live feed with `.new-trade-row-buy` / `.new-trade-row-sell`, Time, Type, USD, Token Amount, SOL Amount, Trader, Tx link)
       - **`HOLDERS`** (Ranked holder list, % Supply, Creator/Pool/Staking Vault tags, Bubble Map view)
       - **`STAKING (PoB)`** *(for PoB-enabled tokens)*: Real-time Staked Supply %, 24h Fees Earned, Total Fees Paid, Interactive Yield Calculator (`7/14/30/60/90/180d`), Stake form, and User's Active Positions with Claim / Unlock countdown.
       - **`BUYBACK & BURN`** *(for Buyback tokens)*: Total Trades, Total Burned, Total Bought Back, recent burn tx log.
       - **`COMMENTS`** (Community thread).
  - **Right Column (`lg:w-[400px] lg:shrink-0 flex flex-col gap-5`):**
    1. **Swap Widget (`rounded border border-border`):**
       - Split top tabs (`h-12 border-b border-border`): `BUY` (active: `bg-success-300/40 text-success-300`) | `SELL` (active: `bg-error-300/40 text-error-300`, inactive: `bg-elevation-01 text-subdue`).
       - `You pay` box (`bg-elevation-01 rounded border border-border p-3`), large `text-2xl` numeric input, token selector pill with `.shimmer-border`, quick-amount preset row (`0.1 | 0.5 | 1 | 5 | 10` SOL or `1 | 10 | 100 | 1000 | 10000` / `%` slider `0–100%`).
       - `You get` quote output + **Transparent Fee Breakdown** (Platform Fee, Meteora Dynamic Fee, Custom Fee → Destination Model, Price Impact, Slippage settings).
       - Primary CTA button (`BUY $TICKER` / `SELL $TICKER` / `CONNECT WALLET`).
    2. **Token Info & Economics Card:** Description, Creation Date, Net Supply (`1,000,000,000`), Creator address (link to `/profile/{creator}`), Launch Profile, Fee Routing Model, Mint Address, Bonding Curve / DAMM v2 Pool Address, Anti-Vamp status (`Active — XXh remaining` or `$Vol / $100K to lock`).

### 4.5 Printr Pulse (`/pulse`)
- **Container:** `lg:h-[calc(100dvh-82px)] flex flex-col gap-3`
- **Top Control Strip:** `Quick Buy` amount input + Solana wallet status pill (`rounded-full border border-border bg-elevation-01 px-3 py-2 font-mono text-xs`) + Fee Model / PoB filter chips.
- **3-Column Live Kanban (`xl:flex xl:flex-1 xl:min-h-0 xl:overflow-hidden`):**
  - Equal-width bordered columns (`flex-1 border border-border`): **`NEWLY CREATED`** | **`ALMOST GRADUATED`** | **`GRADUATED`**
  - Each column header has uppercase `font-mono text-lg font-bold`, inline `Filter...` input (`h-10`), and filter toggle button.
  - Compact Token Pulse Card (`h-[100px]`): `size-20` rounded artwork with progress ring, Name + `$SYMBOL` + Age, Fee Model badge + Social icons, Stats bar (`MC | Vol | Holders | Curve %`), and right-side stacked 2-button action strip (Quick-Buy ⚡ button top half, Trade/Chart link bottom half).

### 4.6 Additional Routes
- **`/rankings`:** Market Leaderboard with hero banner and 2-column grid (`Highest Market Cap` | `Highest Volume`).
- **`/leaderboard`:** Points & Campaign Leaderboard (`Rank`, `Ticker`/`Trader`, `Creator`, `Market Cap`, `Volume`, `Holders`, `Score`), MCAP Milestones tracker, and Points Multipliers breakdown.
- **`/profile/{address}`:** Portfolio Holdings, Created Tokens (with **Claim Creator Fees** panel), Active PoB Staking Positions (with **Claim Rewards / Withdraw**), and Trade History.

---

## 5. Wayback Machine & Primary Source Index

All findings in this specification are verified from the following archived snapshots and live repositories:

### Primary Documentation & Code Sources
- **Printr Official GitBook (Full 21-page export):** `https://printr.gitbook.io/printr-docs/llms-full.txt` (`sitemap-pages.xml`, updated through July 2026)
- **Printr MCP & TypeScript SDK Repo:** `https://github.com/PrintrFi/printr-mcp` (`packages/sdk/src/api.gen.d.ts`, `schemas.ts`, `staking-api.ts`, `fees-api.ts`, `proto/wingman/*`)
- **Printr Meteora DBC Fork:** `https://github.com/PrintrFi/dynamic-bonding-curve`

### Verified Wayback Machine Snapshots (Pre-Shutdown 2025–2026)
| Asset / Page | Snapshot Timestamp | Archive URL |
|---|---|---|
| **Printr V2 Marketing Landing (`www.printr.money`)** | `2026-06-03` | `https://web.archive.org/web/20260603121331/https://www.printr.money/` |
| **Printr Marketing `llms.txt`** | `2026-07-12` | `https://web.archive.org/web/20260712214850/https://www.printr.money/llms.txt` |
| **Printr `$PRINT` MiCAR Whitepaper** | `2026-03-05` | `https://web.archive.org/web/20260305133345/https://www.printr.money/whitepaper` |
| **App `llms.txt` (Full Page & API Index)** | `2026-08-12` | `https://web.archive.org/web/20260812112734/https://app.printr.money/llms.txt` |
| **App Production CSS Bundle (259 KB, all tokens)** | `2026-03-25` | `https://web.archive.org/web/20260325034723id_/https://app.printr.money/assets/root-C9LN6xr0.css` |
| **App Home / Marketplace (`app.printr.money/`)** | `2026-03-07` | `https://web.archive.org/web/20260307151620/https://app.printr.money/` |
| **App Launch Token (`/print`)** | `2025-10-31` | `https://web.archive.org/web/20251031024348/https://app.printr.money/print` |
| **App Pulse 3-Col Feed (`/pulse`)** | `2026-02-12` | `https://web.archive.org/web/20260212024801/https://app.printr.money/pulse` |
| **App Trading Terminal (`/trade/.../?chain=sol`)** | `2026-02-28` | `https://web.archive.org/web/20260228001641/https://app.printr.money/trade/0x0574b9a1dcf7fca438828d2f433ca77f3d7768f68678940670e7bfc93bd16b77?chain=sol` |
| **App Market Rankings (`/rankings`)** | `2026-02-12` | `https://web.archive.org/web/20260212040504/https://app.printr.money/rankings` |
| **App Points Leaderboard (`/leaderboard`)** | `2026-01-29` | `https://web.archive.org/web/20260129111557/https://app.printr.money/leaderboard` |
| **Official Color SVG Wordmark (`LogoColor.svg`)** | `2025-03-29` | `https://web.archive.org/web/20250329201423id_/https://printr.money/_next/static/media/LogoColor.1f7140fa.svg` |
| **Official Mono SVG Wordmark (`LogoMono.svg`)** | `2025-03-29` | `https://web.archive.org/web/20250329201423id_/https://printr.money/_next/static/media/LogoMono.f1bcb37c.svg` |
