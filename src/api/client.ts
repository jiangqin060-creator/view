import type {
  ChartDrawing,
  DrawingPoint,
  DrawingToolType,
  KlinesResponse,
  LayerLevel,
  CountScenario,
  LineStyleType,
  SymbolKey,
  Timeframe,
} from '../types/chart';

export async function fetchKlines(
  symbol: SymbolKey,
  interval: Timeframe,
  endTime?: number
): Promise<KlinesResponse> {
  const params = new URLSearchParams({ symbol, interval });
  if (endTime !== undefined && Number.isFinite(endTime)) {
    params.set('endTime', String(Math.floor(endTime)));
  }
  const res = await fetch(`/api/klines?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Failed to load klines (${res.status})`);
  }
  return data as KlinesResponse;
}

export async function fetchDrawings(symbol: SymbolKey, timeframe?: Timeframe): Promise<ChartDrawing[]> {
  const params = new URLSearchParams({ symbol });
  if (timeframe) {
    params.set('timeframe', timeframe);
  }
  const res = await fetch(`/api/drawings?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Failed to load drawings (${res.status})`);
  }
  return (data.drawings ?? []) as ChartDrawing[];
}

export interface CreateDrawingPayload {
  id?: string;
  symbol: SymbolKey;
  timeframe: Timeframe;
  layer_level: LayerLevel;
  tool_type: DrawingToolType;
  color: string;
  line_style: LineStyleType;
  line_width?: number;
  font_size?: number;
  font_weight?: number;
  label_text: string;
  points: DrawingPoint[];
  visible?: boolean;
  scenario?: CountScenario;
  locked?: boolean;
  z_index?: number;
}

export async function createDrawing(payload: CreateDrawingPayload): Promise<ChartDrawing> {
  const res = await fetch('/api/drawings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      points_json: JSON.stringify(payload.points),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Failed to create drawing (${res.status})`);
  }
  return data.drawing as ChartDrawing;
}

export interface UpdateDrawingPatch {
  layer_level?: LayerLevel;
  color?: string;
  line_style?: LineStyleType;
  line_width?: number;
  font_size?: number;
  font_weight?: number;
  label_text?: string;
  points?: DrawingPoint[];
  visible?: boolean;
  scenario?: CountScenario;
  locked?: boolean;
  z_index?: number;
}

export async function updateDrawing(id: string, patch: UpdateDrawingPatch): Promise<ChartDrawing> {
  const body: Record<string, unknown> = { ...patch };
  if (patch.points) {
    body.points_json = JSON.stringify(patch.points);
  }
  const res = await fetch(`/api/drawings/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Failed to update drawing (${res.status})`);
  }
  return data.drawing as ChartDrawing;
}

export async function deleteDrawing(id: string): Promise<void> {
  const res = await fetch(`/api/drawings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.message || `Failed to delete drawing (${res.status})`);
  }
}

export async function clearDrawings(symbol: SymbolKey): Promise<void> {
  const params = new URLSearchParams({ symbol });
  const res = await fetch(`/api/drawings?${params.toString()}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.message || `Failed to clear drawings (${res.status})`);
  }
}
