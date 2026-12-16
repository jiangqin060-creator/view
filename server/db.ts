import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.resolve(__dirname, '..', 'wave_lab.db');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS chart_drawings (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    layer_level TEXT NOT NULL,
    tool_type TEXT NOT NULL,
    color TEXT NOT NULL,
    line_style TEXT NOT NULL DEFAULT 'solid',
    label_text TEXT NOT NULL DEFAULT '',
    points_json TEXT NOT NULL,
    visible INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_chart_drawings_symbol
    ON chart_drawings(symbol);

  CREATE INDEX IF NOT EXISTS idx_chart_drawings_symbol_tf
    ON chart_drawings(symbol, timeframe);

  CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

const drawingColumns = db.prepare(`PRAGMA table_info(chart_drawings)`).all() as Array<{ name: string }>;
if (!drawingColumns.some((column) => column.name === 'scenario')) {
  db.exec(`ALTER TABLE chart_drawings ADD COLUMN scenario TEXT NOT NULL DEFAULT 'main'`);
}
if (!drawingColumns.some((column) => column.name === 'line_width')) {
  db.exec(`ALTER TABLE chart_drawings ADD COLUMN line_width INTEGER NOT NULL DEFAULT 1`);
}
if (!drawingColumns.some((column) => column.name === 'locked')) {
  db.exec(`ALTER TABLE chart_drawings ADD COLUMN locked INTEGER NOT NULL DEFAULT 0`);
}
if (!drawingColumns.some((column) => column.name === 'z_index')) {
  db.exec(`ALTER TABLE chart_drawings ADD COLUMN z_index INTEGER NOT NULL DEFAULT 0`);
}
if (!drawingColumns.some((column) => column.name === 'font_size')) {
  db.exec(`ALTER TABLE chart_drawings ADD COLUMN font_size INTEGER NOT NULL DEFAULT 14`);
}
if (!drawingColumns.some((column) => column.name === 'font_weight')) {
  db.exec(`ALTER TABLE chart_drawings ADD COLUMN font_weight INTEGER NOT NULL DEFAULT 400`);
}

const monthlyFix = db.prepare(`SELECT value FROM schema_meta WHERE key = ?`).get('monthly_tf_fix') as
  | { value: string }
  | undefined;
if (!monthlyFix) {
  db.prepare(`UPDATE chart_drawings SET timeframe = '1M' WHERE timeframe = '1m'`).run();
  db.prepare(`INSERT INTO schema_meta (key, value) VALUES (?, ?)`).run('monthly_tf_fix', '1');
}

export interface DrawingRow {
  id: string;
  symbol: string;
  timeframe: string;
  layer_level: string;
  tool_type: string;
  color: string;
  line_style: string;
  line_width: number;
  font_size: number;
  font_weight: number;
  label_text: string;
  points_json: string;
  visible: number;
  scenario: string;
  locked: number;
  z_index: number;
  created_at: string;
}

export function getDbPath(): string {
  return DB_PATH;
}
