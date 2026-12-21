import React from 'react';
import type { Metadata } from 'next';
import { LaunchTokenForm } from '@/components/launch/LaunchTokenForm';

export const metadata: Metadata = {
  title: 'Print Your Token | Printr V2 on Solana',
  description:
    'Configure Launch Profiles, 5 immutable fee routing models, Anti-Sniper decay, and deploy customizable bonding curve tokens on Solana with auto-graduation to locked LP.',
};

export default function PrintTokenPage() {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden pb-20 pt-8 md:pt-12">
      {/* Subtle Ambient Printr Magenta Glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60"
        style={{
          background:
            'radial-gradient(50% 60% at 50% 0%, rgba(209, 21, 121, 0.25) 0%, rgba(4, 174, 240, 0.08) 40%, rgba(10, 10, 10, 0) 75%)',
        }}
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Wayback-faithful /print Hero Header */}
        <header className="mb-8 text-center md:mb-10">
          <div className="mb-2 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.25em] text-[#757575]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#04aef0]" />
            READY TO PRINT?
            <span className="h-1.5 w-1.5 rounded-full bg-[#d1157a]" />
          </div>
          <h1 className="font-monument text-3xl font-extrabold uppercase tracking-tight text-[#f0f0f0] md:text-5xl">
            PRINT YOUR TOKEN
          </h1>
          <p className="mx-auto mt-3 max-w-2xl font-mono text-xs text-[#a6a6a6] sm:text-sm">
            Launch real Solana SPL tokens on{' '}
            <span className="text-[#04aef0]">customizable bonding curves</span> with immutable V2
            fee routing, Anti-Sniper decay, and automatic graduation to{' '}
            <span className="text-[#f8ec1d]">locked DEX LP</span>.
          </p>
        </header>

        {/* Full Printr V2 Token Launch Studio */}
        <LaunchTokenForm />
      </div>
    </div>
  );
}
