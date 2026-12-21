'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Flame,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Printer,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  User,
  Wallet,
  Zap,
  Ban,
  Github,
  MessageCircle,
} from 'lucide-react';
import type {
  AntiVampLock,
  FeeSinkModel,
  LaunchProfileId,
  QuoteAssetSymbol,
} from '@/types/printr';
import {
  FEE_MODEL_INFO,
  LAUNCH_PROFILE_LIST,
  LAUNCH_PROFILES,
  MAX_CUSTOM_CURVE_FEE_BPS,
  MAX_CUSTOM_POST_GRAD_FEE_BPS,
  METEORA_DYNAMIC_CURVE_FEE_BPS,
  METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
  PLATFORM_CURVE_FEE_BPS,
  PLATFORM_POST_GRAD_FEE_BPS,
} from '@/lib/solana/constants';
import { validateLaunchParams } from '@/lib/solana/curve-presets';
import { estimateLaunchCosts, launchPrintrToken } from '@/lib/solana/launch';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';
import { FatChoiIcon, FeeModelBadge } from '@/components/brand/PrintrLogo';
import { CurvePreviewChart } from './CurvePreviewChart';
import { PrintReceiptModal, type LaunchReceiptData } from './PrintReceiptModal';

type DevBuyMode = 'quote' | 'percent';
type LaunchStep = 0 | 1 | 2 | 3 | 4;

const SUPPLY_PRESETS = [
  { label: '100M', value: 100_000_000 },
  { label: '1B', value: 1_000_000_000 },
  { label: '10B', value: 10_000_000_000 },
];

const FEE_CARDS: {
  id: FeeSinkModel;
  badge: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'stake_pool', badge: 'Companion Vault', Icon: Sparkles },
  { id: 'dev', badge: 'On-Chain Claim', Icon: User },
  { id: 'buyback', badge: '1-Click Atomic On-Chain', Icon: Flame },
  { id: 'liquidity_pool', badge: 'Native DAMM v2 Compounding', Icon: Layers },
  { id: 'none', badge: '0% Custom Fee', Icon: Ban },
];

const PROCEDURAL_STYLES = [
  { label: 'Fat Choi CMY', bgA: '#04aef0', bgB: '#d1157a', bgC: '#f8ec1d' },
  { label: 'Solana Neon', bgA: '#00ff94', bgB: '#04aef0', bgC: '#9945ff' },
  { label: 'Magenta Melt', bgA: '#d1157a', bgB: '#ec6bff', bgC: '#f8ec1d' },
  { label: 'Dark Terminal', bgA: '#191919', bgB: '#04aef0', bgC: '#bafa77' },
];

function generateProceduralAvatarDataUrl(symbol: string, variantIndex: number): string {
  const style = PROCEDURAL_STYLES[variantIndex % PROCEDURAL_STYLES.length];
  const ticker = (symbol.trim().replace(/^\$/, '').toUpperCase() || 'BRRR').slice(0, 5);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Dark canvas background + diagonal CMY radial glow
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, 512, 512);

  const bgGrad = ctx.createLinearGradient(0, 0, 512, 512);
  bgGrad.addColorStop(0, style.bgA);
  bgGrad.addColorStop(0.5, style.bgB);
  bgGrad.addColorStop(1, style.bgC);
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalAlpha = 1;

  // Subtle grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let p = 64; p < 512; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  // Outer CMY ring
  ctx.strokeStyle = bgGrad;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(256, 256, 224, 0, Math.PI * 2);
  ctx.stroke();

  // Fat Choi Panda Ears
  ctx.fillStyle = '#101010';
  ctx.strokeStyle = '#f0f0f0';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(154, 152, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(358, 152, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Panda Head
  ctx.beginPath();
  ctx.arc(256, 248, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Diagonal CMY Sunglasses
  const shadeGrad = ctx.createLinearGradient(148, 196, 364, 266);
  shadeGrad.addColorStop(0, '#01aef0');
  shadeGrad.addColorStop(0.5, '#d1157a');
  shadeGrad.addColorStop(1, '#f8ec1d');

  ctx.fillStyle = shadeGrad;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;

  // Left lens
  ctx.beginPath();
  ctx.roundRect(148, 200, 96, 62, 16);
  ctx.fill();
  ctx.stroke();

  // Right lens
  ctx.beginPath();
  ctx.roundRect(268, 200, 96, 62, 16);
  ctx.fill();
  ctx.stroke();

  // Bridge
  ctx.beginPath();
  ctx.moveTo(244, 224);
  ctx.lineTo(268, 224);
  ctx.stroke();

  // Snout + smirk
  ctx.fillStyle = '#191919';
  ctx.strokeStyle = '#f0f0f0';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(256, 304, 42, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(256, 308, 16, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Bottom ticker pill
  ctx.fillStyle = '#101010';
  ctx.strokeStyle = bgGrad;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(146, 392, 220, 56, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f0f0f0';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`$${ticker}`, 256, 421);

  return canvas.toDataURL('image/png');
}

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(val >= 100_000 ? 0 : 1)}K`;
  return `$${val.toFixed(0)}`;
}

function formatSupply(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(n % 1e9 === 0 ? 0 : 1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}M`;
  return n.toLocaleString();
}

export function LaunchTokenForm() {
  const { connection } = useConnection();
  const { publicKey, connected, signTransaction, signAllTransactions } = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network, solPriceUsd } = usePrintrNetwork();

  // 1. Token Identity
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [avatarVariant, setAvatarVariant] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Social links
  const [showSocials, setShowSocials] = useState(false);
  const [website, setWebsite] = useState('');
  const [twitter, setTwitter] = useState('');
  const [telegram, setTelegram] = useState('');
  const [github, setGithub] = useState('');

  // Anti-Vamp Ticker Check
  const [antiVampChecking, setAntiVampChecking] = useState(false);
  const [antiVampLock, setAntiVampLock] = useState<AntiVampLock | null>(null);

  // 2. V2 Launch Profile & Curve Parameters
  const [profileId, setProfileId] = useState<LaunchProfileId>('memecoin');
  const [devnetFastTest, setDevnetFastTest] = useState<boolean>(network === 'devnet');
  const [startingMcUsd, setStartingMcUsd] = useState<number>(
    LAUNCH_PROFILES.memecoin.startingMcUsd
  );
  const [graduationMcUsd, setGraduationMcUsd] = useState<number>(
    LAUNCH_PROFILES.memecoin.graduationMcUsd
  );
  const [devnetStartingMcSol, setDevnetStartingMcSol] = useState<number>(
    LAUNCH_PROFILES.memecoin.devnetStartingMcSol
  );
  const [devnetGraduationMcSol, setDevnetGraduationMcSol] = useState<number>(
    LAUNCH_PROFILES.memecoin.devnetGraduationMcSol
  );
  const [totalSupply, setTotalSupply] = useState<number>(1_000_000_000);
  const [supplyOnCurvePct, setSupplyOnCurvePct] = useState<number>(80);

  // 3. Fee Routing Model & 3-Layer Custom Fees
  const [feeSink, setFeeSink] = useState<FeeSinkModel>('stake_pool');
  const [customCurveFeeBps, setCustomCurveFeeBps] = useState<number>(40);
  const [customPostGradFeeBps, setCustomPostGradFeeBps] = useState<number>(20);
  const [antiSniperEnabled, setAntiSniperEnabled] = useState<boolean>(true);

  // 4. Quote Mint & Developer Initial Buy
  const [quoteAsset, setQuoteAsset] = useState<QuoteAssetSymbol>('SOL');
  const [devBuyMode, setDevBuyMode] = useState<DevBuyMode>('quote');
  const [devBuyQuoteInput, setDevBuyQuoteInput] = useState<string>('');
  const [devBuyPctInput, setDevBuyPctInput] = useState<string>('');

  // 5. Execution & Receipt State
  const [launching, setLaunching] = useState(false);
  const [launchStep, setLaunchStep] = useState<LaunchStep>(0);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<LaunchReceiptData | null>(null);

  // Automatically toggle Devnet Fast-Test OFF on mainnet-beta and ON on devnet
  useEffect(() => {
    setDevnetFastTest(network === 'devnet');
  }, [network]);

  // Strict guard: Devnet Fast-Test can ONLY be active on Solana Devnet
  const isDevnetFastTest = network === 'devnet' && devnetFastTest;

  // Debounced Anti-Vamp 48h Lock Check against /api/anti-vamp?symbol=...
  useEffect(() => {
    const cleanSymbol = symbol.trim().replace(/^\$/, '').toUpperCase();
    if (!cleanSymbol || cleanSymbol.length < 2) {
      setAntiVampLock(null);
      setAntiVampChecking(false);
      return;
    }

    let cancelled = false;
    setAntiVampChecking(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/anti-vamp?symbol=${encodeURIComponent(cleanSymbol)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          if (!cancelled) setAntiVampLock(null);
          return;
        }
        const data = (await res.json()) as { locked?: boolean; lock?: AntiVampLock };
        if (!cancelled) {
          setAntiVampLock(data.locked && data.lock ? data.lock : null);
        }
      } catch {
        if (!cancelled) setAntiVampLock(null);
      } finally {
        if (!cancelled) setAntiVampChecking(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [symbol]);

  // Apply Launch Profile Preset
  const handleSelectProfile = (id: LaunchProfileId) => {
    setProfileId(id);
    const preset = LAUNCH_PROFILES[id];
    if (id !== 'custom') {
      setStartingMcUsd(preset.startingMcUsd);
      setGraduationMcUsd(preset.graduationMcUsd);
      setDevnetStartingMcSol(preset.devnetStartingMcSol);
      setDevnetGraduationMcSol(preset.devnetGraduationMcSol);
      setTotalSupply(preset.defaultSupply);
      setSupplyOnCurvePct(preset.supplyOnCurvePct);
    }
  };

  // Apply Fee Sink Model Preset
  const handleSelectFeeSink = (model: FeeSinkModel) => {
    setFeeSink(model);
    if (model === 'none') {
      setCustomCurveFeeBps(0);
      setCustomPostGradFeeBps(0);
    } else if (model === 'liquidity_pool') {
      setCustomCurveFeeBps(0);
      setCustomPostGradFeeBps((prev) => (prev === 0 ? 75 : prev));
    } else {
      const info = FEE_MODEL_INFO[model];
      setCustomCurveFeeBps((prev) => (prev === 0 ? info.defaultCurveCustomFeeBps : prev));
      setCustomPostGradFeeBps((prev) => (prev === 0 ? info.defaultPostGradCustomFeeBps : prev));
    }
  };

  // Handle Image Upload (Drag & Drop or File Input)
  const processImageFile = useCallback((file: File) => {
    setImageError(null);
    const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setImageError('Only JPG, PNG, GIF, or WEBP images are supported.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setImageError('Image exceeds the 4MB maximum size limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processImageFile(file);
  };

  const handleGeneratePresetAvatar = () => {
    setImageError(null);
    const nextIdx = avatarVariant + 1;
    setAvatarVariant(nextIdx);
    const url = generateProceduralAvatarDataUrl(symbol || name || 'CHOI', nextIdx);
    if (url) setImageDataUrl(url);
  };

  // Derived Market Cap & Quote Math
  const effectiveSolPrice = Math.max(1, solPriceUsd || 165);
  const effectiveStartQuote = useMemo(() => {
    if (isDevnetFastTest && quoteAsset === 'SOL') {
      return Math.max(0.1, devnetStartingMcSol);
    }
    return quoteAsset === 'SOL' ? startingMcUsd / effectiveSolPrice : startingMcUsd;
  }, [isDevnetFastTest, quoteAsset, devnetStartingMcSol, startingMcUsd, effectiveSolPrice]);

  const effectiveGradQuote = useMemo(() => {
    if (isDevnetFastTest && quoteAsset === 'SOL') {
      return Math.max(effectiveStartQuote * 1.5, devnetGraduationMcSol);
    }
    return quoteAsset === 'SOL' ? graduationMcUsd / effectiveSolPrice : graduationMcUsd;
  }, [
    isDevnetFastTest,
    quoteAsset,
    devnetGraduationMcSol,
    effectiveStartQuote,
    graduationMcUsd,
    effectiveSolPrice,
  ]);

  const effectiveStartUsd = useMemo(
    () => (quoteAsset === 'SOL' ? effectiveStartQuote * effectiveSolPrice : effectiveStartQuote),
    [quoteAsset, effectiveStartQuote, effectiveSolPrice]
  );

  const effectiveGradUsd = useMemo(
    () => (quoteAsset === 'SOL' ? effectiveGradQuote * effectiveSolPrice : effectiveGradQuote),
    [quoteAsset, effectiveGradQuote, effectiveSolPrice]
  );

  // Curve Graduation Quote & Est. Initial DAMM v2 Liquidity
  const curveMath = useMemo(() => {
    const totalQuoteToGraduate =
      (supplyOnCurvePct / 100) * Math.sqrt(effectiveStartQuote * effectiveGradQuote);
    const quoteRaisedUsd =
      quoteAsset === 'SOL' ? totalQuoteToGraduate * effectiveSolPrice : totalQuoteToGraduate;
    const reservedLpPct = 100 - supplyOnCurvePct;
    const estDammV2LpUsd = quoteRaisedUsd + (reservedLpPct / 100) * effectiveGradUsd;
    const liqToMcPct = effectiveGradUsd > 0 ? (estDammV2LpUsd / effectiveGradUsd) * 100 : 0;
    const k = 1 - Math.sqrt(effectiveStartQuote / effectiveGradQuote);

    return {
      totalQuoteToGraduate,
      estDammV2LpUsd,
      liqToMcPct,
      reservedLpPct,
      k,
    };
  }, [
    supplyOnCurvePct,
    effectiveStartQuote,
    effectiveGradQuote,
    quoteAsset,
    effectiveSolPrice,
    effectiveGradUsd,
  ]);

  // Developer Initial Buy Calculation (exact constant-product curve inversion)
  const devBuySummary = useMemo(() => {
    const { totalQuoteToGraduate, k } = curveMath;
    if (devBuyMode === 'quote') {
      const spend = Math.max(0, Number.parseFloat(devBuyQuoteInput) || 0);
      if (spend <= 0 || totalQuoteToGraduate <= 0) {
        return { quoteSpend: 0, supplyPct: 0, estTokens: 0 };
      }
      const qRatio = Math.min(0.99, spend / totalQuoteToGraduate);
      // Invert qRatio = u * (1 - k) / (1 - k * u)  =>  u = qRatio / (1 - k + k * qRatio)
      const u = qRatio / Math.max(0.0001, 1 - k + k * qRatio);
      const supplyPct = Math.min(69, u * supplyOnCurvePct);
      const estTokens = (supplyPct / 100) * totalSupply;
      return { quoteSpend: spend, supplyPct, estTokens };
    } else {
      const pct = Math.min(69, Math.max(0, Number.parseFloat(devBuyPctInput) || 0));
      if (pct <= 0) {
        return { quoteSpend: 0, supplyPct: 0, estTokens: 0 };
      }
      const u = Math.min(0.99, pct / supplyOnCurvePct);
      const denom = Math.max(0.0001, 1 - k * u);
      const quoteSpend = totalQuoteToGraduate * ((u * (1 - k)) / denom);
      const estTokens = (pct / 100) * totalSupply;
      return { quoteSpend, supplyPct: pct, estTokens };
    }
  }, [devBuyMode, devBuyQuoteInput, devBuyPctInput, curveMath, supplyOnCurvePct, totalSupply]);

  // 3-Layer Fee Totals
  const activeCustomCurveBps =
    feeSink === 'none' || feeSink === 'liquidity_pool' ? 0 : customCurveFeeBps;
  const activeCustomPostGradBps = feeSink === 'none' ? 0 : customPostGradFeeBps;
  const totalCurveFeeBps =
    PLATFORM_CURVE_FEE_BPS + METEORA_DYNAMIC_CURVE_FEE_BPS + activeCustomCurveBps;
  const totalPostGradFeeBps =
    PLATFORM_POST_GRAD_FEE_BPS + METEORA_DYNAMIC_POST_GRAD_FEE_BPS + activeCustomPostGradBps;
  // Base on-chain fee (Platform + Custom; Meteora dynamic adds up to 0.40% volatility surge)
  const baseOnChainCurveFeeBps = Math.max(25, PLATFORM_CURVE_FEE_BPS + activeCustomCurveBps);

  // Cost Estimate
  const costEstimate = useMemo(() => {
    return estimateLaunchCosts({
      firstBuySol: quoteAsset === 'SOL' ? devBuySummary.quoteSpend : 0,
      quoteAsset,
    });
  }, [devBuySummary.quoteSpend, quoteAsset]);

  // Form Validation
  const validation = useMemo(() => {
    return validateLaunchParams({
      name,
      symbol,
      description,
      startingMcUsd: effectiveStartUsd,
      graduationMcUsd: effectiveGradUsd,
      totalSupply,
      supplyOnCurvePct,
      customCurveFeeBps: activeCustomCurveBps,
      customPostGradFeeBps: activeCustomPostGradBps,
      firstBuySol: quoteAsset === 'SOL' ? devBuySummary.quoteSpend : 0,
      devBuySupplyPct: devBuySummary.supplyPct,
      devnetFastTest: isDevnetFastTest && quoteAsset === 'SOL',
      devnetStartingMcSol,
      devnetGraduationMcSol,
    });
  }, [
    name,
    symbol,
    description,
    effectiveStartUsd,
    effectiveGradUsd,
    totalSupply,
    supplyOnCurvePct,
    activeCustomCurveBps,
    activeCustomPostGradBps,
    quoteAsset,
    devBuySummary.quoteSpend,
    devBuySummary.supplyPct,
    isDevnetFastTest,
    devnetStartingMcSol,
    devnetGraduationMcSol,
  ]);

  const cleanSymbol = symbol.trim().replace(/^\$/, '').toUpperCase();
  const isBlockedByAntiVamp = Boolean(antiVampLock);

  const antiVampHoursRemaining = useMemo(() => {
    if (!antiVampLock) return 0;
    return Math.max(1, Math.ceil((antiVampLock.expiresAt - Date.now()) / (1000 * 60 * 60)));
  }, [antiVampLock]);

  // Launch Execution Handler
  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setLaunchError(null);

    if (!connected || !publicKey) {
      openWalletModal(true);
      return;
    }

    if (isBlockedByAntiVamp) {
      setLaunchError(
        `Ticker $${cleanSymbol} is protected by Printr Anti-Vamp (${antiVampHoursRemaining}h remaining). Choose an original ticker.`
      );
      return;
    }

    if (!validation.valid) {
      setLaunchError(validation.errors[0] || 'Please fix form validation errors before launching.');
      return;
    }

    // Ensure artwork exists (auto-generate crisp Fat Choi CMY art if user didn't upload one)
    const finalImage =
      imageDataUrl || generateProceduralAvatarDataUrl(cleanSymbol || name || 'PRINTR', 0);
    if (!imageDataUrl && finalImage) {
      setImageDataUrl(finalImage);
    }

    setLaunching(true);
    setLaunchStep(1);

    try {
      // Step 1: Upload Metaplex Metadata via POST /api/metadata
      const socials = {
        website: website.trim() || undefined,
        twitter: twitter.trim() || undefined,
        telegram: telegram.trim() || undefined,
        github: github.trim() || undefined,
      };

      const metaRes = await fetch('/api/metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          symbol: cleanSymbol,
          description:
            description.trim() ||
            `${name.trim()} ($${cleanSymbol}) launched on Printr V2 via Meteora Dynamic Bonding Curve.`,
          image: finalImage,
          socials,
          profileId,
          feeSink,
          quoteAsset,
        }),
      });

      if (!metaRes.ok) {
        const errBody = (await metaRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Failed to upload Metaplex metadata.');
      }

      const metaData = (await metaRes.json()) as { id: string; uri: string; imageHash?: string };
      // Resolve absolute short URI (<200 bytes for Metaplex on-chain limit)
      const metadataUri = metaData.uri.startsWith('http')
        ? metaData.uri
        : `${window.location.origin}${metaData.uri}`;

      // Step 2 & 3: Sign & Confirm Meteora DBC Config + Pool Transactions
      setLaunchStep(2);

      const launchResult = await launchPrintrToken({
        connection,
        walletPublicKey: publicKey,
        signAllTransactions,
        signTransaction,
        metadataUri,
        network,
        solPriceUsd: effectiveSolPrice,
        params: {
          name: name.trim(),
          symbol: cleanSymbol,
          description: description.trim() || undefined,
          profileId,
          feeSink,
          quoteAsset,
          totalSupply,
          supplyOnCurvePct,
          startingMcUsd: effectiveStartUsd,
          graduationMcUsd: effectiveGradUsd,
          devnetFastTest: isDevnetFastTest && quoteAsset === 'SOL',
          devnetStartingMcSol,
          devnetGraduationMcSol,
          customCurveFeeBps: activeCustomCurveBps,
          customPostGradFeeBps: activeCustomPostGradBps,
          antiSniperEnabled,
          antiSniperStartBps: 5000,
          antiSniperDurationSec: 120,
          firstBuySol: devBuySummary.quoteSpend,
        },
        onStep: (step) => {
          if (step === 'signing') setLaunchStep(2);
          if (step === 'confirming_config' || step === 'confirming_pool') setLaunchStep(3);
        },
      });

      setLaunchStep(3);

      // Step 4: Register live on-chain DBC Pool in Printr Pool Registry (+500 $PRINT points)
      setLaunchStep(4);
      const createdAt = Date.now();

      try {
        await fetch('/api/pools', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mint: launchResult.mint,
            poolAddress: launchResult.poolAddress,
            configAddress: launchResult.configAddress,
            configSig: launchResult.configSig,
            txSignature: launchResult.poolSig,
            network,
            name: name.trim(),
            symbol: cleanSymbol,
            description:
              description.trim() ||
              `${name.trim()} ($${cleanSymbol}) printed on Meteora DBC Solana.`,
            image: finalImage,
            imageHash: metaData.imageHash,
            metadataUri,
            socials,
            creator: publicKey.toBase58(),
            createdAt,
            profileId,
            feeSink,
            quoteAsset,
            totalSupply,
            supplyOnCurvePct,
            startingMcUsd: effectiveStartUsd,
            graduationMcUsd: effectiveGradUsd,
            customCurveFeeBps: activeCustomCurveBps,
            customPostGradFeeBps: activeCustomPostGradBps,
            antiSniperEnabled,
            antiSniperStartBps: 5000,
            antiSniperDurationSec: 120,
            migrationQuoteThreshold: curveMath.totalQuoteToGraduate,
            initialQuoteReserve: devBuySummary.quoteSpend,
            quoteReserve: devBuySummary.quoteSpend,
            solPriceUsd: effectiveSolPrice,
            fees: {
              platformCurveBps: PLATFORM_CURVE_FEE_BPS,
              meteoraDynamicCurveBps: METEORA_DYNAMIC_CURVE_FEE_BPS,
              customCurveBps: activeCustomCurveBps,
              platformPostGradBps: PLATFORM_POST_GRAD_FEE_BPS,
              meteoraDynamicPostGradBps: METEORA_DYNAMIC_POST_GRAD_FEE_BPS,
              customPostGradBps: activeCustomPostGradBps,
              antiSniperEnabled,
              antiSniperStartBps: 5000,
              antiSniperDurationSec: 120,
            },
            isDemo: false,
            isOnChain: true,
          }),
        });
      } catch {
        // Pool is already confirmed on-chain; proceed to thermal receipt modal
      }

      // Open Iconic Thermal Receipt Modal
      setReceipt({
        name: name.trim(),
        symbol: cleanSymbol,
        image: finalImage,
        mint: launchResult.mint,
        poolAddress: launchResult.poolAddress,
        configAddress: launchResult.configAddress,
        configSig: launchResult.configSig,
        poolSig: launchResult.poolSig,
        network,
        profileId,
        feeSink,
        quoteAsset,
        startingMcUsd: effectiveStartUsd,
        graduationMcUsd: effectiveGradUsd,
        curveTotalFeeBps: totalCurveFeeBps,
        postGradTotalFeeBps: totalPostGradFeeBps,
        antiSniperEnabled,
        devBuyQuote: devBuySummary.quoteSpend,
        createdAt,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Transaction rejected or failed on Solana. Check wallet balance and try again.';
      setLaunchError(msg);
    } finally {
      setLaunching(false);
    }
  };

  const resetFormForAnotherPrint = () => {
    setReceipt(null);
    setName('');
    setSymbol('');
    setDescription('');
    setDevBuyQuoteInput('');
    setDevBuyPctInput('');
    setLaunchStep(0);
    setLaunchError(null);
  };

  const STEP_LABELS = [
    { step: 1 as LaunchStep, label: 'Uploading Metaplex Metadata' },
    { step: 2 as LaunchStep, label: 'Signing Meteora DBC Config & Pool Txs' },
    { step: 3 as LaunchStep, label: 'Confirming on Solana' },
    { step: 4 as LaunchStep, label: 'Registering Pool & Awarding $PRINT' },
  ];

  return (
    <>
      <form onSubmit={handleLaunch} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* ================================================================
            LEFT / MAIN CONFIGURATOR (lg:col-span-8)
           ================================================================ */}
        <div className="space-y-6 lg:col-span-8">
          {/* SECTION 1: TOKEN IDENTITY */}
          <section className="rounded-xl border border-[#2b2b2b] bg-[#151515]/90 p-5 sm:p-6">
            <div className="mb-5 flex items-center justify-between border-b border-[#2b2b2b] pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded border border-[#04aef0]/40 bg-[#04aef0]/10 font-mono text-xs font-bold text-[#04aef0]">
                  01
                </span>
                <h2 className="font-monument text-sm font-bold uppercase tracking-wide text-[#f0f0f0]">
                  Token Identity
                </h2>
              </div>
              <span className="font-mono text-[11px] uppercase text-[#757575]">
                METAPLEX SPL METADATA
              </span>
            </div>

            <div className="flex flex-col gap-6 sm:flex-row">
              {/* Circular Artwork Dropzone + 1-Click Fat Choi Generator */}
              <div className="flex shrink-0 flex-col items-center gap-2.5">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`group relative flex h-36 w-36 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-full border-2 border-dashed transition-all ${
                    isDragging
                      ? 'border-[#04aef0] bg-[#04aef0]/10 scale-[1.02]'
                      : imageDataUrl
                        ? 'border-[#04aef0]/70 bg-[#101010]'
                        : 'border-[#757575] bg-[#191919] hover:border-[#bebebe]'
                  }`}
                >
                  {imageDataUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageDataUrl}
                        alt="Token artwork preview"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 opacity-0 transition group-hover:opacity-100">
                        <ImagePlus className="h-5 w-5 text-[#f0f0f0]" />
                        <span className="mt-1 font-mono text-[10px] uppercase text-[#f0f0f0]">
                          CHANGE
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center px-3 text-center">
                      <ImagePlus className="mb-1.5 h-6 w-6 text-[#a6a6a6] transition group-hover:text-[#04aef0]" />
                      <span className="font-mono text-[10px] font-semibold uppercase leading-tight text-[#bebebe]">
                        DRAG OR CLICK TO UPLOAD
                      </span>
                      <span className="mt-1 font-mono text-[9px] uppercase text-[#757575]">
                        JPG/PNG/GIF MAX 4MB
                      </span>
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) processImageFile(file);
                    }}
                  />
                </div>

                {/* 1-Click Fat Choi / CMY Procedural Art Generator */}
                <button
                  type="button"
                  onClick={handleGeneratePresetAvatar}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#333333] bg-[#191919] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase text-[#bebebe] transition hover:border-[#d1157a] hover:text-[#f0f0f0]"
                >
                  <FatChoiIcon className="h-4 w-4" />
                  1-Click Fat Choi Art
                </button>
                {imageError && (
                  <p className="max-w-[160px] text-center font-mono text-[10px] text-[#fa7777]">
                    {imageError}
                  </p>
                )}
              </div>

              {/* Name, Symbol + Anti-Vamp Check, Description */}
              <div className="flex-1 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* TOKEN NAME */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase">
                      <label htmlFor="token-name" className="text-[#a6a6a6]">
                        TOKEN NAME <span className="text-[#fa7777]">*</span>
                      </label>
                      <span className="text-[#757575]">{name.length}/31</span>
                    </div>
                    <input
                      id="token-name"
                      type="text"
                      maxLength={31}
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Fat Choi Printer"
                      className="w-full rounded-md border border-[#2b2b2b] bg-[#191919] px-3 py-2.5 font-mono text-sm text-[#f0f0f0] placeholder:text-[#525252] transition focus:border-[#04aef0] focus:outline-none"
                    />
                  </div>

                  {/* TOKEN SYMBOL + ANTI-VAMP */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase">
                      <label htmlFor="token-symbol" className="text-[#a6a6a6]">
                        TOKEN SYMBOL <span className="text-[#fa7777]">*</span>
                      </label>
                      <span className="flex items-center gap-1.5 text-[#757575]">
                        {antiVampChecking && (
                          <Loader2 className="h-3 w-3 animate-spin text-[#04aef0]" />
                        )}
                        {cleanSymbol.length}/10
                      </span>
                    </div>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-[#757575]">
                        $
                      </span>
                      <input
                        id="token-symbol"
                        type="text"
                        maxLength={10}
                        required
                        value={symbol}
                        onChange={(e) =>
                          setSymbol(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase())
                        }
                        placeholder="CHOI"
                        className={`w-full rounded-md border bg-[#191919] py-2.5 pl-7 pr-9 font-mono text-sm font-bold uppercase text-[#f0f0f0] placeholder:text-[#525252] transition focus:outline-none ${
                          isBlockedByAntiVamp
                            ? 'border-[#f83b3b] focus:border-[#f83b3b]'
                            : 'border-[#2b2b2b] focus:border-[#04aef0]'
                        }`}
                      />
                      {cleanSymbol.length >= 2 && !antiVampChecking && (
                        <span
                          className="absolute right-2.5 top-1/2 -translate-y-1/2"
                          title={
                            isBlockedByAntiVamp
                              ? 'Blocked by Anti-Vamp 48h Lock'
                              : 'Ticker available (Anti-Vamp clear)'
                          }
                        >
                          {isBlockedByAntiVamp ? (
                            <ShieldAlert className="h-4 w-4 text-[#f83b3b]" />
                          ) : (
                            <ShieldCheck className="h-4 w-4 text-[#00ff94]" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Anti-Vamp Red Warning Banner */}
                {antiVampLock && (
                  <div className="flex items-start gap-3 rounded-lg border border-[#f83b3b]/60 bg-[#550808]/40 p-3 font-mono text-xs">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#fa7777]" />
                    <div className="space-y-0.5">
                      <div className="font-bold uppercase text-[#fa7777]">
                        ANTI-VAMP 48H TICKER LOCK TRIGGERED — ${antiVampLock.symbol} BLOCKED
                      </div>
                      <p className="text-[11px] text-[#dddddd]">
                        Protected token{' '}
                        <span className="font-bold text-[#f0f0f0]">
                          {antiVampLock.protectedName}
                        </span>{' '}
                        exceeded $100K 24h volume ({formatCompactUsd(antiVampLock.volume24hUsd)}).
                        Copycat launches using{' '}
                        <span className="font-bold text-[#fa7777]">${antiVampLock.symbol}</span>{' '}
                        are locked for{' '}
                        <span className="font-bold text-[#f8ec1d]">
                          ~{antiVampHoursRemaining}h
                        </span>
                        .
                      </p>
                    </div>
                  </div>
                )}

                {/* DESCRIPTION */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase">
                    <label htmlFor="token-desc" className="text-[#a6a6a6]">
                      DESCRIPTION
                    </label>
                    <span className="text-[#757575]">{description.length}/255</span>
                  </div>
                  <textarea
                    id="token-desc"
                    rows={3}
                    maxLength={255}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell believers why this token prints. Stored in Metaplex JSON metadata..."
                    className="w-full resize-none rounded-md border border-[#2b2b2b] bg-[#191919] px-3 py-2 font-sans text-sm text-[#f0f0f0] placeholder:text-[#525252] transition focus:border-[#04aef0] focus:outline-none"
                  />
                </div>

                {/* Collapsible Social Links */}
                <div className="rounded-lg border border-[#2b2b2b] bg-[#101010]">
                  <button
                    type="button"
                    onClick={() => setShowSocials((s) => !s)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 font-mono text-xs uppercase text-[#a6a6a6] transition hover:text-[#f0f0f0]"
                  >
                    <span className="flex items-center gap-2">
                      <Globe className="h-3.5 w-3.5 text-[#04aef0]" />
                      Add Social Links (Optional)
                    </span>
                    {showSocials ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showSocials && (
                    <div className="grid grid-cols-1 gap-3 border-t border-[#2b2b2b] p-3.5 sm:grid-cols-2">
                      <div className="relative">
                        <Globe className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#757575]" />
                        <input
                          type="url"
                          value={website}
                          onChange={(e) => setWebsite(e.target.value)}
                          placeholder="https://website.xyz"
                          className="w-full rounded border border-[#2b2b2b] bg-[#191919] py-2 pl-8 pr-3 font-mono text-xs text-[#f0f0f0] placeholder:text-[#525252] focus:border-[#04aef0] focus:outline-none"
                        />
                      </div>
                      <div className="relative">
                        <Send className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#757575]" />
                        <input
                          type="text"
                          value={twitter}
                          onChange={(e) => setTwitter(e.target.value)}
                          placeholder="https://x.com/handle"
                          className="w-full rounded border border-[#2b2b2b] bg-[#191919] py-2 pl-8 pr-3 font-mono text-xs text-[#f0f0f0] placeholder:text-[#525252] focus:border-[#04aef0] focus:outline-none"
                        />
                      </div>
                      <div className="relative">
                        <MessageCircle className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#757575]" />
                        <input
                          type="text"
                          value={telegram}
                          onChange={(e) => setTelegram(e.target.value)}
                          placeholder="https://t.me/channel"
                          className="w-full rounded border border-[#2b2b2b] bg-[#191919] py-2 pl-8 pr-3 font-mono text-xs text-[#f0f0f0] placeholder:text-[#525252] focus:border-[#04aef0] focus:outline-none"
                        />
                      </div>
                      <div className="relative">
                        <Github className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#757575]" />
                        <input
                          type="text"
                          value={github}
                          onChange={(e) => setGithub(e.target.value)}
                          placeholder="https://github.com/org"
                          className="w-full rounded border border-[#2b2b2b] bg-[#191919] py-2 pl-8 pr-3 font-mono text-xs text-[#f0f0f0] placeholder:text-[#525252] focus:border-[#04aef0] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: V2 LAUNCH PROFILE & BONDING CURVE */}
          <section className="rounded-xl border border-[#2b2b2b] bg-[#151515]/90 p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#2b2b2b] pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded border border-[#d1157a]/40 bg-[#d1157a]/10 font-mono text-xs font-bold text-[#ec6bff]">
                  02
                </span>
                <h2 className="font-monument text-sm font-bold uppercase tracking-wide text-[#f0f0f0]">
                  V2 Launch Profile & Curve
                </h2>
              </div>

              {/* Devnet Fast-Test Mode Switch (ONLY shown on Solana Devnet) */}
              {network === 'devnet' ? (
                <button
                  type="button"
                  onClick={() => setDevnetFastTest((v) => !v)}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase transition cursor-pointer ${
                    isDevnetFastTest
                      ? 'border-[#00ff94]/60 bg-[#00ff94]/15 text-[#00ff94] shadow-[0_0_16px_-4px_rgba(0,255,148,0.45)]'
                      : 'border-[#333333] bg-[#191919] text-[#a6a6a6] hover:border-[#555555]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Devnet Fast-Test (1→5 SOL)</span>
                  <span
                    className={`inline-block h-3.5 w-6 rounded-full p-0.5 transition ${
                      isDevnetFastTest ? 'bg-[#00ff94]' : 'bg-[#333333]'
                    }`}
                  >
                    <span
                      className={`block h-2.5 w-2.5 rounded-full bg-[#0a0a0a] transition-transform ${
                        isDevnetFastTest ? 'translate-x-2.5' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#04aef0]/40 bg-[#04aef0]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase text-[#04aef0]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#04aef0]" />
                  MAINNET · LIVE USD/SOL CURVES
                </span>
              )}
            </div>

            {isDevnetFastTest && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#00ff94]/30 bg-[#00ff94]/8 px-3.5 py-2.5 font-mono text-[11px] text-[#bebebe]">
                <span>
                  <strong className="text-[#00ff94]">DEVNET FAST-TEST ACTIVE:</strong> Scales
                  starting → graduation MC to{' '}
                  <strong className="text-[#f0f0f0]">
                    {devnetStartingMcSol} SOL → {devnetGraduationMcSol} SOL
                  </strong>{' '}
                  so you can launch, trade & graduate to DAMM v2 using free Devnet faucet SOL!
                </span>
              </div>
            )}

            {/* 4 Launch Profile Cards */}
            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {LAUNCH_PROFILE_LIST.map((preset) => {
                const selected = profileId === preset.id;
                const mcLabel =
                  isDevnetFastTest && quoteAsset === 'SOL'
                    ? preset.id === 'custom'
                      ? 'Custom SOL'
                      : `${preset.devnetStartingMcSol} → ${preset.devnetGraduationMcSol} SOL`
                    : preset.id === 'custom'
                      ? '$15K–$1M Cap'
                      : `${formatCompactUsd(preset.startingMcUsd)} → ${formatCompactUsd(preset.graduationMcUsd)}`;

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectProfile(preset.id)}
                    className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition ${
                      selected
                        ? 'border-[#04aef0] bg-[#04aef0]/10 shadow-[0_0_20px_-8px_rgba(4,174,240,0.65)]'
                        : 'border-[#2b2b2b] bg-[#101010] hover:border-[#3f3f3f] hover:bg-[#191919]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-monument text-xs font-bold uppercase text-[#f0f0f0]">
                          {preset.name}
                        </span>
                        {preset.id === 'custom' ? (
                          <Sliders className="h-3.5 w-3.5 text-[#f8ec1d]" />
                        ) : (
                          selected && <CheckCircle2 className="h-3.5 w-3.5 text-[#04aef0]" />
                        )}
                      </div>
                      <div className="mt-1.5 font-mono text-xs font-bold text-[#f8ec1d]">
                        {mcLabel}
                      </div>
                    </div>
                    <p className="mt-2 font-sans text-[11px] leading-snug text-[#a6a6a6]">
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Custom Curve Controls */}
            {profileId === 'custom' && (
              <div className="mb-5 space-y-4 rounded-lg border border-[#333333] bg-[#101010] p-4">
                <div className="flex items-center justify-between font-mono text-[11px] uppercase text-[#f8ec1d]">
                  <span className="flex items-center gap-1.5 font-bold">
                    <Sliders className="h-3.5 w-3.5" />
                    Custom Meteora DBC Curve Parameters
                  </span>
                  <span className="text-[#757575]">
                    {isDevnetFastTest && quoteAsset === 'SOL' ? 'SOL UNITS (DEVNET)' : 'USD TARGETS'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {isDevnetFastTest && quoteAsset === 'SOL' ? (
                    <>
                      <div>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span className="text-[#a6a6a6]">STARTING MC (SOL)</span>
                          <span className="font-bold text-[#f0f0f0]">
                            {devnetStartingMcSol} SOL
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={20}
                          step={0.5}
                          value={devnetStartingMcSol}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDevnetStartingMcSol(val);
                            if (devnetGraduationMcSol < val * 2) {
                              setDevnetGraduationMcSol(Number((val * 2.5).toFixed(1)));
                            }
                          }}
                          className="w-full accent-[#04aef0]"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span className="text-[#a6a6a6]">GRADUATION MC (SOL)</span>
                          <span className="font-bold text-[#f8ec1d]">
                            {devnetGraduationMcSol} SOL
                          </span>
                        </div>
                        <input
                          type="range"
                          min={Math.max(2, Math.ceil(devnetStartingMcSol * 2))}
                          max={100}
                          step={1}
                          value={devnetGraduationMcSol}
                          onChange={(e) => setDevnetGraduationMcSol(Number(e.target.value))}
                          className="w-full accent-[#f8ec1d]"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span className="text-[#a6a6a6]">STARTING MC (USD)</span>
                          <span className="font-bold text-[#f0f0f0]">
                            {formatCompactUsd(startingMcUsd)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1_000}
                          max={50_000}
                          step={500}
                          value={startingMcUsd}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setStartingMcUsd(val);
                            if (graduationMcUsd < val * 2) {
                              setGraduationMcUsd(Math.max(15_000, val * 3));
                            }
                          }}
                          className="w-full accent-[#04aef0]"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span className="text-[#a6a6a6]">GRADUATION MC ($15K–$1M)</span>
                          <span className="font-bold text-[#f8ec1d]">
                            {formatCompactUsd(graduationMcUsd)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={15_000}
                          max={1_000_000}
                          step={5_000}
                          value={graduationMcUsd}
                          onChange={(e) => setGraduationMcUsd(Number(e.target.value))}
                          className="w-full accent-[#f8ec1d]"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Total Supply + Supply on Curve Slider */}
                <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 font-mono text-[11px] uppercase text-[#a6a6a6]">
                      TOTAL TOKEN SUPPLY
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {SUPPLY_PRESETS.map((sp) => (
                        <button
                          key={sp.label}
                          type="button"
                          onClick={() => setTotalSupply(sp.value)}
                          className={`rounded border py-1.5 font-mono text-xs font-bold transition ${
                            totalSupply === sp.value
                              ? 'border-[#04aef0] bg-[#04aef0]/15 text-[#f0f0f0]'
                              : 'border-[#2b2b2b] bg-[#191919] text-[#a6a6a6] hover:border-[#3f3f3f]'
                          }`}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between font-mono text-[11px]">
                      <span className="text-[#a6a6a6]">SUPPLY ON CURVE (60%–90%)</span>
                      <span className="font-bold text-[#04aef0]">
                        {supplyOnCurvePct}% Curve / {100 - supplyOnCurvePct}% LP
                      </span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={90}
                      step={1}
                      value={supplyOnCurvePct}
                      onChange={(e) => setSupplyOnCurvePct(Number(e.target.value))}
                      className="w-full accent-[#d1157a]"
                    />
                    <div className="mt-1 flex justify-between font-mono text-[10px] text-[#757575]">
                      <span>Deeper DAMM v2 LP</span>
                      <span>
                        Liq/MC: <strong className="text-[#f8ec1d]">{curveMath.liqToMcPct.toFixed(1)}%</strong>
                      </span>
                      <span>Lower Grad Cost</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Embedded Interactive SVG Bonding Curve Visualizer */}
            <CurvePreviewChart
              startingMcUsd={effectiveStartUsd}
              graduationMcUsd={effectiveGradUsd}
              startingMcQuote={effectiveStartQuote}
              graduationMcQuote={effectiveGradQuote}
              supplyOnCurvePct={supplyOnCurvePct}
              totalSupply={totalSupply}
              quoteAsset={quoteAsset}
              solPriceUsd={effectiveSolPrice}
              devBuyPct={devBuySummary.supplyPct}
              antiSniperEnabled={antiSniperEnabled}
              baseFeeBps={baseOnChainCurveFeeBps}
              devnetFastTest={isDevnetFastTest && quoteAsset === 'SOL'}
            />
          </section>

          {/* SECTION 3: V2 FEE DISTRIBUTION MODEL & 3-LAYER CUSTOM FEES */}
          <section className="rounded-xl border border-[#2b2b2b] bg-[#151515]/90 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-[#2b2b2b] pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded border border-[#f8ec1d]/40 bg-[#f8ec1d]/10 font-mono text-xs font-bold text-[#f8ec1d]">
                  03
                </span>
                <h2 className="font-monument text-sm font-bold uppercase tracking-wide text-[#f0f0f0]">
                  Fee Routing & Anti-Sniper
                </h2>
              </div>
              <span className="font-mono text-[11px] uppercase text-[#757575]">
                IMMUTABLE AT LAUNCH
              </span>
            </div>

            {/* 5 Fee Distribution Model Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FEE_CARDS.map(({ id, badge, Icon }) => {
                const info = FEE_MODEL_INFO[id];
                const selected = feeSink === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectFeeSink(id)}
                    className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition ${
                      selected
                        ? 'border-[#04aef0] bg-[#191919] ring-1 ring-[#04aef0]/40'
                        : 'border-[#2b2b2b] bg-[#101010] hover:border-[#3f3f3f]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2b2b2b] bg-[#151515]"
                          style={{ color: info.accentHex }}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="rounded border border-[#2b2b2b] bg-[#151515] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#a6a6a6]">
                          {badge}
                        </span>
                      </div>
                      <div className="mt-2.5 font-mono text-xs font-bold uppercase text-[#f0f0f0]">
                        {info.name}
                      </div>
                      <p className="mt-1 font-sans text-[11px] leading-snug text-[#a6a6a6]">
                        {info.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* LP Compounding Printr V2 Special Notice */}
            {feeSink === 'liquidity_pool' && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#00ff94]/35 bg-[#00ff94]/8 p-3 font-mono text-[11px] text-[#dddddd]">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#00ff94]" />
                <div>
                  <strong className="text-[#00ff94]">PRINTR V2 LP COMPOUNDING NOTE:</strong> No
                  custom fees are collected during the bonding curve phase (`0.00%`). Once your
                  token graduates to Meteora DAMM v2, 100% of post-graduation custom fees compound
                  natively back into pool liquidity (`MigratedCollectFeeMode.Compounding`).
                </div>
              </div>
            )}

            {/* 3-Layer Custom Fee Sliders & Transparent Stack */}
            <div className="mt-5 grid grid-cols-1 gap-4 rounded-lg border border-[#2b2b2b] bg-[#101010] p-4 sm:grid-cols-2">
              {/* Bonding Curve Custom Fee */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="uppercase text-[#a6a6a6]">BONDING CURVE CUSTOM FEE</span>
                  <span className="font-bold text-[#04aef0]">
                    {(activeCustomCurveBps / 100).toFixed(2)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={MAX_CUSTOM_CURVE_FEE_BPS}
                  step={5}
                  disabled={feeSink === 'none' || feeSink === 'liquidity_pool'}
                  value={activeCustomCurveBps}
                  onChange={(e) => setCustomCurveFeeBps(Number(e.target.value))}
                  className="w-full accent-[#04aef0] disabled:cursor-not-allowed disabled:opacity-40"
                />
                {/* 3-Layer Visual Bar */}
                <div className="space-y-1 font-mono text-[10px]">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#1f1f1f]">
                    <div
                      style={{ width: `${(PLATFORM_CURVE_FEE_BPS / 200) * 100}%` }}
                      className="bg-[#757575]"
                      title="Platform 0.40%"
                    />
                    <div
                      style={{ width: `${(METEORA_DYNAMIC_CURVE_FEE_BPS / 200) * 100}%` }}
                      className="bg-[#d1157a]"
                      title="Meteora Dynamic <= 0.40%"
                    />
                    <div
                      style={{ width: `${(activeCustomCurveBps / 200) * 100}%` }}
                      className="bg-[#04aef0]"
                      title="Custom Fee"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between text-[#a6a6a6]">
                    <span>
                      Platform 0.40% + Dynamic ≤0.40% + Custom{' '}
                      {(activeCustomCurveBps / 100).toFixed(2)}%
                    </span>
                    <span className="font-bold text-[#f0f0f0]">
                      Max {(totalCurveFeeBps / 100).toFixed(2)}% / 2.00%
                    </span>
                  </div>
                </div>
              </div>

              {/* Post-Graduation DAMM v2 Custom Fee */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="uppercase text-[#a6a6a6]">POST-GRAD DAMM v2 CUSTOM FEE</span>
                  <span className="font-bold text-[#f8ec1d]">
                    {(activeCustomPostGradBps / 100).toFixed(2)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={MAX_CUSTOM_POST_GRAD_FEE_BPS}
                  step={5}
                  disabled={feeSink === 'none'}
                  value={activeCustomPostGradBps}
                  onChange={(e) => setCustomPostGradFeeBps(Number(e.target.value))}
                  className="w-full accent-[#f8ec1d] disabled:cursor-not-allowed disabled:opacity-40"
                />
                {/* 3-Layer Visual Bar */}
                <div className="space-y-1 font-mono text-[10px]">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#1f1f1f]">
                    <div
                      style={{ width: `${(PLATFORM_POST_GRAD_FEE_BPS / 200) * 100}%` }}
                      className="bg-[#757575]"
                      title="Platform 0.25%"
                    />
                    <div
                      style={{ width: `${(METEORA_DYNAMIC_POST_GRAD_FEE_BPS / 200) * 100}%` }}
                      className="bg-[#d1157a]"
                      title="Meteora Dynamic <= 0.40%"
                    />
                    <div
                      style={{ width: `${(activeCustomPostGradBps / 200) * 100}%` }}
                      className="bg-[#f8ec1d]"
                      title="Custom Fee"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between text-[#a6a6a6]">
                    <span>
                      Platform 0.25% + Dynamic ≤0.40% + Custom{' '}
                      {(activeCustomPostGradBps / 100).toFixed(2)}%
                    </span>
                    <span className="font-bold text-[#f0f0f0]">
                      Max {(totalPostGradFeeBps / 100).toFixed(2)}% / 2.00%
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Anti-Sniper Exponential Fee Decay Toggle */}
            <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-[#2b2b2b] bg-[#101010] p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-[#f0f0f0]">
                  <ShieldCheck className="h-4 w-4 text-[#ec6bff]" />
                  Anti-Sniper Exponential Fee Decay
                  <span className="rounded bg-[#d1157a]/20 px-1.5 py-0.5 text-[10px] text-[#ec6bff]">
                    50% → {(baseOnChainCurveFeeBps / 100).toFixed(2)}% / 120s
                  </span>
                </div>
                <p className="font-sans text-xs text-[#a6a6a6]">
                  Taxes block-0 MEV sniper bots via Meteora{' '}
                  <code className="font-mono text-[11px] text-[#bebebe]">
                    FeeSchedulerExponential
                  </code>{' '}
                  while <code className="font-mono text-[11px] text-[#bafa77]">enableFirstSwapWithMinFee</code>{' '}
                  lets your atomic dev buy skip the sniper tax.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={antiSniperEnabled}
                onClick={() => setAntiSniperEnabled((v) => !v)}
                className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition ${
                  antiSniperEnabled
                    ? 'border-[#d1157a] bg-[#d1157a]/30'
                    : 'border-[#333333] bg-[#191919]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition ${
                    antiSniperEnabled
                      ? 'translate-x-7 bg-[#ec6bff]'
                      : 'translate-x-1 bg-[#757575]'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* SECTION 4: QUOTE MINT & ATOMIC DEV INITIAL BUY */}
          <section className="rounded-xl border border-[#2b2b2b] bg-[#151515]/90 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-[#2b2b2b] pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded border border-[#00ff94]/40 bg-[#00ff94]/10 font-mono text-xs font-bold text-[#00ff94]">
                  04
                </span>
                <h2 className="font-monument text-sm font-bold uppercase tracking-wide text-[#f0f0f0]">
                  Quote Mint & Atomic Dev Buy
                </h2>
              </div>
              <span className="font-mono text-[11px] uppercase text-[#757575]">
                OPTIONAL FIRST SWAP
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-12">
              {/* Quote Mint Selector */}
              <div className="sm:col-span-5">
                <div className="mb-2 font-mono text-[11px] uppercase text-[#a6a6a6]">
                  QUOTE ASSET
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['SOL', 'USDC'] as QuoteAssetSymbol[]).map((asset) => {
                    const active = quoteAsset === asset;
                    return (
                      <button
                        key={asset}
                        type="button"
                        onClick={() => setQuoteAsset(asset)}
                        className={`flex flex-col items-start rounded-lg border p-3 font-mono transition ${
                          active
                            ? 'border-[#04aef0] bg-[#04aef0]/12 text-[#f0f0f0]'
                            : 'border-[#2b2b2b] bg-[#101010] text-[#a6a6a6] hover:border-[#3f3f3f]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="text-sm font-bold">{asset}</span>
                          <Coins
                            className={`h-4 w-4 ${active ? 'text-[#04aef0]' : 'text-[#525252]'}`}
                          />
                        </div>
                        <span className="mt-1 text-[10px] text-[#757575]">
                          {asset === 'SOL' ? 'Native WSOL (9d)' : 'SPL Stable (6d)'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Developer Initial Buy */}
              <div className="sm:col-span-7">
                <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase">
                  <span className="text-[#a6a6a6]">DEVELOPER INITIAL BUY (0%–69%)</span>
                  <div className="inline-flex rounded border border-[#2b2b2b] bg-[#101010] p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setDevBuyMode('quote')}
                      className={`rounded px-2 py-0.5 font-bold ${
                        devBuyMode === 'quote'
                          ? 'bg-[#1f1f1f] text-[#04aef0]'
                          : 'text-[#757575] hover:text-[#bebebe]'
                      }`}
                    >
                      {quoteAsset}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDevBuyMode('percent')}
                      className={`rounded px-2 py-0.5 font-bold ${
                        devBuyMode === 'percent'
                          ? 'bg-[#1f1f1f] text-[#04aef0]'
                          : 'text-[#757575] hover:text-[#bebebe]'
                      }`}
                    >
                      % SUPPLY
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={devBuyMode === 'percent' ? 69 : undefined}
                    step="any"
                    value={devBuyMode === 'quote' ? devBuyQuoteInput : devBuyPctInput}
                    onChange={(e) =>
                      devBuyMode === 'quote'
                        ? setDevBuyQuoteInput(e.target.value)
                        : setDevBuyPctInput(e.target.value)
                    }
                    placeholder={devBuyMode === 'quote' ? `0.00 ${quoteAsset}` : '0.0%'}
                    className="w-full rounded-md border border-[#2b2b2b] bg-[#191919] py-2.5 pl-3 pr-20 font-mono text-sm font-bold text-[#f0f0f0] placeholder:text-[#525252] focus:border-[#04aef0] focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-[#757575]">
                    {devBuyMode === 'quote' ? quoteAsset : '% MAX 69'}
                  </span>
                </div>

                {/* Quick Presets */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  {devBuyMode === 'quote'
                    ? (quoteAsset === 'SOL' ? ['0', '0.1', '0.5', '1', '2'] : ['0', '50', '250', '1000']).map(
                        (amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setDevBuyQuoteInput(amt === '0' ? '' : amt)}
                            className="rounded border border-[#2b2b2b] bg-[#101010] px-2 py-1 text-[#a6a6a6] transition hover:border-[#04aef0] hover:text-[#f0f0f0]"
                          >
                            {amt === '0' ? 'None' : `${amt} ${quoteAsset}`}
                          </button>
                        )
                      )
                    : ['0', '1', '5', '10', '25'].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setDevBuyPctInput(pct === '0' ? '' : pct)}
                          className="rounded border border-[#2b2b2b] bg-[#101010] px-2 py-1 text-[#a6a6a6] transition hover:border-[#04aef0] hover:text-[#f0f0f0]"
                        >
                          {pct === '0' ? 'None' : `${pct}%`}
                        </button>
                      ))}
                </div>

                {/* Live Estimated Tokens Received */}
                <div className="mt-2.5 flex items-center justify-between rounded border border-[#222222] bg-[#101010] px-3 py-2 font-mono text-[11px]">
                  <span className="text-[#757575]">EST. TOKENS RECEIVED</span>
                  <span className="font-bold text-[#bafa77]">
                    {devBuySummary.estTokens > 0
                      ? `${Math.round(devBuySummary.estTokens).toLocaleString()} $${cleanSymbol || 'TOKEN'} (${devBuySummary.supplyPct.toFixed(2)}%)`
                      : `0 $${cleanSymbol || 'TOKEN'}`}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 5: LAUNCH EXECUTION & COST SUMMARY */}
          <section className="rounded-xl border border-[#2b2b2b] bg-[#151515]/90 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between font-mono text-xs uppercase">
              <span className="font-bold text-[#f0f0f0]">ITEMIZED ON-CHAIN DEPLOYMENT QUOTE</span>
              <span className="text-[#00ff94]">
                {network === 'devnet' ? 'SOLANA DEVNET' : 'SOLANA MAINNET-BETA'}
              </span>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-2.5 rounded-lg border border-[#2b2b2b] bg-[#101010] p-3.5 font-mono text-xs sm:grid-cols-4">
              <div>
                <div className="text-[10px] text-[#757575]">CONFIG & POOL RENT</div>
                <div className="mt-0.5 font-bold text-[#f0f0f0]">
                  ~{(costEstimate.configRentSol + costEstimate.poolAndMintRentSol).toFixed(4)} SOL
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#757575]">NETWORK + PRIORITY</div>
                <div className="mt-0.5 font-bold text-[#f0f0f0]">
                  ~{costEstimate.txFeesSol.toFixed(5)} SOL
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#757575]">ATOMIC DEV BUY</div>
                <div className="mt-0.5 font-bold text-[#04aef0]">
                  {devBuySummary.quoteSpend.toFixed(3)} {quoteAsset}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#757575]">TOTAL EST. SOL</div>
                <div className="mt-0.5 font-bold text-[#f8ec1d]">
                  {costEstimate.totalSol.toFixed(4)} SOL
                </div>
              </div>
            </div>

            {/* Live Step-by-Step Transaction Stepper */}
            {(launching || launchStep > 0) && (
              <div className="mb-5 rounded-lg border border-[#04aef0]/40 bg-[#101010] p-4">
                <div className="mb-3 flex items-center justify-between font-mono text-[11px] uppercase">
                  <span className="font-bold text-[#04aef0]">
                    METEORA DBC LAUNCH PIPELINE
                  </span>
                  <span className="text-[#a6a6a6]">STEP {launchStep}/4</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {STEP_LABELS.map((item) => {
                    const done = launchStep > item.step || (!launching && launchStep === 4 && !launchError);
                    const active = launching && launchStep === item.step;
                    return (
                      <div
                        key={item.step}
                        className={`flex items-center gap-2.5 rounded border px-3 py-2 font-mono text-[11px] transition ${
                          done
                            ? 'border-[#bafa77]/40 bg-[#1a3102]/40 text-[#bafa77]'
                            : active
                              ? 'border-[#04aef0] bg-[#04aef0]/10 text-[#f0f0f0]'
                              : 'border-[#222222] bg-[#151515] text-[#757575]'
                        }`}
                      >
                        {done ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#bafa77]" />
                        ) : active ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#04aef0]" />
                        ) : (
                          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#525252] text-[9px]">
                            {item.step}
                          </span>
                        )}
                        <span className="truncate">{item.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Error Alert */}
            {launchError && (
              <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#f83b3b]/60 bg-[#550808]/40 p-3 font-mono text-xs text-[#fa7777]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{launchError}</span>
              </div>
            )}

            {/* Full-Width CMY Conic Shimmer Submit Button */}
            <button
              type="submit"
              disabled={launching || isBlockedByAntiVamp}
              className="shimmer-conic-button w-full disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="shimmer-conic-button-inner px-6 py-4 font-monument text-xs font-extrabold uppercase tracking-wider sm:text-sm">
                {launching ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#04aef0]" />
                    PRINTING ON METEORA SOLANA...
                  </>
                ) : !connected ? (
                  <>
                    <Wallet className="h-4 w-4 text-[#f8ec1d]" />
                    CONNECT SOLANA WALLET TO PRINT
                  </>
                ) : isBlockedByAntiVamp ? (
                  <>
                    <ShieldAlert className="h-4 w-4 text-[#fa7777]" />
                    BLOCKED BY ANTI-VAMP LOCK
                  </>
                ) : (
                  <>
                    <Printer className="h-4 w-4 text-[#04aef0]" />
                    PRINT TOKEN ON METEORA SOLANA
                  </>
                )}
              </span>
            </button>

            <p className="mt-2.5 text-center font-mono text-[10px] text-[#757575]">
              Executes real on-chain{' '}
              <span className="text-[#bebebe]">createConfigAndPoolWithFirstBuy</span> via Meteora
              DBC Program (<code className="text-[#04aef0]">dbcij3L...SMaqN</code>). 2 wallet
              signatures required for custom curves.
            </p>
          </section>
        </div>

        {/* ================================================================
            RIGHT STICKY COLUMN: LIVE TOKEN CARD PREVIEW (lg:col-span-4)
           ================================================================ */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 space-y-4">
            <div className="overflow-hidden rounded-xl border border-[#2b2b2b] bg-[#101010] shadow-2xl">
              {/* Top CMY Accent Line */}
              <div className="h-1 w-full bg-gradient-to-r from-[#04aef0] via-[#d1157a] to-[#f8ec1d]" />

              <div className="flex items-center justify-between border-b border-[#222222] px-4 py-2.5 font-mono text-[10px] uppercase tracking-wider text-[#a6a6a6]">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00ff94]" />
                  LIVE CARD PREVIEW
                </span>
                <span className="rounded border border-[#2b2b2b] bg-[#191919] px-1.5 py-0.5 text-[#04aef0]">
                  {LAUNCH_PROFILES[profileId].name}
                </span>
              </div>

              {/* Coverflow-style Artwork Header */}
              <div className="relative h-52 w-full overflow-hidden bg-[#151515]">
                {imageDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={imageDataUrl}
                    alt="Live preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#04aef0]/15 via-[#101010] to-[#d1157a]/20">
                    <FatChoiIcon className="h-20 w-20 opacity-90" />
                    <span className="mt-2 rounded bg-black/50 px-2 py-0.5 font-mono text-[10px] uppercase text-[#bebebe]">
                      UPLOAD ART OR USE 1-CLICK FAT CHOI
                    </span>
                  </div>
                )}

                {/* Bottom Fade */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#101010] via-[#101010]/70 to-transparent" />

                {/* Chain + Meteora Pill */}
                <div className="absolute left-3 top-3 flex items-center gap-1.5">
                  <span className="rounded-full border border-[#00ff94]/40 bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#00ff94] backdrop-blur">
                    SOL · {network === 'devnet' ? 'DEVNET' : 'MAINNET'}
                  </span>
                  <span className="rounded-full border border-[#04aef0]/40 bg-black/75 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#04aef0] backdrop-blur">
                    METEORA DBC
                  </span>
                </div>

                {/* Ticker & Name Overlay */}
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-monument truncate text-xl font-extrabold uppercase text-[#f0f0f0]">
                      ${cleanSymbol || 'TICKER'}
                    </div>
                    <div className="truncate font-sans text-xs text-[#bebebe]">
                      {name.trim() || 'Your Printr Token'}
                    </div>
                  </div>
                  <FeeModelBadge model={feeSink} />
                </div>
              </div>

              {/* Card Body */}
              <div className="space-y-4 p-4">
                {/* Bonding Curve 0% CMY Progress Bar */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-[#a6a6a6]">BONDING CURVE PROGRESS</span>
                    <span className="font-bold text-[#04aef0]">
                      {devBuySummary.supplyPct > 0
                        ? `${Math.min(100, (devBuySummary.supplyPct / supplyOnCurvePct) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#1f1f1f]">
                    <div
                      className="shimmer-progress-gradient h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(
                          4,
                          Math.min(100, (devBuySummary.supplyPct / supplyOnCurvePct) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-[#757575]">
                    <span>0 {quoteAsset}</span>
                    <span>
                      {curveMath.totalQuoteToGraduate.toFixed(2)} {quoteAsset} → DAMM v2
                    </span>
                  </div>
                </div>

                {/* Core Economics Grid */}
                <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                  <div className="rounded border border-[#222222] bg-[#151515] p-2.5">
                    <div className="text-[10px] text-[#757575]">STARTING MC</div>
                    <div className="mt-0.5 font-bold text-[#f0f0f0]">
                      {formatCompactUsd(effectiveStartUsd)}
                    </div>
                    <div className="text-[10px] text-[#757575]">
                      {effectiveStartQuote.toFixed(1)} {quoteAsset}
                    </div>
                  </div>
                  <div className="rounded border border-[#222222] bg-[#151515] p-2.5">
                    <div className="text-[10px] text-[#757575]">GRADUATION MC</div>
                    <div className="mt-0.5 font-bold text-[#f8ec1d]">
                      {formatCompactUsd(effectiveGradUsd)}
                    </div>
                    <div className="text-[10px] text-[#757575]">
                      {effectiveGradQuote.toFixed(1)} {quoteAsset}
                    </div>
                  </div>
                  <div className="rounded border border-[#222222] bg-[#151515] p-2.5">
                    <div className="text-[10px] text-[#757575]">EST. GRAD LIQUIDITY</div>
                    <div className="mt-0.5 font-bold text-[#04aef0]">
                      {formatCompactUsd(curveMath.estDammV2LpUsd)}
                    </div>
                    <div className="text-[10px] text-[#757575]">
                      {curveMath.reservedLpPct}% Supply Locked
                    </div>
                  </div>
                  <div className="rounded border border-[#222222] bg-[#151515] p-2.5">
                    <div className="text-[10px] text-[#757575]">TOTAL MAX FEE</div>
                    <div className="mt-0.5 font-bold text-[#ec6bff]">
                      {(totalCurveFeeBps / 100).toFixed(2)}%
                    </div>
                    <div className="text-[10px] text-[#757575]">
                      DEX: {(totalPostGradFeeBps / 100).toFixed(2)}% · {formatSupply(totalSupply)}
                    </div>
                  </div>
                </div>

                {/* Meteora DBC -> DAMM v2 On-Chain Verification Checklist */}
                <div className="rounded-lg border border-[#222222] bg-[#151515] p-3">
                  <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#a6a6a6]">
                    METEORA DBC → DAMM v2 VERIFICATION
                  </div>
                  <ul className="space-y-1.5 font-mono text-[11px] text-[#bebebe]">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#00ff94]" />
                      <span>SPL Mint Authority Revoked (Immutable)</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#00ff94]" />
                      <span>100% Permanent DAMM v2 LP Lock</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#00ff94]" />
                      <span>
                        {feeSink === 'liquidity_pool'
                          ? 'Native DAMM v2 Fee Compounding'
                          : `Fee Sink: ${FEE_MODEL_INFO[feeSink].shortName}`}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          antiSniperEnabled ? 'text-[#ec6bff]' : 'text-[#757575]'
                        }`}
                      />
                      <span>
                        {antiSniperEnabled
                          ? 'Anti-Sniper 50%→Base Decay (120s)'
                          : 'Standard Flat Fee Curve'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {isBlockedByAntiVamp ? (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#f83b3b]" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#00ff94]" />
                      )}
                      <span className={isBlockedByAntiVamp ? 'text-[#fa7777]' : ''}>
                        {isBlockedByAntiVamp
                          ? `Anti-Vamp Conflict ($${cleanSymbol})`
                          : 'Anti-Vamp 48h Check Passed'}
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </form>

      {/* Thermal Receipt Confirmation Modal */}
      <PrintReceiptModal
        receipt={receipt}
        onClose={() => setReceipt(null)}
        onPrintAnother={resetFormForAnotherPrint}
      />
    </>
  );
}
