'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import {
  Search,
  Menu,
  X,
  Wallet,
  Copy,
  Check,
  LogOut,
  User,
  Droplets,
  BookOpen,
  ExternalLink,
  Rocket,
  Activity,
  ChevronDown,
} from 'lucide-react';
import { PrintrLogo, FatChoiIcon } from '@/components/brand/PrintrLogo';
import { usePrintrNetwork } from '@/components/providers/SolanaProvider';

const NAV_LINKS = [
  { href: '/', label: 'Explore' },
  { href: '/print', label: 'Launch Token' },
  { href: '/pulse', label: 'Pulse' },
  { href: '/rankings', label: 'Rankings' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/landing', label: 'About' },
] as const;

const DBC_PROGRAM_ID = 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN';
const SOLANA_BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function shortenAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { network, setNetwork, solPriceUsd } = usePrintrNetwork();
  const { connection } = useConnection();
  const { publicKey, connected, disconnect, connecting } = useWallet();
  const { setVisible } = useWalletModal();

  const [searchValue, setSearchValue] = useState('');
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const walletRef = useRef<HTMLDivElement>(null);

  // Fetch connected wallet SOL balance
  useEffect(() => {
    let cancelled = false;
    if (!publicKey || !connected) {
      setSolBalance(null);
      return;
    }

    async function loadBalance() {
      if (!publicKey) return;
      try {
        const lamports = await connection.getBalance(publicKey, 'confirmed');
        if (!cancelled) {
          setSolBalance(lamports / LAMPORTS_PER_SOL);
        }
      } catch {
        if (!cancelled) {
          setSolBalance(null);
        }
      }
    }

    loadBalance();
    const interval = window.setInterval(loadBalance, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [connection, publicKey, connected, network]);

  // Close dropdowns on outside click or route change
  useEffect(() => {
    setProfileOpen(false);
    setWalletMenuOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
      if (walletRef.current && !walletRef.current.contains(e.target as Node)) {
        setWalletMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchValue.trim();
    if (!trimmed) {
      router.push('/');
    } else if (SOLANA_BASE58_RE.test(trimmed)) {
      router.push(`/trade/${trimmed}`);
      setSearchValue('');
    } else {
      router.push(`/?q=${encodeURIComponent(trimmed)}`);
    }
    setMobileOpen(false);
  }

  function handleCopyAddress() {
    if (!publicKey) return;
    navigator.clipboard.writeText(publicKey.toBase58()).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  function toggleNetwork() {
    setNetwork(network === 'devnet' ? 'mainnet-beta' : 'devnet');
  }

  const solscanCluster = network === 'devnet' ? '?cluster=devnet' : '';

  return (
    <header className="sticky top-0 z-50 h-20 w-full border-b border-[#2b2b2b] bg-[#0a0a0a]/92 backdrop-blur-md">
      <nav className="mx-auto flex h-full w-full max-w-[1920px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 font-mono">
        {/* Left: Brand Logo + Expanding Bracket Nav Links */}
        <div className="flex items-center gap-4 xl:gap-7 min-w-0">
          <Link
            href="/"
            className="shrink-0 flex items-center transition-transform hover:scale-[1.02] active:scale-[0.99]"
            aria-label="Printr Home"
          >
            <PrintrLogo variant="color" className="h-9 w-auto sm:h-10" />
          </Link>

          <div className="hidden lg:flex items-center gap-2.5 xl:gap-5">
            {NAV_LINKS.map((item) => {
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group relative flex items-center py-1 text-xs xl:text-[13px] tracking-tight transition-colors ${
                    isActive
                      ? 'text-[#f0f0f0]'
                      : 'text-[#757575] hover:text-[#bebebe]'
                  }`}
                >
                  <span
                    className={`ml-1 transition-all duration-150 group-hover:mr-1 group-hover:ml-0 ${
                      isActive ? 'text-[#04aef0]' : 'text-[#525252] group-hover:text-[#a6a6a6]'
                    }`}
                  >
                    [
                  </span>
                  <span className="whitespace-nowrap uppercase px-1">
                    {item.label}
                  </span>
                  <span
                    className={`mr-1 transition-all duration-150 group-hover:mr-0 group-hover:ml-1 ${
                      isActive ? 'text-[#f8ec1d]' : 'text-[#525252] group-hover:text-[#a6a6a6]'
                    }`}
                  >
                    ]
                  </span>
                  {isActive && (
                    <span className="absolute -bottom-1 left-2 right-2 h-[2px] rounded-full bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Right: Search, Network Toggle, Fat Choi Profile Dropdown, Wallet Connect */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Global Token Search */}
          <form onSubmit={handleSearchSubmit} className="relative hidden md:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#757575]" />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search tokens or paste mint..."
              aria-label="Search tokens or paste Solana mint address"
              className="h-10 w-48 xl:w-64 rounded-md border border-[#2b2b2b] bg-[#151515]/80 pl-9 pr-3 text-xs font-mono text-[#f0f0f0] placeholder:text-[#757575] transition-colors focus:border-[#04aef0]/70 focus:bg-[#191919] focus:outline-none"
            />
          </form>

          {/* Solana Network Toggle */}
          <button
            type="button"
            onClick={toggleNetwork}
            title={`Switch Solana network (currently ${network}) — SOL ~$${solPriceUsd.toFixed(0)}`}
            className="hidden sm:inline-flex h-10 items-center gap-2 rounded-md border border-[#2b2b2b] bg-[#151515] px-3 text-[11px] font-mono uppercase tracking-wider text-[#dddddd] transition-colors hover:border-[#3f3f3f] hover:bg-[#1f1f1f] cursor-pointer"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                network === 'devnet'
                  ? 'bg-[#00ff94] shadow-[0_0_8px_#00ff94]'
                  : 'bg-[#04aef0] shadow-[0_0_8px_#04aef0]'
              }`}
            />
            <span>{network === 'devnet' ? 'DEVNET' : 'MAINNET'}</span>
          </button>

          {/* Fat Choi CMY-Bordered Profile Dropdown */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((o) => !o);
                setWalletMenuOpen(false);
              }}
              aria-label="Printr Profile & Menu"
              className="shimmer-border block h-10 w-10 cursor-pointer"
            >
              <span className="flex h-full w-full items-center justify-center rounded-[6px] bg-[#0a0a0a] transition-colors hover:bg-[#151515]">
                <FatChoiIcon className="h-7 w-7" />
              </span>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2.5 w-64 overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010] shadow-2xl">
                {/* Repeating BRRRRRR Mascot Banner */}
                <div className="relative overflow-hidden border-b border-[#2b2b2b] bg-[#151515] px-3.5 py-3">
                  <div className="pointer-events-none select-none font-monument text-[9px] tracking-[0.28em] text-[#2b2b2b] uppercase">
                    BRRRRRR · BRRRRRR · BRRRRRR
                  </div>
                  <div className="mt-1 flex items-center gap-2.5">
                    <FatChoiIcon className="h-8 w-8 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-monument text-xs font-bold uppercase text-[#f0f0f0]">
                        PRINTR V2 · SOL
                      </div>
                      <div className="text-[10px] text-[#a6a6a6]">
                        SOL ${solPriceUsd.toFixed(2)} · Meteora DBC
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-1.5 text-xs">
                  <Link
                    href="/profile"
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[#dddddd] transition-colors hover:bg-[#1f1f1f] hover:text-white"
                  >
                    <User className="h-3.5 w-3.5 text-[#04aef0]" />
                    <span>Creator Dashboard</span>
                  </Link>
                  <Link
                    href="/print"
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[#dddddd] transition-colors hover:bg-[#1f1f1f] hover:text-white"
                  >
                    <Rocket className="h-3.5 w-3.5 text-[#d1157a]" />
                    <span>Launch Studio (/print)</span>
                  </Link>
                  <Link
                    href="/pulse"
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[#dddddd] transition-colors hover:bg-[#1f1f1f] hover:text-white"
                  >
                    <Activity className="h-3.5 w-3.5 text-[#00ff94]" />
                    <span>Live Pulse Feed</span>
                  </Link>
                  <Link
                    href="/profile#airdrop"
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[#dddddd] transition-colors hover:bg-[#1f1f1f] hover:text-white"
                  >
                    <Droplets className="h-3.5 w-3.5 text-[#f8ec1d]" />
                    <span>Devnet SOL Airdrop</span>
                  </Link>

                  <div className="my-1.5 h-px bg-[#2b2b2b]" />

                  <a
                    href={`https://solscan.io/account/${DBC_PROGRAM_ID}${solscanCluster}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-md px-3 py-2 text-[#a6a6a6] transition-colors hover:bg-[#1f1f1f] hover:text-[#f0f0f0]"
                  >
                    <span className="flex items-center gap-2.5">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Meteora DBC Program</span>
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://docs.meteora.ag/"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-md px-3 py-2 text-[#a6a6a6] transition-colors hover:bg-[#1f1f1f] hover:text-[#f0f0f0]"
                  >
                    <span className="flex items-center gap-2.5">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Meteora &amp; Printr Docs</span>
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* CMY-Bordered Solana Wallet Connect Button */}
          <div ref={walletRef} className="relative">
            {!connected || !publicKey ? (
              <button
                type="button"
                onClick={() => setVisible(true)}
                disabled={connecting}
                className="shimmer-border h-10 cursor-pointer"
              >
                <span className="flex h-full items-center gap-2 rounded-[6px] bg-[#0a0a0a] px-3.5 text-xs font-mono font-semibold uppercase tracking-wider text-[#f0f0f0] transition-colors hover:bg-[#0a0a0a]/75">
                  <Wallet className="h-3.5 w-3.5 text-[#04aef0]" />
                  <span>{connecting ? 'CONNECTING...' : 'CONNECT'}</span>
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setWalletMenuOpen((o) => !o);
                    setProfileOpen(false);
                  }}
                  className="shimmer-border h-10 cursor-pointer"
                >
                  <span className="flex h-full items-center gap-2 rounded-[6px] bg-[#0a0a0a] px-3 text-xs font-mono text-[#f0f0f0] transition-colors hover:bg-[#151515]">
                    <span className="h-2 w-2 rounded-full bg-[#00ff94]" />
                    <span className="font-semibold">
                      {shortenAddress(publicKey.toBase58())}
                    </span>
                    {solBalance !== null && (
                      <span className="hidden sm:inline rounded bg-[#191919] px-1.5 py-0.5 text-[11px] text-[#bafa77]">
                        {solBalance.toFixed(2)} SOL
                      </span>
                    )}
                    <ChevronDown className="h-3.5 w-3.5 text-[#757575]" />
                  </span>
                </button>

                {walletMenuOpen && (
                  <div className="absolute right-0 mt-2.5 w-56 overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010] p-1.5 text-xs shadow-2xl">
                    <div className="border-b border-[#2b2b2b] px-3 py-2">
                      <div className="text-[10px] uppercase text-[#757575]">
                        Connected ({network})
                      </div>
                      <div className="mt-0.5 font-semibold text-[#f0f0f0]">
                        {shortenAddress(publicKey.toBase58())}
                      </div>
                      {solBalance !== null && (
                        <div className="mt-0.5 text-[11px] text-[#bafa77]">
                          {solBalance.toFixed(4)} SOL (~$
                          {(solBalance * solPriceUsd).toFixed(2)})
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="mt-1 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[#dddddd] transition-colors hover:bg-[#1f1f1f] cursor-pointer"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#bafa77]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#a6a6a6]" />
                      )}
                      <span>{copied ? 'Copied Address' : 'Copy Address'}</span>
                    </button>

                    <Link
                      href="/profile"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[#dddddd] transition-colors hover:bg-[#1f1f1f]"
                    >
                      <User className="h-3.5 w-3.5 text-[#04aef0]" />
                      <span>Creator Dashboard</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        setWalletMenuOpen(false);
                        setVisible(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[#dddddd] transition-colors hover:bg-[#1f1f1f] cursor-pointer"
                    >
                      <Wallet className="h-3.5 w-3.5 text-[#f8ec1d]" />
                      <span>Change Wallet</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setWalletMenuOpen(false);
                        disconnect().catch(() => {});
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[#fa7777] transition-colors hover:bg-[#550808]/40 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Disconnect</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Mobile Drawer Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#2b2b2b] bg-[#151515] text-[#f0f0f0] transition-colors hover:bg-[#1f1f1f] lg:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Out Drawer */}
      {mobileOpen && (
        <div className="fixed inset-x-0 top-20 bottom-0 z-50 border-t border-[#2b2b2b] bg-[#0a0a0a]/98 backdrop-blur-xl lg:hidden overflow-y-auto">
          <div className="flex flex-col gap-5 p-5 font-mono">
            {/* Mobile Search */}
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#757575]" />
              <input
                type="text"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Search tokens or paste mint..."
                className="h-11 w-full rounded-md border border-[#2b2b2b] bg-[#151515] pl-10 pr-4 text-sm text-[#f0f0f0] placeholder:text-[#757575] focus:border-[#04aef0] focus:outline-none"
              />
            </form>

            {/* Mobile Network Switcher */}
            <div className="flex items-center justify-between rounded-md border border-[#2b2b2b] bg-[#151515] px-4 py-3">
              <span className="text-xs uppercase text-[#a6a6a6]">
                Solana Network
              </span>
              <button
                type="button"
                onClick={toggleNetwork}
                className="inline-flex items-center gap-2 rounded border border-[#333333] bg-[#191919] px-3 py-1.5 text-xs uppercase text-[#f0f0f0]"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    network === 'devnet' ? 'bg-[#00ff94]' : 'bg-[#04aef0]'
                  }`}
                />
                <span>{network === 'devnet' ? 'DEVNET' : 'MAINNET'}</span>
              </button>
            </div>

            {/* Mobile Nav Links */}
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => {
                const isActive =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center justify-between rounded-md border px-4 py-3 text-sm uppercase transition-colors ${
                      isActive
                        ? 'border-[#04aef0]/50 bg-[#151515] text-[#f0f0f0]'
                        : 'border-transparent text-[#a6a6a6] hover:bg-[#151515] hover:text-[#f0f0f0]'
                    }`}
                  >
                    <span>[ {item.label} ]</span>
                    {isActive && (
                      <span className="h-1.5 w-6 rounded-full bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />
                    )}
                  </Link>
                );
              })}
              <Link
                href="/profile"
                className="flex items-center justify-between rounded-md border border-transparent px-4 py-3 text-sm uppercase text-[#a6a6a6] hover:bg-[#151515] hover:text-[#f0f0f0]"
              >
                <span>[ Creator Profile ]</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
