import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { ProxyAgent, fetch as undiciFetch, type Dispatcher } from 'undici';

const execFileAsync = promisify(execFile);
import { canonicalTimeframe, type SupportedInterval } from '../timeframes.ts';

export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type { SupportedInterval };

export interface KlinesResult {
  symbol: string;
  interval: SupportedInterval;
  source: string;
  proxyUsed: string | null;
  candles: Candle[];
  name?: string;
  venue?: string;
}

const DEFAULT_PROXY = 'http://127.0.0.1:7900';
const CACHE_TTL_MS = 4_000;
const PAGE_LIMIT = 1000;

interface CacheEntry {
  expiresAt: number;
  data: KlinesResult;
}

const cache = new Map<string, CacheEntry>();

function getProxyUrl(): string | null {
  const raw =
    process.env.HTTPS_PROXY ??
    process.env.https_proxy ??
    process.env.HTTP_PROXY ??
    process.env.http_proxy ??
    DEFAULT_PROXY;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'direct') {
    return null;
  }
  return trimmed;
}

let cachedProxyUrl: string | null = null;
let cachedProxyAgent: ProxyAgent | null = null;

function getProxyAgent(): { agent: ProxyAgent | null; url: string | null } {
  const url = getProxyUrl();
  if (!url) return { agent: null, url: null };
  if (cachedProxyUrl !== url || !cachedProxyAgent) {
    cachedProxyUrl = url;
    cachedProxyAgent = new ProxyAgent(url);
  }
  return { agent: cachedProxyAgent, url };
}

async function fetchJsonWithProxy(
  url: string,
  headers: Record<string, string> = {}
): Promise<{ json: unknown; proxyUsed: string | null }> {
  const { agent, url: proxyUrl } = getProxyAgent();
  const baseHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'application/json',
    ...headers,
  };

  const doFetch = async (dispatcher?: Dispatcher) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await undiciFetch(url, {
        headers: baseHeaders,
        dispatcher,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  if (agent && proxyUrl) {
    try {
      const json = await doFetch(agent);
      return { json, proxyUsed: proxyUrl };
    } catch (proxyErr) {
      // Fallback to direct connection if local proxy isn't running
      try {
        const json = await doFetch(undefined);
        return { json, proxyUsed: null };
      } catch {
        throw proxyErr;
      }
    }
  }

  const json = await doFetch(undefined);
  return { json, proxyUsed: null };
}

export function normalizeInterval(raw: string): SupportedInterval {
  return canonicalTimeframe(raw, '4h');
}

export function normalizeSymbol(raw: string): string {
  const upper = (raw || 'BTCUSDT').trim().toUpperCase();
  if (upper === 'GOLD' || upper === 'GC=F' || upper === 'XAUUSD' || upper === 'XAU') {
    return 'GOLD';
  }
  if (upper === 'BTC' || upper === 'BTCUSDT') return 'BTCUSDT';
  if (/^\d{6}$/.test(upper)) return upper;
  throw new Error(`无法识别品种 ${raw}`);
}

/** Shanghai indices that share the 000 prefix with Shenzhen stocks. */
const SH_INDEX_CODES = new Set(['000001', '000016', '000300', '000688', '000905', '000852']);

export function resolveAshareSecId(code: string): { secid: string; venue: 'SSE' | 'SZSE' } {
  if (!/^\d{6}$/.test(code)) throw new Error('请输入 6 位 A 股或 ETF 代码');
  if (SH_INDEX_CODES.has(code) || /^(5|6|9)/.test(code)) {
    return { secid: `1.${code}`, venue: 'SSE' };
  }
  if (
    code.startsWith('399') ||
    code.startsWith('000') ||
    code.startsWith('001') ||
    code.startsWith('002') ||
    code.startsWith('003') ||
    code.startsWith('300') ||
    code.startsWith('301') ||
    code.startsWith('159') ||
    code.startsWith('15') ||
    code.startsWith('16')
  ) {
    return { secid: `0.${code}`, venue: 'SZSE' };
  }
  throw new Error(`暂不支持代码 ${code}`);
}

const EASTMONEY_KLT: Partial<Record<SupportedInterval, number>> = {
  '1m': 1,
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '1d': 101,
  '1w': 102,
  '1M': 103,
};

/** Node's TLS handshake is reset by several CN quote hosts. curl bypasses that and the local 7900 proxy. */
async function curlText(url: string, extraHeaders: string[] = []): Promise<string> {
  const args = [
    '-sS',
    '--noproxy',
    '*',
    '-m',
    '12',
    '-H',
    'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    '-H',
    'Accept: application/json,text/plain,*/*',
  ];
  for (const header of extraHeaders) {
    args.push('-H', header);
  }
  args.push(url);
  try {
    const { stdout } = await execFileAsync('curl', args, {
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        http_proxy: '',
        https_proxy: '',
        HTTP_PROXY: '',
        HTTPS_PROXY: '',
        ALL_PROXY: '',
        all_proxy: '',
      },
    });
    if (!stdout.trim()) throw new Error('空响应');
    return stdout;
  } catch (err) {
    const message = err instanceof Error ? err.message.split('\n')[0] : '行情请求失败';
    throw new Error(message.replace(/^Command failed:.*$/i, '行情请求失败').slice(0, 180));
  }
}

/** Beijing wall time, stored as a UTC timestamp so the chart axis reads 10:30 / 15:00. */
function beijingWallToUnix(text: string): number {
  const compact = text.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (compact) {
    return Math.floor(
      Date.UTC(Number(compact[1]), Number(compact[2]) - 1, Number(compact[3]), Number(compact[4]), Number(compact[5])) / 1000
    );
  }
  const matched = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2})?)?$/);
  if (!matched) return Number.NaN;
  return Math.floor(
    Date.UTC(Number(matched[1]), Number(matched[2]) - 1, Number(matched[3]), Number(matched[4] ?? 0), Number(matched[5] ?? 0)) /
      1000
  );
}

function formatEastmoneyEnd(endTimeSec: number): string {
  const date = new Date(endTimeSec * 1000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function aggregateTradingDay(candles: Candle[], groupSize: number): Candle[] {
  const days = new Map<string, Candle[]>();
  for (const candle of candles) {
    const date = new Date(candle.time * 1000);
    const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
    const bucket = days.get(key);
    if (bucket) bucket.push(candle);
    else days.set(key, [candle]);
  }
  const out: Candle[] = [];
  for (const bucket of days.values()) {
    bucket.sort((a, b) => a.time - b.time);
    for (let i = 0; i < bucket.length; i += groupSize) {
      const slice = bucket.slice(i, i + groupSize);
      const last = slice[slice.length - 1];
      out.push({
        time: last.time,
        open: slice[0].open,
        high: Math.max(...slice.map((bar) => bar.high)),
        low: Math.min(...slice.map((bar) => bar.low)),
        close: last.close,
        volume: slice.reduce((sum, bar) => sum + (bar.volume ?? 0), 0),
      });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

interface EastmoneyKlinePayload {
  data?: {
    code?: string;
    name?: string;
    klines?: string[];
  } | null;
}

const INTRADAY_INTERVALS = new Set<SupportedInterval>(['1m', '5m', '15m', '30m', '1h', '2h', '4h']);
const INTRADAY_TARGET = 1500;
const INTRADAY_MAX_PAGES = 15;

function parseEastmoneyRows(rows: string[]): Candle[] {
  const raw: Candle[] = [];
  for (const row of rows) {
    const parts = row.split(',');
    if (parts.length < 6) continue;
    raw.push({
      time: beijingWallToUnix(parts[0]),
      open: Number(parts[1]),
      close: Number(parts[2]),
      high: Number(parts[3]),
      low: Number(parts[4]),
      volume: Number(parts[5]),
    });
  }
  return raw;
}

async function fetchEastmoneyPage(secid: string, klt: number, end: string): Promise<EastmoneyKlinePayload> {
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}` +
    `&ut=fa5fd1943c7b386f172d6893dbfba10b&fields1=f1,f2,f3,f4,f5,f6` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=${klt}&fqt=1&end=${end}&lmt=${INTRADAY_TARGET}`;
  return JSON.parse(await curlText(url, ['Referer: https://quote.eastmoney.com/'])) as EastmoneyKlinePayload;
}

async function fetchEastmoneyKlines(
  code: string,
  interval: SupportedInterval,
  endTimeSec?: number
): Promise<{ candles: Candle[]; source: string; proxyUsed: null; name: string; venue: 'SSE' | 'SZSE' }> {
  if (interval === '6h' || interval === '12h') {
    throw new Error('A 股没有 6h / 12h 周期');
  }
  const { secid, venue } = resolveAshareSecId(code);
  const groupSize = interval === '2h' ? 2 : interval === '4h' ? 4 : 0;
  const klt = groupSize > 0 ? 60 : EASTMONEY_KLT[interval];
  if (!klt) throw new Error(`A 股不支持周期 ${interval}`);
  const historical = endTimeSec !== undefined && Number.isFinite(endTimeSec);
  const pageIntraday = INTRADAY_INTERVALS.has(interval);
  let end = historical ? formatEastmoneyEnd(endTimeSec) : '20500101';
  let name = '';
  let earliest = Number.POSITIVE_INFINITY;
  const merged: Candle[] = [];
  const maxPages = pageIntraday ? INTRADAY_MAX_PAGES : 1;

  for (let page = 0; page < maxPages; page += 1) {
    let rows: string[] = [];
    try {
      const json = await fetchEastmoneyPage(secid, klt, end);
      if (!name) name = json.data?.name?.trim() || '';
      rows = Array.isArray(json.data?.klines) ? json.data.klines : [];
    } catch (err) {
      if (merged.length === 0) throw err;
      break;
    }
    if (rows.length === 0) break;
    const pageBars = parseEastmoneyRows(rows).filter((bar) => Number.isFinite(bar.time));
    if (pageBars.length === 0) break;
    const pageEarliest = pageBars.reduce((min, bar) => Math.min(min, bar.time), Number.POSITIVE_INFINITY);
    if (pageEarliest >= earliest) break;
    earliest = pageEarliest;
    merged.push(...pageBars);
    const uniqueCount = new Set(merged.map((bar) => bar.time)).size;
    if (!pageIntraday || uniqueCount >= INTRADAY_TARGET) break;
    end = formatEastmoneyEnd(pageEarliest - 86_400);
  }

  let candles = sanitizeCandles(merged);
  let source = 'eastmoney';
  if (pageIntraday && candles.length < INTRADAY_TARGET) {
    try {
      const sinaBars = await fetchSinaBars(quotePrefix(code, venue), groupSize > 0 ? 60 : klt, INTRADAY_TARGET);
      if (sinaBars.length > candles.length) {
        candles = sinaBars;
        source = 'sina';
      }
    } catch {
      // Keep the shorter Eastmoney series when the longer history feed is down.
    }
  }
  if (groupSize > 0) candles = aggregateTradingDay(candles, groupSize);
  if (historical) candles = candles.filter((candle) => candle.time < endTimeSec);
  if (candles.length === 0 && !historical) {
    throw new Error(`代码 ${code} 无效或暂无行情`);
  }
  return {
    candles,
    source,
    proxyUsed: null,
    name: name || code,
    venue,
  };
}

async function fetchSinaBars(prefixed: string, scale: number, datalen: number): Promise<Candle[]> {
  const text = await curlText(
    `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${prefixed}&scale=${scale}&ma=no&datalen=${datalen}`,
    ['Referer: https://finance.sina.com.cn/']
  );
  const parsed = JSON.parse(text) as Array<{
    day?: string;
    open?: string;
    high?: string;
    low?: string;
    close?: string;
    volume?: string;
  }>;
  if (!Array.isArray(parsed)) return [];
  return sanitizeCandles(
    parsed.map((row) => ({
      time: beijingWallToUnix(String(row.day ?? '')),
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: Number(row.volume),
    }))
  );
}

function quotePrefix(code: string, venue: 'SSE' | 'SZSE'): string {
  return `${venue === 'SSE' ? 'sh' : 'sz'}${code}`;
}

function formatWallDate(endTimeSec: number): string {
  const date = new Date(endTimeSec * 1000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function rowsToCandles(rows: unknown[], order: 'oc' | 'ohlc'): Candle[] {
  const raw: Candle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const open = Number(row[1]);
    const close = Number(order === 'oc' ? row[2] : row[4]);
    const high = Number(order === 'oc' ? row[3] : row[2]);
    const low = Number(order === 'oc' ? row[4] : row[3]);
    raw.push({
      time: beijingWallToUnix(String(row[0])),
      open,
      high,
      low,
      close,
      volume: Number(row[5]),
    });
  }
  return raw;
}

function decodeGb18030(buffer: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('iconv', ['-f', 'GB18030', '-t', 'UTF-8']);
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(chunks).toString('utf8'));
      else reject(new Error('名称解码失败'));
    });
    child.stdin.end(buffer);
  });
}

async function fetchTencentName(prefixed: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync('curl', ['-sS', '--noproxy', '*', '-m', '8', `https://qt.gtimg.cn/q=${prefixed}`], {
      encoding: 'buffer',
      maxBuffer: 256 * 1024,
      env: {
        ...process.env,
        http_proxy: '',
        https_proxy: '',
        HTTP_PROXY: '',
        HTTPS_PROXY: '',
        ALL_PROXY: '',
        all_proxy: '',
      },
    });
    const text = await decodeGb18030(stdout as Buffer);
    const matched = text.match(/"\d+~([^~]+)~/);
    const name = matched?.[1]?.replace(/\s+/g, '').trim();
    return name || undefined;
  } catch {
    return undefined;
  }
}

/** Sina minutes and Tencent qfq day/week/month. Used when Eastmoney closes the connection. */
async function fetchBackupAshareKlines(
  code: string,
  interval: SupportedInterval,
  venue: 'SSE' | 'SZSE',
  endTimeSec?: number
): Promise<{ candles: Candle[]; source: string; proxyUsed: null; name: string; venue: 'SSE' | 'SZSE' }> {
  const prefixed = quotePrefix(code, venue);
  const groupSize = interval === '2h' ? 2 : interval === '4h' ? 4 : 0;
  const historical = endTimeSec !== undefined && Number.isFinite(endTimeSec);
  let source = 'sina';
  let raw: Candle[] = [];

  if (groupSize > 0 || interval === '1m' || interval === '5m' || interval === '15m' || interval === '30m' || interval === '1h') {
    const scale = groupSize > 0 ? 60 : interval === '1m' ? 1 : interval === '5m' ? 5 : interval === '15m' ? 15 : interval === '30m' ? 30 : 60;
    raw = await fetchSinaBars(prefixed, scale, INTRADAY_TARGET);
    if (raw.length === 0) throw new Error(`代码 ${code} 无效或暂无行情`);
    source = 'sina';
  } else if (interval === '1d' || interval === '1w' || interval === '1M') {
    const cycle = interval === '1d' ? 'day' : interval === '1w' ? 'week' : 'month';
    const end = historical ? formatWallDate(endTimeSec) : '';
    const text = await curlText(
      `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${prefixed},${cycle},,${end},${PAGE_LIMIT},qfq`,
      ['Referer: https://gu.qq.com/']
    );
    const parsed = JSON.parse(text) as { data?: Record<string, Record<string, unknown>> };
    const node = parsed.data?.[prefixed];
    const key = [`qfq${cycle}`, cycle].find((item) => Array.isArray(node?.[item]));
    const rows = key ? (node?.[key] as unknown[]) : [];
    if (!node || rows.length === 0) throw new Error(`代码 ${code} 无效或暂无行情`);
    raw = rowsToCandles(rows, 'oc');
    source = 'tencent';
  } else {
    throw new Error(`A 股不支持周期 ${interval}`);
  }

  let candles = sanitizeCandles(raw);
  if (groupSize > 0) candles = aggregateTradingDay(candles, groupSize);
  if (historical) candles = candles.filter((candle) => candle.time < endTimeSec);
  if (candles.length === 0 && !historical) throw new Error(`代码 ${code} 无效或暂无行情`);
  const name = (await fetchTencentName(prefixed)) || code;
  return { candles, source, proxyUsed: null, name, venue };
}

async function fetchAshareKlines(
  code: string,
  interval: SupportedInterval,
  endTimeSec?: number
): Promise<{ candles: Candle[]; source: string; proxyUsed: null; name: string; venue: 'SSE' | 'SZSE' }> {
  if (interval === '6h' || interval === '12h') {
    throw new Error('A 股没有 6h / 12h 周期');
  }
  const { venue } = resolveAshareSecId(code);
  try {
    return await fetchEastmoneyKlines(code, interval, endTimeSec);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.startsWith('暂不支持') || message.includes('没有 6h')) throw err;
    return fetchBackupAshareKlines(code, interval, venue, endTimeSec);
  }
}

function sanitizeCandles(candles: Candle[]): Candle[] {
  const map = new Map<number, Candle>();
  for (const c of candles) {
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close)
    ) {
      continue;
    }
    const sec = Math.floor(c.time);
    map.set(sec, {
      time: sec,
      open: c.open,
      high: Math.max(c.open, c.high, c.low, c.close),
      low: Math.min(c.open, c.high, c.low, c.close),
      close: c.close,
      volume: Number.isFinite(c.volume) ? c.volume : undefined,
    });
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

function aggregateCandles(candles: Candle[], bucketSeconds: number): Candle[] {
  const buckets = new Map<number, Candle>();
  for (const c of candles) {
    const bucketTime = Math.floor(c.time / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume ?? 0,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume = (existing.volume ?? 0) + (c.volume ?? 0);
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchBinanceKlines(
  binanceSymbol: string,
  interval: SupportedInterval,
  limit = PAGE_LIMIT,
  endTimeSec?: number
): Promise<{ candles: Candle[]; source: string; proxyUsed: string | null }> {
  const endQuery =
    endTimeSec !== undefined && Number.isFinite(endTimeSec)
      ? `&endTime=${Math.floor(endTimeSec * 1000)}`
      : '';
  const endpoints = [
    `https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${interval}&limit=${limit}${endQuery}`,
    `https://data-api.binance.vision/api/v3/klines?symbol=${binanceSymbol}&interval=${interval}&limit=${limit}${endQuery}`,
  ];

  let lastError: unknown = null;
  for (const endpoint of endpoints) {
    try {
      const { json, proxyUsed } = await fetchJsonWithProxy(endpoint);
      if (!Array.isArray(json)) {
        throw new Error('Unexpected Binance klines payload');
      }
      const candles: Candle[] = json.map((row: unknown[]) => ({
        time: Math.floor(Number(row[0]) / 1000),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
      }));
      const host = new URL(endpoint).hostname;
      return {
        candles: sanitizeCandles(candles),
        source: `${host}:${binanceSymbol}`,
        proxyUsed,
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to fetch Binance klines');
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string } | null;
  };
}

function yahooWindow(interval: SupportedInterval): {
  yahooInterval: string;
  range: string;
  aggregateSeconds: number;
  chunkSeconds: number;
} {
  switch (interval) {
    case '1m':
      return { yahooInterval: '1m', range: '5d', aggregateSeconds: 0, chunkSeconds: 5 * 86400 };
    case '5m':
      return { yahooInterval: '5m', range: '60d', aggregateSeconds: 0, chunkSeconds: 60 * 86400 };
    case '15m':
      return { yahooInterval: '15m', range: '60d', aggregateSeconds: 0, chunkSeconds: 60 * 86400 };
    case '30m':
      return { yahooInterval: '30m', range: '60d', aggregateSeconds: 0, chunkSeconds: 60 * 86400 };
    case '1h':
      return { yahooInterval: '60m', range: '730d', aggregateSeconds: 0, chunkSeconds: 180 * 86400 };
    case '2h':
      return { yahooInterval: '60m', range: '730d', aggregateSeconds: 7200, chunkSeconds: 180 * 86400 };
    case '4h':
      return { yahooInterval: '60m', range: '730d', aggregateSeconds: 14400, chunkSeconds: 365 * 86400 };
    case '6h':
      return { yahooInterval: '60m', range: '730d', aggregateSeconds: 21600, chunkSeconds: 365 * 86400 };
    case '12h':
      return { yahooInterval: '60m', range: '730d', aggregateSeconds: 43200, chunkSeconds: 365 * 86400 };
    case '1d':
      return { yahooInterval: '1d', range: '10y', aggregateSeconds: 0, chunkSeconds: 5 * 365 * 86400 };
    case '1w':
      return { yahooInterval: '1wk', range: 'max', aggregateSeconds: 0, chunkSeconds: 20 * 365 * 86400 };
    case '1M':
      return { yahooInterval: '1mo', range: 'max', aggregateSeconds: 0, chunkSeconds: 40 * 365 * 86400 };
  }
}

async function fetchYahooGoldKlines(
  interval: SupportedInterval,
  endTimeSec?: number
): Promise<{ candles: Candle[]; source: string; proxyUsed: string | null }> {
  const windowSpec = yahooWindow(interval);
  const { yahooInterval, range, aggregateSeconds, chunkSeconds } = windowSpec;

  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastError: unknown = null;

  for (const host of hosts) {
    const windowQuery =
      endTimeSec !== undefined && Number.isFinite(endTimeSec)
        ? `period1=${Math.floor(endTimeSec - chunkSeconds)}&period2=${Math.floor(endTimeSec)}`
        : `range=${range}`;
    const url = `https://${host}/v8/finance/chart/GC%3DF?interval=${yahooInterval}&${windowQuery}&includePrePost=false`;
    try {
      const { json, proxyUsed } = await fetchJsonWithProxy(url);
      const parsed = json as YahooChartResponse;
      const result = parsed.chart?.result?.[0];
      const timestamps = result?.timestamp;
      const quote = result?.indicators?.quote?.[0];

      if (!timestamps || !quote || timestamps.length === 0) {
        throw new Error(parsed.chart?.error?.description || 'Empty Yahoo Finance chart data');
      }

      const raw: Candle[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i];
        if (o == null || h == null || l == null || c == null) continue;
        raw.push({
          time: timestamps[i],
          open: Number(o),
          high: Number(h),
          low: Number(l),
          close: Number(c),
          volume: v != null ? Number(v) : undefined,
        });
      }

      let candles = sanitizeCandles(raw);
      if (aggregateSeconds > 0) {
        candles = aggregateCandles(candles, aggregateSeconds);
      }

      if (candles.length === 0) {
        throw new Error('No valid OHLC candles returned from Yahoo Finance');
      }

      return {
        candles,
        source: `yahoo:GC=F`,
        proxyUsed,
      };
    } catch (err) {
      lastError = err;
    }
  }

  // Secondary fallback: Binance PAXGUSDT (1:1 physical gold spot token)
  try {
    const paxg = await fetchBinanceKlines('PAXGUSDT', interval, PAGE_LIMIT, endTimeSec);
    return {
      candles: paxg.candles,
      source: `fallback:${paxg.source}`,
      proxyUsed: paxg.proxyUsed,
    };
  } catch {
    throw lastError instanceof Error ? lastError : new Error('Failed to fetch GOLD klines');
  }
}

export async function getKlines(
  rawSymbol: string,
  rawInterval: string,
  endTimeSec?: number
): Promise<KlinesResult> {
  const symbol = normalizeSymbol(rawSymbol);
  const interval = normalizeInterval(rawInterval);
  const historical = endTimeSec !== undefined && Number.isFinite(endTimeSec);
  const cacheKey = `${symbol}:${interval}`;

  if (!historical) {
    const hit = cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
  }

  let data: KlinesResult;
  if (symbol === 'BTCUSDT') {
    const res = await fetchBinanceKlines('BTCUSDT', interval, PAGE_LIMIT, historical ? endTimeSec : undefined);
    data = {
      symbol,
      interval,
      source: res.source,
      proxyUsed: res.proxyUsed,
      candles: res.candles,
      name: 'BTC/USDT',
      venue: 'Binance',
    };
  } else if (symbol === 'GOLD') {
    const res = await fetchYahooGoldKlines(interval, historical ? endTimeSec : undefined);
    data = {
      symbol,
      interval,
      source: res.source,
      proxyUsed: res.proxyUsed,
      candles: res.candles,
      name: 'GOLD',
      venue: 'GC=F',
    };
  } else {
    const res = await fetchAshareKlines(symbol, interval, historical ? endTimeSec : undefined);
    data = {
      symbol,
      interval,
      source: res.source,
      proxyUsed: res.proxyUsed,
      candles: res.candles,
      name: res.name,
      venue: res.venue,
    };
  }

  if (!historical) {
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });
  }
  return data;
}
