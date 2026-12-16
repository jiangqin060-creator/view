import crypto from 'node:crypto';
import { Router } from 'express';
import { db, type DrawingRow } from '../db.ts';
import { canonicalTimeframe } from '../timeframes.ts';

export const drawingsRouter = Router();

interface DrawingInput {
  id?: string;
  symbol: string;
  timeframe?: string;
  layer_level?: string;
  tool_type: string;
  color?: string;
  line_style?: string;
  line_width?: number;
  font_size?: number;
  font_weight?: number;
  label_text?: string;
  points_json?: string;
  points?: unknown;
  visible?: boolean | number;
  scenario?: string;
  locked?: boolean | number;
  z_index?: number;
}

function normalizePointsJson(input: DrawingInput): string {
  if (typeof input.points_json === 'string') {
    // Validate JSON
    JSON.parse(input.points_json);
    return input.points_json;
  }
  if (input.points !== undefined) {
    return JSON.stringify(input.points);
  }
  return '[]';
}

const FONT_SIZES = new Set([12, 14, 16, 20, 24]);

function normalizeFontSize(value: unknown): number {
  const n = Number(value);
  return FONT_SIZES.has(n) ? n : 14;
}

function normalizeFontWeight(value: unknown): 400 | 700 {
  return Number(value) === 700 ? 700 : 400;
}

function serializeRow(row: DrawingRow) {
  let points: unknown = [];
  try {
    points = JSON.parse(row.points_json);
  } catch {
    points = [];
  }
  return {
    id: row.id,
    symbol: row.symbol,
    timeframe: row.timeframe,
    layer_level: row.layer_level,
    tool_type: row.tool_type,
    color: row.color,
    line_style: row.line_style,
    line_width: row.line_width === 2 || row.line_width === 3 ? row.line_width : 1,
    font_size: normalizeFontSize(row.font_size),
    font_weight: normalizeFontWeight(row.font_weight),
    label_text: row.label_text,
    points_json: row.points_json,
    points,
    visible: Boolean(row.visible),
    scenario: row.scenario === 'alt' ? 'alt' : 'main',
    locked: Boolean(row.locked),
    z_index: Number.isFinite(Number(row.z_index)) ? Number(row.z_index) : 0,
    created_at: row.created_at,
  };
}

// GET /api/drawings?symbol=BTCUSDT&timeframe=2h
drawingsRouter.get('/', (req, res) => {
  try {
    const symbol = req.query.symbol ? String(req.query.symbol).trim().toUpperCase() : null;
    const timeframe = req.query.timeframe
      ? canonicalTimeframe(String(req.query.timeframe), '4h')
      : null;

    let rows: DrawingRow[];
    if (symbol && timeframe) {
      const stmt = db.prepare(
        `SELECT * FROM chart_drawings WHERE symbol = ? AND timeframe = ? ORDER BY z_index ASC, created_at ASC, rowid ASC`
      );
      rows = stmt.all(symbol, timeframe) as unknown as DrawingRow[];
    } else if (symbol) {
      const stmt = db.prepare(
        `SELECT * FROM chart_drawings WHERE symbol = ? ORDER BY z_index ASC, created_at ASC, rowid ASC`
      );
      rows = stmt.all(symbol) as unknown as DrawingRow[];
    } else {
      const stmt = db.prepare(`SELECT * FROM chart_drawings ORDER BY z_index ASC, created_at ASC, rowid ASC`);
      rows = stmt.all() as unknown as DrawingRow[];
    }

    res.json({
      count: rows.length,
      drawings: rows.map(serializeRow),
    });
  } catch (err) {
    res.status(500).json({
      error: 'DB_READ_ERROR',
      message: err instanceof Error ? err.message : 'Failed to load drawings',
    });
  }
});

// POST /api/drawings — accepts a single drawing object, { drawings: [...] }, or [...]
drawingsRouter.post('/', (req, res) => {
  try {
    const body = req.body;
    const isBatch = Array.isArray(body) || Array.isArray(body?.drawings);
    const items: DrawingInput[] = Array.isArray(body)
      ? body
      : Array.isArray(body?.drawings)
        ? body.drawings
        : [body];

    const insertStmt = db.prepare(`
      INSERT INTO chart_drawings (
        id, symbol, timeframe, layer_level, tool_type, color, line_style, line_width, font_size, font_weight, label_text, points_json, visible, scenario, locked, z_index
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const nextZStmt = db.prepare(
      `SELECT COALESCE(MAX(z_index), 0) + 1 AS z FROM chart_drawings WHERE symbol = ?`
    );

    const selectStmt = db.prepare(`SELECT * FROM chart_drawings WHERE id = ?`);
    const created: ReturnType<typeof serializeRow>[] = [];

    for (const item of items) {
      if (!item || !item.symbol || !item.tool_type) {
        res.status(400).json({
          error: 'INVALID_PAYLOAD',
          message: 'Each drawing must include "symbol" and "tool_type".',
        });
        return;
      }

      const id = item.id && String(item.id).trim() ? String(item.id).trim() : crypto.randomUUID();
      const symbol = String(item.symbol).trim().toUpperCase();
      const timeframe = canonicalTimeframe(String(item.timeframe ?? '4h'));
      const layerLevel = String(item.layer_level ?? 'auxiliary').trim();
      const toolType = String(item.tool_type).trim();
      const color = String(item.color ?? '#111827').trim();
      const lineStyle = String(item.line_style ?? 'solid').trim();
      const lineWidth = item.line_width === 2 || item.line_width === 3 ? item.line_width : 1;
      const fontSize = normalizeFontSize(item.font_size);
      const fontWeight = normalizeFontWeight(item.font_weight);
      const labelText = String(item.label_text ?? '');
      const pointsJson = normalizePointsJson(item);
      const visible = item.visible === false || item.visible === 0 ? 0 : 1;
      const scenario = item.scenario === 'alt' ? 'alt' : 'main';
      const locked = item.locked === true || item.locked === 1 ? 1 : 0;
      const requestedZ = Number(item.z_index);
      const zIndex = Number.isFinite(requestedZ)
        ? Math.round(requestedZ)
        : Number((nextZStmt.get(symbol) as { z: number } | undefined)?.z ?? 1);

      insertStmt.run(
        id,
        symbol,
        timeframe,
        layerLevel,
        toolType,
        color,
        lineStyle,
        lineWidth,
        fontSize,
        fontWeight,
        labelText,
        pointsJson,
        visible,
        scenario,
        locked,
        zIndex
      );

      const saved = selectStmt.get(id) as unknown as DrawingRow;
      created.push(serializeRow(saved));
    }

    if (isBatch) {
      res.status(201).json({ count: created.length, drawings: created });
    } else {
      res.status(201).json({ drawing: created[0] });
    }
  } catch (err) {
    res.status(500).json({
      error: 'DB_WRITE_ERROR',
      message: err instanceof Error ? err.message : 'Failed to create drawing',
    });
  }
});

// PATCH /api/drawings/:id
drawingsRouter.patch('/:id', (req, res) => {
  try {
    const id = req.params.id;
    const existing = db.prepare(`SELECT * FROM chart_drawings WHERE id = ?`).get(id) as unknown as
      | DrawingRow
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'NOT_FOUND', message: `Drawing ${id} not found` });
      return;
    }

    const body = req.body as Partial<DrawingInput>;
    const symbol = body.symbol !== undefined ? String(body.symbol).trim().toUpperCase() : existing.symbol;
    const timeframe =
      body.timeframe !== undefined ? canonicalTimeframe(String(body.timeframe)) : existing.timeframe;
    const layerLevel =
      body.layer_level !== undefined ? String(body.layer_level).trim() : existing.layer_level;
    const toolType = body.tool_type !== undefined ? String(body.tool_type).trim() : existing.tool_type;
    const color = body.color !== undefined ? String(body.color).trim() : existing.color;
    const lineStyle =
      body.line_style !== undefined ? String(body.line_style).trim() : existing.line_style;
    const lineWidth =
      body.line_width !== undefined
        ? body.line_width === 2 || body.line_width === 3
          ? body.line_width
          : 1
        : existing.line_width === 2 || existing.line_width === 3
          ? existing.line_width
          : 1;
    const fontSize =
      body.font_size !== undefined ? normalizeFontSize(body.font_size) : normalizeFontSize(existing.font_size);
    const fontWeight =
      body.font_weight !== undefined
        ? normalizeFontWeight(body.font_weight)
        : normalizeFontWeight(existing.font_weight);
    const labelText = body.label_text !== undefined ? String(body.label_text) : existing.label_text;
    const pointsJson =
      body.points_json !== undefined || body.points !== undefined
        ? normalizePointsJson(body as DrawingInput)
        : existing.points_json;
    const visible =
      body.visible !== undefined ? (body.visible === false || body.visible === 0 ? 0 : 1) : existing.visible;
    const scenario =
      body.scenario !== undefined ? (body.scenario === 'alt' ? 'alt' : 'main') : existing.scenario ?? 'main';
    const locked =
      body.locked !== undefined ? (body.locked === true || body.locked === 1 ? 1 : 0) : existing.locked ? 1 : 0;
    const requestedZ = Number(body.z_index);
    const zIndex =
      body.z_index !== undefined && Number.isFinite(requestedZ) ? Math.round(requestedZ) : Number(existing.z_index) || 0;

    db.prepare(`
      UPDATE chart_drawings
      SET symbol = ?, timeframe = ?, layer_level = ?, tool_type = ?, color = ?,
          line_style = ?, line_width = ?, font_size = ?, font_weight = ?, label_text = ?, points_json = ?, visible = ?, scenario = ?,
          locked = ?, z_index = ?
      WHERE id = ?
    `).run(
      symbol,
      timeframe,
      layerLevel,
      toolType,
      color,
      lineStyle,
      lineWidth,
      fontSize,
      fontWeight,
      labelText,
      pointsJson,
      visible,
      scenario,
      locked,
      zIndex,
      id
    );

    const updated = db.prepare(`SELECT * FROM chart_drawings WHERE id = ?`).get(id) as unknown as DrawingRow;
    res.json({ drawing: serializeRow(updated) });
  } catch (err) {
    res.status(500).json({
      error: 'DB_UPDATE_ERROR',
      message: err instanceof Error ? err.message : 'Failed to update drawing',
    });
  }
});

// DELETE /api/drawings/:id
drawingsRouter.delete('/:id', (req, res) => {
  try {
    const id = req.params.id;
    const result = db.prepare(`DELETE FROM chart_drawings WHERE id = ?`).run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND', message: `Drawing ${id} not found` });
      return;
    }
    res.json({ deleted: true, id });
  } catch (err) {
    res.status(500).json({
      error: 'DB_DELETE_ERROR',
      message: err instanceof Error ? err.message : 'Failed to delete drawing',
    });
  }
});

// DELETE /api/drawings?symbol=BTCUSDT
drawingsRouter.delete('/', (req, res) => {
  try {
    const symbol = req.query.symbol ? String(req.query.symbol).trim().toUpperCase() : null;
    if (symbol) {
      const result = db.prepare(`DELETE FROM chart_drawings WHERE symbol = ?`).run(symbol);
      res.json({ deleted: true, count: Number(result.changes), symbol });
    } else {
      const result = db.prepare(`DELETE FROM chart_drawings`).run();
      res.json({ deleted: true, count: Number(result.changes) });
    }
  } catch (err) {
    res.status(500).json({
      error: 'DB_DELETE_ERROR',
      message: err instanceof Error ? err.message : 'Failed to clear drawings',
    });
  }
});
