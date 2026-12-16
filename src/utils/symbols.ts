export interface RecentSymbol {
  code: string;
  name: string;
  venue: string;
}

const RECENT_KEY = 'wave-lab-recent-ashares';
const BUILTIN_CN = new Set(['000001', '000688', '399006']);

export function isAshareCode(symbol: string): boolean {
  return /^\d{6}$/.test(symbol);
}

export function isUnsupportedAshareTimeframe(timeframe: string): boolean {
  return timeframe === '6h' || timeframe === '12h';
}

export function compactTimeframeLabel(timeframe: string): string {
  switch (timeframe) {
    case '1h':
      return '1H';
    case '2h':
      return '2H';
    case '4h':
      return '4H';
    case '6h':
      return '6H';
    case '12h':
      return '12H';
    case '1d':
      return '1D';
    case '1w':
      return '1W';
    case '1M':
      return '1M';
    default:
      return timeframe;
  }
}

export function loadRecentSymbols(): RecentSymbol[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentSymbol[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && isAshareCode(item.code) && typeof item.name === 'string' && !BUILTIN_CN.has(item.code)
    );
  } catch {
    return [];
  }
}

export function saveRecentSymbols(list: RecentSymbol[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // Ignore quota failures.
  }
}

export function pushRecentSymbol(list: RecentSymbol[], item: RecentSymbol): RecentSymbol[] {
  if (!isAshareCode(item.code) || BUILTIN_CN.has(item.code)) return list;
  return [item, ...list.filter((row) => row.code !== item.code)].slice(0, 8);
}
