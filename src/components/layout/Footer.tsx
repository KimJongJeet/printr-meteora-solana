'use client';

import React from 'react';
import Link from 'next/link';
import { PrintrLogo } from '@/components/brand/PrintrLogo';

function BracketLink({
  href,
  label,
  external = false,
}: {
  href: string;
  label: string;
  external?: boolean;
}) {
  const classes =
    'group inline-flex items-center text-xs text-[#757575] transition-colors hover:text-[#bebebe] cursor-pointer';

  const content = (
    <>
      <span className="ml-1 transition-all duration-150 group-hover:mr-1 group-hover:ml-0">
        [
      </span>
      <span className="whitespace-nowrap px-1 uppercase">{label}</span>
      <span className="mr-1 transition-all duration-150 group-hover:mr-0 group-hover:ml-1">
        ]
      </span>
    </>
  );

  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={classes}>
        {content}
      </a>
    );
  }

  return (
    <Link href={href} className={classes}>
      {content}
    </Link>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 border-t border-[#2b2b2b] bg-[#0a0a0a] font-mono">
      <div className="mx-auto flex w-full max-w-[1920px] flex-col gap-8 px-6 py-14 sm:px-8">
        {/* Row 1: Monochrome Logo + Bracketed Legal & Social Links */}
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/" aria-label="Printr" className="opacity-85 hover:opacity-100 transition-opacity">
              <PrintrLogo variant="mono" className="h-8 w-auto" />
            </Link>

            <div className="flex flex-wrap items-center gap-4">
              <BracketLink href="/landing" label="About" />
              <BracketLink href="/#terms" label="Terms" />
              <BracketLink href="/#privacy" label="Privacy" />
              <BracketLink href="https://printr.gitbook.io/printr-docs" label="Docs" external />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <BracketLink href="https://x.com/printr_money" label="X" external />
            <BracketLink href="https://discord.com" label="Discord" external />
            <BracketLink href="https://t.me" label="TG" external />
          </div>
        </div>

        {/* Row 2: Protocol Architecture Telemetry */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[#1f1f1f] py-3 text-[11px] text-[#757575]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              ENGINE:{' '}
              <span className="text-[#a6a6a6]">
                PRINTR V2 · CUSTOM BONDING CURVES · LOCKED LP
              </span>
            </span>
          </div>
          <div className="text-[#525252] uppercase tracking-wider">
            BUILT FOR HOLDERS · POWERED BY BELIEVERS
          </div>
        </div>

        {/* Row 3: Disclosure Copy */}
        <p className="max-w-5xl text-[11px] leading-relaxed text-[#757575]">
          Printr on Solana is a non-custodial token creation and trading interface
          featuring customizable bonding curves and permanently locked
          post-graduation liquidity. Tokens created on Printr are permissionless SPL
          assets with transparent on-chain curves and immutable fee routing (Proof
          of Belief Staking, Creator Wallet, Buyback &amp; Burn, Liquidity
          Compounding, or 0% Custom Fee). Digital assets are experimental and highly
          volatile; nothing on this interface constitutes investment, legal, or
          financial advice. Always verify mint addresses and transaction simulations
          in your Solana wallet before signing.
        </p>
      </div>
    </footer>
  );
}
