import type { Candle } from '../types/chart';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface VolumeBarPoint {
  time: number;
  value: number;
  color: string;
}

export interface BollingerPoints {
  upper: IndicatorPoint[];
  middle: IndicatorPoint[];
  lower: IndicatorPoint[];
}

export interface IndicatorConfig {
  volume: boolean;
  ema20: boolean;
  ema50: boolean;
  ema200: boolean;
  boll: boolean;
}

export const DEFAULT_INDICATORS: IndicatorConfig = {
  volume: false,
  ema20: false,
  ema50: false,
  ema200: false,
  boll: false,
};

export function computeVolumeBars(candles: Candle[]): VolumeBarPoint[] {
  return candles.map((c) => ({
    time: c.time,
    value: typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 0,
    color: c.close >= c.open ? 'rgba(8, 153, 129, 0.28)' : 'rgba(242, 54, 69, 0.28)',
  }));
}

export function computeEMA(candles: Candle[], period: number): IndicatorPoint[] {
  if (candles.length < period || period <= 0) return [];
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  let ema = sum / period;
  const out: IndicatorPoint[] = [{ time: candles[period - 1].time, value: ema }];
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    out.push({ time: candles[i].time, value: ema });
  }
  return out;
}

export function computeBollinger(
  candles: Candle[],
  period = 20,
  mult = 2
): BollingerPoints {
  const upper: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];
  if (candles.length < period) return { upper, middle, lower };

  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    const mean = sum / period;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = candles[j].close - mean;
      sqSum += diff * diff;
    }
    const std = Math.sqrt(sqSum / period);
    const t = candles[i].time;
    middle.push({ time: t, value: mean });
    upper.push({ time: t, value: mean + mult * std });
    lower.push({ time: t, value: mean - mult * std });
  }
  return { upper, middle, lower };
}

export function formatCountdownToBarClose(
  lastBarTimeSec: number | undefined,
  intervalSec: number,
  nowMs: number
): string {
  if (!lastBarTimeSec || intervalSec <= 0) return '';
  const closeMs = (lastBarTimeSec + intervalSec) * 1000;
  const remainSec = Math.max(0, Math.floor((closeMs - nowMs) / 1000));
  if (remainSec <= 0 || remainSec > intervalSec) return '';
  const h = Math.floor(remainSec / 3600);
  const m = Math.floor((remainSec % 3600) / 60);
  const s = remainSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
