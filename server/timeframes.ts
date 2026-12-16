export const SUPPORTED_INTERVALS = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
  '1d',
  '1w',
  '1M',
] as const;

export type SupportedInterval = (typeof SUPPORTED_INTERVALS)[number];

const INTERVAL_SET = new Set<string>(SUPPORTED_INTERVALS);

/** Keep month as 1M. Lowercasing would turn it into the 1-minute key. */
export function canonicalTimeframe(raw: string | undefined | null, fallback: SupportedInterval = '4h'): SupportedInterval {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  if (trimmed === '1M' || trimmed.toLowerCase() === '1mo' || trimmed.toLowerCase() === '1month') {
    return '1M';
  }
  const lower = trimmed.toLowerCase();
  if (lower === '1wk' || lower === '1w') return '1w';
  if (INTERVAL_SET.has(lower)) return lower as SupportedInterval;
  return fallback;
}
