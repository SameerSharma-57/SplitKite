export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
}

export const SUPPORTED_CURRENCIES: CurrencyInfo[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2 },
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham', decimals: 2 },
];

const CURRENCY_MAP = new Map(SUPPORTED_CURRENCIES.map((c) => [c.code, c]));

export function getCurrencyInfo(code: string): CurrencyInfo {
  const upper = (code || 'INR').toUpperCase();
  return (
    CURRENCY_MAP.get(upper) ?? {
      code: upper,
      symbol: `${upper} `,
      name: upper,
      decimals: 2,
    }
  );
}

/**
 * Parse a decimal user input string (e.g. "125.50") into integer minor units (12550).
 * Returns null when invalid or negative.
 */
export function parseAmountToMinor(input: string, currency: string): number | null {
  const cleaned = input.replace(/,/g, '').trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;

  const { decimals } = getCurrencyInfo(currency);
  const [wholePart, fracPart = ''] = cleaned.split('.');

  if (decimals === 0) {
    if (fracPart.length > 0 && Number(fracPart) !== 0) return null;
    const val = Number(wholePart);
    return Number.isSafeInteger(val) ? val : null;
  }

  if (fracPart.length > decimals) return null;
  const paddedFrac = fracPart.padEnd(decimals, '0');
  const minor = Number(wholePart) * Math.pow(10, decimals) + Number(paddedFrac);
  return Number.isSafeInteger(minor) ? minor : null;
}

/**
 * Format integer minor units into a readable currency string (e.g. "₹1,250.50").
 */
export function formatMinor(amountMinor: number, currency: string, showSign = false): string {
  const info = getCurrencyInfo(currency);
  const factor = Math.pow(10, info.decimals);
  const absMajor = Math.abs(amountMinor) / factor;

  let formattedNumber: string;
  try {
    formattedNumber = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: info.decimals,
      maximumFractionDigits: info.decimals,
    }).format(absMajor);
  } catch {
    formattedNumber = absMajor.toFixed(info.decimals);
  }

  const sign = amountMinor < 0 ? '-' : showSign && amountMinor > 0 ? '+' : '';
  return `${sign}${info.symbol}${formattedNumber}`;
}

export function minorToInputString(amountMinor: number, currency: string): string {
  const info = getCurrencyInfo(currency);
  if (info.decimals === 0) return String(Math.round(amountMinor));
  return (amountMinor / Math.pow(10, info.decimals)).toFixed(info.decimals);
}
