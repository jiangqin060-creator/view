import type { IChartApi, ISeriesApi, Logical, Time } from 'lightweight-charts';
import type { Candle, DrawingPoint } from '../types/chart';

export type MagnetMode = 'off' | 'weak' | 'strong';

export interface CoordMapper {
  timeToX: (time: number) => number | null;
  priceToY: (price: number) => number | null;
  xToTime: (x: number) => number | null;
  yToPrice: (y: number) => number | null;
  snapPointer: (
    x: number,
    y: number,
    options?: { magnetMode?: MagnetMode; preferHighLow?: boolean }
  ) => SnappedPoint | null;
}

export interface SnappedPoint {
  point: DrawingPoint;
  x: number;
  y: number;
  snapped: boolean;
  candle?: Candle;
}

function findBarIndexForTime(bars: Candle[], time: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time === time) return mid;
    if (bars[mid].time < time) lo = mid + 1;
    else hi = mid - 1;
  }
  return lo;
}

export function createCoordMapper(
  chart: IChartApi,
  series: Pick<ISeriesApi<'Candlestick'>, 'priceToCoordinate' | 'coordinateToPrice'>,
  bars: Candle[],
  intervalSeconds: number
): CoordMapper {
  const timeScale = chart.timeScale();

  const timeToX = (time: number): number | null => {
    if (bars.length === 0) return null;

    const direct = timeScale.timeToCoordinate(time as Time);
    if (direct !== null) return direct;

    const first = bars[0];
    const last = bars[bars.length - 1];

    let logical: number;
    if (time >= last.time) {
      logical = bars.length - 1 + (time - last.time) / intervalSeconds;
    } else if (time <= first.time) {
      logical = (time - first.time) / intervalSeconds;
    } else {
      const idx = findBarIndexForTime(bars, time);
      const prevIdx = Math.max(0, idx - 1);
      const nextIdx = Math.min(bars.length - 1, idx);
      const t0 = bars[prevIdx].time;
      const t1 = bars[nextIdx].time;
      if (t1 === t0) {
        logical = prevIdx;
      } else {
        logical = prevIdx + (time - t0) / (t1 - t0);
      }
    }

    const coord = timeScale.logicalToCoordinate(logical as Logical);
    return coord === null ? null : Number(coord);
  };

  const priceToY = (price: number): number | null => {
    const coord = series.priceToCoordinate(price);
    return coord === null ? null : Number(coord);
  };

  const xToTime = (x: number): number | null => {
    if (bars.length === 0) return null;
    const logical = timeScale.coordinateToLogical(x);
    if (logical === null) return null;

    const rounded = Math.round(Number(logical));
    if (rounded >= 0 && rounded < bars.length) {
      return bars[rounded].time;
    }
    if (rounded >= bars.length) {
      const last = bars[bars.length - 1];
      return last.time + (rounded - (bars.length - 1)) * intervalSeconds;
    }
    const first = bars[0];
    return first.time + rounded * intervalSeconds;
  };

  const yToPrice = (y: number): number | null => {
    const p = series.coordinateToPrice(y);
    return p === null ? null : Number(p);
  };

  const snapPointer = (
    x: number,
    y: number,
    options?: { magnetMode?: MagnetMode; preferHighLow?: boolean }
  ): SnappedPoint | null => {
    const rawTime = xToTime(x);
    const rawPrice = yToPrice(y);
    if (rawTime === null || rawPrice === null) return null;

    const magnetMode = options?.magnetMode ?? 'weak';
    const preferHighLow = options?.preferHighLow ?? false;

    const logical = timeScale.coordinateToLogical(x);
    const barIdx = logical !== null ? Math.round(Number(logical)) : -1;
    const candle = barIdx >= 0 && barIdx < bars.length ? bars[barIdx] : undefined;

    if (candle) {
      const highY = priceToY(candle.high);
      const lowY = priceToY(candle.low);
      const candleX = timeToX(candle.time);

      if (highY !== null && lowY !== null && candleX !== null) {
        const midY = (highY + lowY) / 2;
        const placement: 'above' | 'below' = y <= midY ? 'above' : 'below';

        if (magnetMode === 'strong') {
          // Strong magnet: always snap to closest OHLC extremum (or H/L for wave labels)
          const candidates = preferHighLow
            ? [
                { price: candle.high, y: highY, pl: 'above' as const },
                { price: candle.low, y: lowY, pl: 'below' as const },
              ]
            : [
                { price: candle.high, y: highY, pl: 'above' as const },
                { price: candle.low, y: lowY, pl: 'below' as const },
                { price: candle.open, y: priceToY(candle.open) ?? highY, pl: placement },
                { price: candle.close, y: priceToY(candle.close) ?? lowY, pl: placement },
              ];
          let best = candidates[0];
          let bestDist = Math.abs(y - best.y);
          for (let i = 1; i < candidates.length; i++) {
            const d = Math.abs(y - candidates[i].y);
            if (d < bestDist) {
              best = candidates[i];
              bestDist = d;
            }
          }
          return {
            point: { time: candle.time, price: best.price, placement: best.pl },
            x: candleX,
            y: best.y,
            snapped: true,
            candle,
          };
        }

        if (magnetMode === 'weak') {
          const openY = priceToY(candle.open);
          const closeY = priceToY(candle.close);
          const candidates: Array<{ price: number; y: number; pl: 'above' | 'below' }> = [
            { price: candle.high, y: highY, pl: 'above' },
            { price: candle.low, y: lowY, pl: 'below' },
          ];
          if (openY !== null) candidates.push({ price: candle.open, y: openY, pl: placement });
          if (closeY !== null) candidates.push({ price: candle.close, y: closeY, pl: placement });
          let best: (typeof candidates)[number] | null = null;
          let bestDist = 12;
          for (const candidate of candidates) {
            const dist = Math.abs(y - candidate.y);
            if (dist <= bestDist) {
              best = candidate;
              bestDist = dist;
            }
          }
          if (best) {
            return {
              point: { time: candle.time, price: best.price, placement: best.pl },
              x: candleX,
              y: best.y,
              snapped: true,
              candle,
            };
          }
        }

        return {
          point: { time: candle.time, price: rawPrice, placement },
          x: candleX,
          y,
          snapped: false,
          candle,
        };
      }
    }

    return {
      point: { time: rawTime, price: rawPrice, placement: 'above' },
      x,
      y,
      snapped: false,
    };
  };

  return { timeToX, priceToY, xToTime, yToPrice, snapPointer };
}

export function computeChannelGeometry(
  mapper: CoordMapper,
  p1: DrawingPoint,
  p2: DrawingPoint,
  p3: DrawingPoint
): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;
  p1bX: number;
  p1bY: number;
  p2bX: number;
  p2bY: number;
} | null {
  const x1 = mapper.timeToX(p1.time);
  const y1 = mapper.priceToY(p1.price);
  const x2 = mapper.timeToX(p2.time);
  const y2 = mapper.priceToY(p2.price);
  const x3 = mapper.timeToX(p3.time);
  const y3 = mapper.priceToY(p3.price);
  if (x1 === null || y1 === null || x2 === null || y2 === null || x3 === null || y3 === null) {
    return null;
  }

  const dt = p2.time - p1.time;
  const basePriceAtP3 =
    Math.abs(dt) < 1e-6 ? p1.price : p1.price + ((p3.time - p1.time) / dt) * (p2.price - p1.price);
  const priceDelta = p3.price - basePriceAtP3;

  const p1bY = mapper.priceToY(p1.price + priceDelta);
  const p2bY = mapper.priceToY(p2.price + priceDelta);
  if (p1bY === null || p2bY === null) return null;

  return {
    x1,
    y1,
    x2,
    y2,
    x3,
    y3,
    p1bX: x1,
    p1bY,
    p2bX: x2,
    p2bY,
  };
}
