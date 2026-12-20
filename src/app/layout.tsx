import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Unbounded } from 'next/font/google';
import './globals.css';
import { SolanaProvider } from '@/components/providers/SolanaProvider';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';

const unbounded = Unbounded({
  subsets: ['latin'],
  weight: ['500', '700', '800'],
  variable: '--font-monument',
  display: 'swap',
});

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
});

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Printr — Launch, Trade & Stake Solana Tokens on Meteora DBC',
  description:
    'Built for holders, powered by believers. Launch customizable Meteora Dynamic Bonding Curve tokens on Solana with Proof of Belief staking, Buyback & Burn, Anti-Vamp protection, and auto-graduation to DAMM v2.',
};

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${unbounded.variable} ${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="min-h-screen bg-[#0a0a0a] text-[#f0f0f0] font-sans antialiased selection:bg-[#d1157a]/40 selection:text-white flex flex-col overflow-x-hidden">
        <SolanaProvider>
          <Navbar />
          <main className="flex-1 flex flex-col">{children}</main>
          <Footer />
        </SolanaProvider>
      </body>
    </html>
  );
}
