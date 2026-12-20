const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

function toSubscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUBSCRIPT_DIGITS[Number(ch)] ?? ch)
    .join('');
}

/**
 * Formats USD token prices cleanly in standard Solana DEX notation:
 * - >= $1,000 -> $1,234.56
 * - >= $1     -> $1.234
 * - >= $0.01  -> $0.0452
 * - >= $0.0001 -> $0.000418
 * - < $0.0001 -> $0.0₄9420 (subscript zero count, never ugly e-5 scientific notation)
 */
export function formatTokenPriceUsd(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1_000) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (price >= 1) return `$${price.toFixed(3)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;

  // Format small sub-cent meme prices cleanly with subscript zero count (e.g. $0.0₄9420)
  const expStr = price.toExponential(3); // e.g. "9.420e-5"
  const [mantissa, expPart] = expStr.split('e-');
  const exp = Number(expPart);
  if (!Number.isFinite(exp) || exp < 4) {
    return `$${price.toFixed(6)}`;
  }
  const leadingZeros = exp - 1;
  const sigDigits = mantissa.replace('.', '').slice(0, 4);
  return `$0.0${toSubscript(leadingZeros)}${sigDigits}`;
}

export function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  return formatTokenPriceUsd(value);
}
