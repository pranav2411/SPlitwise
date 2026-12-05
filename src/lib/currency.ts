export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'] as const;

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export function getCurrencySymbol(currency: string): string {
  return CURRENCY_SYMBOLS[currency] ?? `${currency} `;
}

export function formatCents(cents: number, currency = 'INR'): string {
  const abs = Math.abs(cents) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  const symbol = getCurrencySymbol(currency);
  return cents < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function toCents(amount: number | string): number {
  const n = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}
