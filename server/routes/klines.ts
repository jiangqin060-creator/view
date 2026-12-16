import { Router } from 'express';
import { getKlines } from '../services/marketData.ts';

export const klinesRouter = Router();

klinesRouter.get('/', async (req, res) => {
  const symbol = String(req.query.symbol ?? 'BTCUSDT');
  const interval = String(req.query.interval ?? '4h');
  const endRaw = req.query.endTime;
  const endTime = endRaw === undefined ? undefined : Number(endRaw);

  try {
    const result = await getKlines(
      symbol,
      interval,
      endTime !== undefined && Number.isFinite(endTime) ? endTime : undefined
    );
    res.json({
      symbol: result.symbol,
      interval: result.interval,
      source: result.source,
      proxyUsed: result.proxyUsed,
      name: result.name ?? null,
      venue: result.venue ?? null,
      count: result.candles.length,
      candles: result.candles,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error fetching klines';
    res.status(502).json({
      error: 'MARKET_DATA_UNAVAILABLE',
      message,
      symbol,
      interval,
    });
  }
});
