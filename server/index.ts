import express from 'express';
import cors from 'cors';
import { getDbPath } from './db.ts';
import { klinesRouter } from './routes/klines.ts';
import { drawingsRouter } from './routes/drawings.ts';

const PORT = Number(process.env.PORT || 8788);

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'wave-lab-server',
    dbPath: getDbPath(),
    proxy: process.env.HTTPS_PROXY ?? process.env.https_proxy ?? 'http://127.0.0.1:7900',
  });
});

app.use('/api/klines', klinesRouter);
app.use('/api/drawings', drawingsRouter);

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Wave Lab API] Listening on http://127.0.0.1:${PORT}`);
  console.log(`[Wave Lab API] SQLite database: ${getDbPath()}`);
  console.log(
    `[Wave Lab API] HTTPS_PROXY: ${process.env.HTTPS_PROXY ?? process.env.https_proxy ?? 'http://127.0.0.1:7900 (default)'}`
  );
});
