import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BarSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  PriceScaleMode,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpToLine,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  EyeOff,
  Lock,
  LockOpen,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ChartAppearanceSettings } from './ChartSettingsModal';
import {
  formatPrice,
  formatTimeframeLabel,
  formatVolume,
  getTimeframeSeconds,
  composeWaveLabel,
  inferWaveLevelFromLabel,
  isUnconfirmedDrawing,
  parseWaveLabel,
  QUICK_RANGES,
  relocateWaveBase,
  RANGE_BAR_COUNTS,
  RANGE_TIMEFRAME,
  quickRangeStart,
  TV_COLORS,
  WAVE_CHIPS,
  WAVE_COLORS,
  type WaveDegree,
} from '../constants/waveSpec';
import type {
  ActiveTool,
  BarStyle,
  Candle,
  ChartDrawing,
  CursorMode,
  DrawingPoint,
  LayerLevel,
  LineStyleType,
  SymbolKey,
  Timeframe,
} from '../types/chart';
import {
  renderDrawingsToCanvas,
  type MeasureOverlay,
  type PreviewDrawing,
  type ZoomBoxOverlay,
} from '../utils/canvasRenderer';
import { createCoordMapper, type MagnetMode } from '../utils/coordinates';
import { hitTestDrawings } from '../utils/hitTest';
import {
  isInlineTextTool,
  layoutInlineText,
  normalizeFontSize,
  normalizeFontWeight,
  TEXT_BOX_FILL,
  TEXT_EDIT_BORDER,
  TEXT_FONT_SIZES,
  textFont,
} from '../utils/textLayout';
import {
  computeBollinger,
  computeEMA,
  computeVolumeBars,
  formatCountdownToBarClose,
  type IndicatorConfig,
} from '../utils/indicators';
import type { CreateDrawingPayload, UpdateDrawingPatch } from '../api/client';
import { compactTimeframeLabel, isAshareCode } from '../utils/symbols';

export interface ChartWorkspaceHandle {
  copyScreenshot: () => Promise<'clipboard' | 'download'>;
  resetZoom: () => void;
  undoLastZoom: () => void;
  consumeEditingKey: (key: 'Backspace' | 'Escape') => boolean;
  fitPriceScale: () => void;
  setPriceScaleMode: (mode: 'normal' | 'percent' | 'indexed' | 'log') => void;
  toggleInvertScale: () => void;
}

interface ChartWorkspaceProps {
  symbol: SymbolKey;
  symbolName?: string;
  symbolVenue?: string;
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  candleSeriesKey: string;
  homeToken: number;
  barStyle: BarStyle;
  cursorMode: CursorMode;
  indicators: IndicatorConfig;
  appearance: ChartAppearanceSettings;
  onToggleIndicator: (key: keyof IndicatorConfig) => void;
  dataSource: string;
  candles: Candle[];
  loading: boolean;
  error: string | null;
  onRetryLoad: () => void;

  drawings: ChartDrawing[];
  selectedId: string | null;
  onSelectDrawing: (id: string | null) => void;
  drawingsLocked: boolean;
  onToggleDrawingsLocked: () => void;
  hideAllDrawings: boolean;
  stayInDrawingMode: boolean;

  activeTool: ActiveTool;
  onSelectTool: (tool: ActiveTool) => void;
  magnetMode: MagnetMode;
  activeWaveSymbol: string;
  pendingEmojiLabel: string;
  fibTargetLabel: string;
  invalidationPrefix: string;
  timeWindowColor: string;
  timeWindowNote: string;

  onCreateDrawing: (payload: CreateDrawingPayload) => Promise<void>;
  onUpdateDrawing: (id: string, patch: UpdateDrawingPatch) => Promise<void>;
  onDeleteDrawing: (id: string) => Promise<void>;
  onCloneDrawing: (drawing: ChartDrawing) => Promise<void>;
  onPromoteWave: (
    drawing: ChartDrawing,
    explicitLevel?: 'primary' | 'intermediate' | 'minor'
  ) => Promise<void>;
  onSelectWavePreset: (
    tool: 'wave_primary' | 'wave_intermediate' | 'wave_minor',
    sym: string
  ) => void;
  onAfterWavePlaced: () => void;
  onHoverCandleChange: (candle: Candle | null, prevCandle: Candle | null) => void;
  onNeedOlderHistory?: () => void;
  onZoomUndoChange?: (ready: boolean) => void;
}

type MainSeries = ISeriesApi<'Candlestick'> | ISeriesApi<'Bar'> | ISeriesApi<'Line'>;
type MainSeriesKind = 'Candlestick' | 'Bar' | 'Line';

function applyMainSeriesData(series: MainSeries, kind: MainSeriesKind, rows: Candle[]) {
  if (kind === 'Line') {
    (series as ISeriesApi<'Line'>).setData(
      rows.map((candle) => ({ time: candle.time as UTCTimestamp, value: candle.close }))
    );
    return;
  }
  (series as ISeriesApi<'Candlestick'>).setData(
    rows.map((candle) => ({
      time: candle.time as UTCTimestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    }))
  );
}

interface ContextMenuState {
  x: number;
  y: number;
  drawing: ChartDrawing;
}

interface InlineEditState {
  kind: 'text' | 'plain';
  point: DrawingPoint;
  drawing: ChartDrawing | null;
  value: string;
  toolType: ChartDrawing['tool_type'];
  color: string;
  fontSize: number;
  fontWeight: 400 | 700;
}

const ANNOTATION_TOOLS = new Set<ActiveTool>([
  'text_note',
  'price_note',
  'pin_anchor',
  'table_note',
  'callout',
  'comment',
  'price_label',
  'signpost',
  'flag_mark',
  'image_content',
  'tweet_post',
  'idea_content',
  'emoji_mark',
  'sticker_mark',
  'icon_mark',
]);

const ANNOTATION_DEFAULTS: Partial<
  Record<ActiveTool, { label: string; color: string; needsInput: boolean }>
> = {
  text_note: { label: '笔记', color: '#131722', needsInput: true },
  price_note: { label: '价格', color: '#2962FF', needsInput: true },
  pin_anchor: { label: '置顶', color: '#F23645', needsInput: false },
  table_note: { label: '表格', color: '#131722', needsInput: true },
  callout: { label: '标注', color: '#2962FF', needsInput: true },
  comment: { label: '评论', color: '#089981', needsInput: true },
  price_label: { label: '', color: '#2962FF', needsInput: false },
  signpost: { label: '★', color: '#F59E0B', needsInput: false },
  flag_mark: { label: '', color: '#F23645', needsInput: false },
  image_content: { label: '图片', color: '#787B86', needsInput: false },
  tweet_post: { label: '帖子', color: '#131722', needsInput: false },
  idea_content: { label: '观点', color: '#F59E0B', needsInput: false },
  emoji_mark: { label: '😀', color: '#131722', needsInput: false },
  sticker_mark: { label: '🔥', color: '#131722', needsInput: false },
  icon_mark: { label: '★', color: '#131722', needsInput: false },
};

interface DragState {
  drawing: ChartDrawing;
  handleIndex: number | null;
  startX: number;
  startY: number;
  startTime: number;
  startPrice: number;
  origPoints: DrawingPoint[];
  moved: boolean;
  cloneOnDrop: boolean;
}

const FLOAT_SWATCHES: Array<{ color: string; label: string }> = [
  { color: '#131722', label: '黑' },
  { color: '#2962FF', label: '蓝' },
  { color: '#F23645', label: '红' },
  { color: '#089981', label: '绿' },
  { color: '#787B86', label: '灰' },
];

const LINE_WIDTHS = [1, 2, 3] as const;

const LINE_STYLE_CYCLE: LineStyleType[] = ['solid', 'dashed', 'dotted'];

const RIGHT_PAD = 22;
const BAR_SPACING = 11;
const PRICE_FONT =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace';

function degreeFromColor(color: string): WaveDegree {
  if (color === WAVE_COLORS.intermediate) return 'intermediate';
  if (color === WAVE_COLORS.minor) return 'minor';
  return 'primary';
}

function waveToolFor(level: WaveDegree): 'wave_primary' | 'wave_intermediate' | 'wave_minor' {
  if (level === 'intermediate') return 'wave_intermediate';
  if (level === 'minor') return 'wave_minor';
  return 'wave_primary';
}

function draftWaveLabel(tool: ActiveTool, raw: string): { level: LayerLevel; color: string; label: string } {
  let label = raw.trim() || 'I';
  let level: LayerLevel =
    tool === 'wave_primary'
      ? 'primary'
      : tool === 'wave_intermediate'
        ? 'intermediate'
        : tool === 'wave_minor'
          ? 'minor'
          : 'unconfirmed';
  if (level === 'unconfirmed') {
    const parsed = parseWaveLabel(label);
    const degree = inferWaveLevelFromLabel(parsed.base || label);
    level = degree;
    label = composeWaveLabel(parsed.base || label, parsed.suffix || '?');
  }
  return { level, color: WAVE_COLORS[level], label };
}

function priceTargetStub(
  chart: { timeScale: () => { options: () => { barSpacing?: number } } },
  point: DrawingPoint,
  intervalSec: number
): DrawingPoint {
  const spacing = chart.timeScale().options().barSpacing || BAR_SPACING;
  const bars = 72 / Math.max(spacing, 4);
  return { time: point.time + bars * intervalSec, price: point.price };
}
const MIN_VISIBLE_BARS = 10;

type ScaleModeKey = 'normal' | 'percent' | 'indexed' | 'log';

interface PriceSpan {
  from: number;
  to: number;
}

interface FreePan {
  pStart: number;
  range: PriceSpan;
  base: number;
}

const DEFAULT_LOG = { logicalOffset: 4, coordOffset: 0.0001 };

function lwcScaleMode(mode: ScaleModeKey): PriceScaleMode {
  if (mode === 'log') return PriceScaleMode.Logarithmic;
  if (mode === 'percent') return PriceScaleMode.Percentage;
  if (mode === 'indexed') return PriceScaleMode.IndexedTo100;
  return PriceScaleMode.Normal;
}

function logFormulaFor(from: number, to: number) {
  const diff = Math.abs(to - from);
  if (diff >= 1 || diff < 1e-15) return DEFAULT_LOG;
  const digits = Math.ceil(Math.abs(Math.log10(diff)));
  const logicalOffset = DEFAULT_LOG.logicalOffset + digits;
  return { logicalOffset, coordOffset: 1 / 10 ** logicalOffset };
}

function priceToLog(price: number, formula: { logicalOffset: number; coordOffset: number }) {
  const magnitude = Math.abs(price);
  if (magnitude < 1e-15) return 0;
  const value = Math.log10(magnitude + formula.coordOffset) + formula.logicalOffset;
  return price < 0 ? -value : value;
}

function toPercentValue(price: number, base: number) {
  if (!Number.isFinite(base) || base === 0) return price;
  const result = (100 * (price - base)) / base;
  return base < 0 ? -result : result;
}

function toIndexedValue(price: number, base: number) {
  if (!Number.isFinite(base) || base === 0) return price;
  const result = (100 * (price - base)) / base + 100;
  return base < 0 ? -result : result;
}

function orderedSpan(from: number, to: number): PriceSpan | null {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
  return from < to ? { from, to } : { from: to, to: from };
}

function shiftPriceSpan(
  range: PriceSpan,
  pStart: number,
  pCurr: number,
  mode: ScaleModeKey,
  base: number
): PriceSpan | null {
  if (!Number.isFinite(pStart) || !Number.isFinite(pCurr)) return null;
  if (mode === 'log') {
    if (!(pStart > 0) || !(pCurr > 0) || !(range.from > 0) || !(range.to > 0)) return null;
    const ratio = pStart / pCurr;
    if (!Number.isFinite(ratio) || ratio <= 0) return null;
    const from = range.from * ratio;
    const to = range.to * ratio;
    if (!(from > 0) || !(to > 0)) return null;
    return orderedSpan(from, to);
  }
  const start =
    mode === 'percent' ? toPercentValue(pStart, base) : mode === 'indexed' ? toIndexedValue(pStart, base) : pStart;
  const curr =
    mode === 'percent' ? toPercentValue(pCurr, base) : mode === 'indexed' ? toIndexedValue(pCurr, base) : pCurr;
  const delta = start - curr;
  if (!Number.isFinite(delta)) return null;
  return orderedSpan(range.from + delta, range.to + delta);
}

function writeScaleRange(
  scale: { setVisibleRange: (range: PriceSpan) => void },
  mode: ScaleModeKey,
  span: PriceSpan
) {
  if (mode === 'log') {
    if (!(span.from > 0) || !(span.to > 0)) return;
    const formula = logFormulaFor(span.from, span.to);
    scale.setVisibleRange({
      from: priceToLog(span.from, formula),
      to: priceToLog(span.to, formula),
    });
    return;
  }
  scale.setVisibleRange(span);
}

function clampVisibleLogical(
  from: number,
  to: number,
  len: number
): { from: number; to: number } {
  if (len <= 0) return { from: 0, to: RIGHT_PAD };
  const maxTo = len + RIGHT_PAD;
  const minSpan = Math.min(MIN_VISIBLE_BARS, Math.max(len, 1));
  const maxSpan = Math.max(minSpan, maxTo);
  let span = to - from;
  if (!Number.isFinite(span) || span < minSpan) span = minSpan;
  if (span > maxSpan) span = maxSpan;
  const center = Number.isFinite(from + to) ? (from + to) / 2 : maxTo - span / 2;
  let nextFrom = center - span / 2;
  let nextTo = nextFrom + span;
  if (nextTo > maxTo) {
    nextTo = maxTo;
    nextFrom = nextTo - span;
  }
  if (nextFrom < 0) {
    nextFrom = 0;
    nextTo = Math.min(maxTo, nextFrom + span);
  }
  const overlap = Math.min(MIN_VISIBLE_BARS, len);
  const visible = Math.min(nextTo, len) - Math.max(nextFrom, 0);
  if (visible < overlap) {
    if (nextTo < overlap) {
      nextTo = Math.min(maxTo, Math.max(overlap, minSpan));
      nextFrom = Math.max(0, nextTo - span);
    } else {
      nextFrom = Math.max(0, len - overlap);
      nextTo = Math.min(maxTo, nextFrom + span);
    }
  }
  return { from: nextFrom, to: nextTo };
}

function homeLogical(len: number): { from: number; to: number } {
  return clampVisibleLogical(Math.max(0, len - 120), len + RIGHT_PAD, len);
}

function spanLogical(rangeKey: string, bars: Candle[]): { from: number; to: number } {
  const len = bars.length;
  if (len === 0) return { from: 0, to: RIGHT_PAD };
  if (rangeKey === 'YTD' || rangeKey === '5Y') {
    const start = quickRangeStart(rangeKey, bars[len - 1].time);
    let idx = 0;
    if (start != null) {
      const found = bars.findIndex((candle) => candle.time >= start);
      idx = found < 0 ? 0 : found;
    }
    return clampVisibleLogical(idx, len + RIGHT_PAD, len);
  }
  if (rangeKey === 'ALL') {
    return clampVisibleLogical(0, len + RIGHT_PAD, len);
  }
  const count = RANGE_BAR_COUNTS[rangeKey] ?? 120;
  const n = Math.min(count, len);
  return clampVisibleLogical(Math.max(0, len - n), len + RIGHT_PAD, len);
}

function formatUtc8Clock(date: Date): string {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60_000;
  const cst = new Date(utcMs + 8 * 3600_000);
  const hh = String(cst.getHours()).padStart(2, '0');
  const mm = String(cst.getMinutes()).padStart(2, '0');
  const ss = String(cst.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} (UTC+8)`;
}

function formatVenueLabel(symbol: SymbolKey, dataSource: string, symbolVenue?: string): string {
  if (isAshareCode(symbol)) return symbolVenue || 'A股';
  if (!dataSource) return symbol === 'BTCUSDT' ? 'Binance' : 'GC=F';
  if (dataSource.includes('binance')) return 'Binance';
  if (dataSource.includes('yahoo')) return 'COMEX · GC=F';
  return dataSource;
}

function formatLegendPrice(symbol: string, price: number): string {
  if (!Number.isFinite(price)) return '—';
  if (isAshareCode(symbol)) {
    return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return formatPrice(price);
}

const MULTI_POINT_COUNTS: Partial<Record<ActiveTool, number>> = {
  pattern_abcd: 4,
  pattern_triangle_abcd: 4,
  ew_correction: 4,
  ew_double_combo: 4,
  path_arrow: 4,
  polyline_shape: 4,
  pattern_xabcd: 5,
  pattern_cypher: 5,
  ew_impulse: 6,
  ew_triangle: 6,
  ew_triple_combo: 6,
  pattern_head_shoulders: 7,
  pattern_three_drives: 7,
};

const TWO_POINT_TOOLS = new Set<string>([
  'trendline',
  'ray',
  'info_line',
  'extended_line',
  'trend_angle',
  'regression_trend',
  'fib_retracement',
  'fib_time_zone',
  'fib_speed_fan',
  'fib_circles',
  'fib_spiral',
  'fib_speed_arcs',
  'gann_box',
  'gann_square_fixed',
  'gann_square',
  'gann_fan',
  'cycle_lines',
  'time_cycles',
  'sine_line',
  'forecast',
  'bars_pattern',
  'ghost_feed',
  'fixed_range_vp',
  'price_range',
  'date_range',
  'date_price_range',
  'ai_range',
  'arrow_marker',
  'arrow_line',
  'circle_shape',
  'curve_shape',
  'double_curve_shape',
  'rect_zone',
]);

function getActiveToolHint(tool: ActiveTool, waveSymbol: string, draftCount: number): string | null {
  const multiNeed = MULTI_POINT_COUNTS[tool];
  if (multiNeed) {
    return `多点形态/波浪 · 请点击第 ${draftCount + 1}/${multiNeed} 个锚点`;
  }
  switch (tool) {
    case 'select':
      return null;
    case 'eraser':
      return '橡皮擦模式 · 点击任意画线或波浪立即删除';
    case 'wave_primary':
      return `海蓝主浪 · 下一浪: ${waveSymbol} · 点击波峰/波谷连续递增`;
    case 'wave_intermediate':
      return `纯黑中浪 · 下一浪: ${waveSymbol} · 点击波峰/波谷连续递增`;
    case 'wave_minor':
      return `翠绿次浪 · 下一浪: ${waveSymbol} · 点击波峰/波谷连续递增`;
    case 'wave_unconfirmed':
      return `灰色推演浪 · 下一浪: ${waveSymbol} · 确认后可一键转正`;
    case 'trendline':
      return draftCount === 0 ? '趋势线 · 点击或拖拽起点' : '趋势线 · 点击第 2 个锚点完成';
    case 'ray':
      return draftCount === 0 ? '射线 · 点击起点' : '射线 · 点击第 2 个锚点确定方向';
    case 'info_line':
      return draftCount === 0 ? '信息线 · 点击起点' : '信息线 · 点击终点显示涨跌与距离';
    case 'extended_line':
      return draftCount === 0 ? '延长线 · 点击起点' : '延长线 · 点击第 2 个锚点';
    case 'trend_angle':
      return draftCount === 0 ? '趋势角度 · 点击起点' : '趋势角度 · 点击终点测量角度';
    case 'horizontal_line':
      return '水平线 · 点击盘面目标价位';
    case 'horizontal_ray':
      return '水平射线 · 点击起点向右延伸';
    case 'vertical_line':
      return '垂直线 · 点击目标时间位置';
    case 'cross_line':
      return '横线（十字线） · 点击目标交叉点';
    case 'channel':
      return `平行通道 · 请点击第 ${draftCount + 1}/3 个锚点`;
    case 'regression_trend':
      return draftCount === 0 ? '回归趋势 · 点击起点' : '回归趋势 · 点击终点';
    case 'flat_top_bottom':
      return `平顶/平底 · 请点击第 ${draftCount + 1}/3 个锚点`;
    case 'disjoint_channel':
      return `不相交通道 · 请点击第 ${draftCount + 1}/3 个锚点`;
    case 'pitchfork':
    case 'schiff_pitchfork':
    case 'modified_schiff_pitchfork':
    case 'inside_pitchfork':
      return `分叉线 · 请点击第 ${draftCount + 1}/3 个锚点`;
    case 'fib_retracement':
      return draftCount === 0 ? '斐波那契回撤 · 点击波段起点' : '斐波那契回撤 · 点击波段终点';
    case 'fib_extension':
      return `斐波那契趋势扩展 · 请点击第 ${draftCount + 1}/3 个锚点`;
    case 'fib_channel':
    case 'fib_trend_time':
    case 'fib_wedge':
    case 'pitchfan':
      return `斐波那契工具 · 请点击第 ${draftCount + 1}/3 个锚点`;
    case 'fib_time_zone':
    case 'fib_speed_fan':
    case 'fib_circles':
    case 'fib_spiral':
    case 'fib_speed_arcs':
    case 'gann_box':
    case 'gann_square_fixed':
    case 'gann_square':
    case 'gann_fan':
      return draftCount === 0 ? '点击第 1 个锚点' : '点击第 2 个锚点完成';
    case 'rect_zone':
      return draftCount === 0 ? '矩形区间 · 点击或拖拽起点' : '矩形区间 · 点击对角终点';
    case 'triangle_pattern':
      return `三角形态框 · 请点击第 ${draftCount + 1}/3 个顶点`;
    case 'brush':
      return '画笔工具 · 按住鼠标左键自由绘制';
    case 'text_note':
    case 'price_note':
    case 'table_note':
    case 'callout':
    case 'comment':
      return '注释工具 · 点击盘面位置输入文字';
    case 'pin_anchor':
    case 'price_label':
    case 'signpost':
    case 'flag_mark':
    case 'image_content':
    case 'tweet_post':
    case 'idea_content':
    case 'emoji_mark':
    case 'sticker_mark':
    case 'icon_mark':
      return '注释工具 · 点击盘面放置';
    case 'price_target':
      return '水平价格目标短线 · 点击盘面目标价位';
    case 'invalidation':
      return '砖红失效止损线 · 点击结构失效价位';
    case 'time_window':
      return '时间窗竖虚线 · 点击时间转折点';
    case 'ai_range':
      return draftCount === 0
        ? 'AI范围 · 点击范围起点'
        : 'AI范围 · 点击范围终点完成';
    case 'measure':
      return '价格/时间标尺 · 点击或拖拽测量涨跌幅与 K 线数';
    case 'zoom_box':
      return '框选放大 · 拖拽框选局部 K 线区域';
    default:
      return null;
  }
}

function WaveDegreeBar({
  activeTool,
  activeWaveSymbol,
  selected,
  fallbackColor,
  onSelectWavePreset,
  onUpdateDrawing,
  onCloneDrawing,
  onDeleteDrawing,
  onToggleDrawingsLocked,
  drawingsLocked,
}: {
  activeTool: ActiveTool;
  activeWaveSymbol: string;
  selected: ChartDrawing | null;
  fallbackColor: string;
  onSelectWavePreset: ChartWorkspaceProps['onSelectWavePreset'];
  onUpdateDrawing: ChartWorkspaceProps['onUpdateDrawing'];
  onCloneDrawing: ChartWorkspaceProps['onCloneDrawing'];
  onDeleteDrawing: ChartWorkspaceProps['onDeleteDrawing'];
  onToggleDrawingsLocked: () => void;
  drawingsLocked: boolean;
}) {
  const parsed = selected ? parseWaveLabel(selected.label_text) : null;
  const degree: WaveDegree = selected
    ? selected.layer_level === 'primary' ||
      selected.layer_level === 'intermediate' ||
      selected.layer_level === 'minor'
      ? selected.layer_level
      : inferWaveLevelFromLabel(parsed?.base || selected.label_text)
    : activeTool === 'wave_intermediate'
      ? 'intermediate'
      : activeTool === 'wave_minor'
        ? 'minor'
        : degreeFromColor(fallbackColor);
  const chips = WAVE_CHIPS[degree];
  const activeBase = parsed?.base || activeWaveSymbol;

  const chooseDegree = (level: WaveDegree) => {
    const nextBase = selected
      ? relocateWaveBase(parsed?.base || selected.label_text, level)
      : (WAVE_CHIPS[level] as readonly string[]).includes(activeWaveSymbol)
        ? activeWaveSymbol
        : WAVE_CHIPS[level][0];
    if (selected) {
      void onUpdateDrawing(selected.id, {
        layer_level: level,
        color: WAVE_COLORS[level],
        label_text: composeWaveLabel(nextBase, parsed?.suffix || ''),
      });
    }
    onSelectWavePreset(waveToolFor(level), nextBase);
  };

  const chooseChip = (sym: string) => {
    if (selected) {
      void onUpdateDrawing(selected.id, {
        layer_level: degree,
        color: WAVE_COLORS[degree],
        label_text: composeWaveLabel(sym, parsed?.suffix || ''),
      });
    }
    onSelectWavePreset(waveToolFor(degree), sym);
  };

  const chooseSuffix = (suffix: '' | '?' | 'or a' | 'or 1') => {
    if (!selected || !parsed) return;
    const level =
      selected.layer_level === 'primary' ||
      selected.layer_level === 'intermediate' ||
      selected.layer_level === 'minor'
        ? selected.layer_level
        : inferWaveLevelFromLabel(parsed.base);
    void onUpdateDrawing(selected.id, {
      layer_level: level,
      color: WAVE_COLORS[level],
      label_text: composeWaveLabel(parsed.base, suffix),
    });
  };

  const degrees: Array<{ key: WaveDegree; label: string }> = [
    { key: 'primary', label: '大' },
    { key: 'intermediate', label: '中' },
    { key: 'minor', label: '小' },
  ];

  return (
    <div className="tv-floating-bar tv-wave-bar" role="toolbar" aria-label="波浪级别">
      {degrees.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`tv-float-style-btn ${degree === item.key ? 'active' : ''}`}
          title={item.key === 'primary' ? '大级别' : item.key === 'intermediate' ? '中级别' : '小级别'}
          onClick={() => chooseDegree(item.key)}
        >
          <span className="tv-dot" style={{ background: WAVE_COLORS[item.key] }} />
          {item.label}
        </button>
      ))}
      <span className="tv-float-sep" />
      {chips.map((sym) => (
        <button
          key={sym}
          type="button"
          className={`tv-float-style-btn ${activeBase === sym ? 'active' : ''}`}
          style={{ color: WAVE_COLORS[degree], fontWeight: 700 }}
          onClick={() => chooseChip(sym)}
        >
          {sym}
        </button>
      ))}
      {selected && (
        <>
          <span className="tv-float-sep" />
          <button type="button" className={`tv-float-style-btn ${parsed?.suffix === '?' ? 'active' : ''}`} onClick={() => chooseSuffix('?')}>
            ?
          </button>
          <button type="button" className={`tv-float-style-btn ${parsed?.suffix === 'or a' ? 'active' : ''}`} onClick={() => chooseSuffix('or a')}>
            or a
          </button>
          <button type="button" className={`tv-float-style-btn ${parsed?.suffix === 'or 1' ? 'active' : ''}`} onClick={() => chooseSuffix('or 1')}>
            or 1
          </button>
          <button type="button" className="tv-float-style-btn" title="去掉问号和备选" onClick={() => chooseSuffix('')}>
            转正
          </button>
          <span className="tv-float-sep" />
          <button type="button" className="tv-float-icon-btn" title="克隆" onClick={() => void onCloneDrawing(selected)}>
            <Copy size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className={`tv-float-icon-btn ${drawingsLocked ? 'active' : ''}`}
            title={drawingsLocked ? '解锁绘图' : '锁定绘图'}
            onClick={onToggleDrawingsLocked}
          >
            <Lock size={14} strokeWidth={1.5} />
          </button>
          <button type="button" className="tv-float-icon-btn danger" title="删除" onClick={() => void onDeleteDrawing(selected.id)}>
            <Trash2 size={14} strokeWidth={1.5} />
          </button>
        </>
      )}
    </div>
  );
}

export const ChartWorkspace = forwardRef<ChartWorkspaceHandle, ChartWorkspaceProps>(
  function ChartWorkspace(props, ref) {
    const {
      symbol,
      symbolName,
      symbolVenue,
      timeframe,
      onChangeTimeframe,
      candleSeriesKey,
      homeToken,
      barStyle,
      cursorMode,
      indicators,
      appearance,
      onToggleIndicator,
      dataSource,
      candles,
      loading,
      error,
      onRetryLoad,
      drawings,
      selectedId,
      onSelectDrawing,
      drawingsLocked,
      onToggleDrawingsLocked,
      hideAllDrawings,
      stayInDrawingMode,
      activeTool,
      onSelectTool,
      magnetMode,
      activeWaveSymbol,
      pendingEmojiLabel,
      fibTargetLabel,
      invalidationPrefix,
      timeWindowColor,
      timeWindowNote,
      onCreateDrawing,
      onUpdateDrawing,
      onDeleteDrawing,
      onCloneDrawing,
      onPromoteWave,
      onSelectWavePreset,
      onAfterWavePlaced,
      onHoverCandleChange,
      onNeedOlderHistory,
      onZoomUndoChange,
    } = props;

    const cardRef = useRef<HTMLDivElement | null>(null);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const chartRef = useRef<IChartApi | null>(null);
    const seriesRef = useRef<MainSeries | null>(null);
    const seriesKindRef = useRef<MainSeriesKind>('Candlestick');
    const onNeedOlderRef = useRef(onNeedOlderHistory);
    onNeedOlderRef.current = onNeedOlderHistory;
    const olderGateRef = useRef(0);
    const prevBarCountRef = useRef(0);
    const pendingRangeRef = useRef<{ rangeKey: string; timeframe: Timeframe } | null>(null);
    const appliedSeriesKeyRef = useRef<string>('');
    const jumpRafRef = useRef<number>(0);
    const chartGestureRef = useRef<{ from: number; to: number } | null>(null);
    const suppressRangeClearRef = useRef(0);
    const clearQuickRangeRef = useRef<() => void>(() => {});

    // Overlay Indicator Series
    const volSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
    const ema20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const ema200SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const bollUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
    const bollMidRef = useRef<ISeriesApi<'Line'> | null>(null);
    const bollLowerRef = useRef<ISeriesApi<'Line'> | null>(null);

    const candlesRef = useRef<Candle[]>(candles);
    const drawingsRef = useRef<ChartDrawing[]>(drawings);
    const selectedIdRef = useRef<string | null>(selectedId);
    const lockedRef = useRef<boolean>(drawingsLocked);
    const hideAllRef = useRef<boolean>(hideAllDrawings);
    const stayModeRef = useRef<boolean>(stayInDrawingMode);
    const appearanceRef = useRef<ChartAppearanceSettings>(appearance);
    const hoveredIdRef = useRef<string | null>(null);
    const activeToolRef = useRef<ActiveTool>(activeTool);
    const cursorModeRef = useRef<CursorMode>(cursorMode);
    const timeframeRef = useRef<Timeframe>(timeframe);
    const symbolRef = useRef<SymbolKey>(symbol);
    const magnetModeRef = useRef<MagnetMode>(magnetMode);
    const waveSymbolRef = useRef<string>(activeWaveSymbol);
    const emojiLabelRef = useRef<string>(pendingEmojiLabel);
    const fibLabelRef = useRef<string>(fibTargetLabel);
    const invalidPrefixRef = useRef<string>(invalidationPrefix);
    const twColorRef = useRef<string>(timeWindowColor);
    const twNoteRef = useRef<string>(timeWindowNote);

    const applyLockedPriceSpanRef = useRef<
      (range: { from: number; to: number } | null) => void
    >(() => {});
    const draftPointsRef = useRef<DrawingPoint[]>([]);
    const dragCreateStartXYRef = useRef<{ x: number; y: number } | null>(null);
    const brushActiveRef = useRef<boolean>(false);
    const brushLastXYRef = useRef<{ x: number; y: number } | null>(null);
    const measureRef = useRef<MeasureOverlay | null>(null);
    const measureDraggingRef = useRef<boolean>(false);
    const zoomBoxRef = useRef<ZoomBoxOverlay | null>(null);
    const zoomUndoRef = useRef<{ from: number; to: number } | null>(null);
    const onZoomUndoChangeRef = useRef(onZoomUndoChange);
    onZoomUndoChangeRef.current = onZoomUndoChange;
    const previewRef = useRef<PreviewDrawing | null>(null);
    const dragStateRef = useRef<DragState | null>(null);
    const dragPreviewPointsRef = useRef<{
      id: string;
      points: DrawingPoint[];
      clone?: boolean;
    } | null>(null);
    const rafIdRef = useRef<number | null>(null);

    const [cursorStyle, setCursorStyle] = useState<string>('default');
    const [draftCount, setDraftCount] = useState<number>(0);
    const [hudPair, setHudPair] = useState<{ cur: Candle | null; prev: Candle | null }>({
      cur: null,
      prev: null,
    });
    const [activeRange, setActiveRange] = useState<string | null>(null);
    const [showJumpLatest, setShowJumpLatest] = useState<boolean>(false);
    const [priceScaleMode, setPriceScaleMode] = useState<ScaleModeKey>('normal');
    const [autoScaleOn, setAutoScaleOn] = useState<boolean>(true);
    const [invertScale, setInvertScale] = useState(false);
    const [lockPriceRatio, setLockPriceRatio] = useState(false);
    const [scaleMenu, setScaleMenu] = useState<{ x: number; y: number } | null>(null);
    const gearRef = useRef<HTMLButtonElement | null>(null);
    const autoScaleRef = useRef(true);
    const priceModeRef = useRef<ScaleModeKey>('normal');
    const invertScaleRef = useRef(false);
    const lockRatioRef = useRef(false);
    const lockPerBarRef = useRef<number | null>(null);
    const lockApplyingRef = useRef(false);
    const freePanRef = useRef<FreePan | null>(null);
    const priceAxisDragRef = useRef(false);
    const overlayFollowRafRef = useRef(0);
    const scaleApiRef = useRef({
      fitPrice: () => {},
      setMode: (_mode: ScaleModeKey) => {},
      toggleInvert: () => {},
    });
    autoScaleRef.current = autoScaleOn;
    priceModeRef.current = priceScaleMode;
    invertScaleRef.current = invertScale;
    lockRatioRef.current = lockPriceRatio;
    const [clockNow, setClockNow] = useState<Date>(() => new Date());
    const [lastTag, setLastTag] = useState<{
      y: number;
      left: number;
      price: string;
      countdown: string;
      up: boolean;
    } | null>(null);
    const placeLastTagRef = useRef<() => void>(() => {});
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
    const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
    const [editorPos, setEditorPos] = useState<{ x: number; y: number } | null>(null);
    const inlineEditRef = useRef<InlineEditState | null>(null);
    const commitInlineRef = useRef<() => void>(() => {});
    const cancelInlineRef = useRef<() => void>(() => {});
    const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
    const skipNextEnterRef = useRef(false);
    const composingRef = useRef(false);
    inlineEditRef.current = inlineEdit;

    candlesRef.current = candles;
    drawingsRef.current = drawings;
    selectedIdRef.current = selectedId;
    lockedRef.current = drawingsLocked;
    hideAllRef.current = hideAllDrawings;
    stayModeRef.current = stayInDrawingMode;
    appearanceRef.current = appearance;
    activeToolRef.current = activeTool;
    cursorModeRef.current = cursorMode;
    timeframeRef.current = timeframe;
    symbolRef.current = symbol;
    magnetModeRef.current = magnetMode;
    waveSymbolRef.current = activeWaveSymbol;
    emojiLabelRef.current = pendingEmojiLabel;
    fibLabelRef.current = fibTargetLabel;
    invalidPrefixRef.current = invalidationPrefix;
    twColorRef.current = timeWindowColor;
    twNoteRef.current = timeWindowNote;

    // Precompute indicator lookup maps for fast legend hover readout
    const indicatorData = useMemo(() => {
      const vol = indicators.volume ? computeVolumeBars(candles) : [];
      const ema20 = indicators.ema20 ? computeEMA(candles, 20) : [];
      const ema50 = indicators.ema50 ? computeEMA(candles, 50) : [];
      const ema200 = indicators.ema200 ? computeEMA(candles, 200) : [];
      const boll = indicators.boll
        ? computeBollinger(candles, 20, 2)
        : { upper: [], middle: [], lower: [] };

      return {
        vol,
        ema20,
        ema50,
        ema200,
        boll,
        ema20Map: new Map(ema20.map((p) => [p.time, p.value])),
        ema50Map: new Map(ema50.map((p) => [p.time, p.value])),
        ema200Map: new Map(ema200.map((p) => [p.time, p.value])),
        bollUpMap: new Map(boll.upper.map((p) => [p.time, p.value])),
        bollMidMap: new Map(boll.middle.map((p) => [p.time, p.value])),
        bollLowMap: new Map(boll.lower.map((p) => [p.time, p.value])),
      };
    }, [candles, indicators]);

    const selectedDrawing = useMemo(
      () => (selectedId ? drawings.find((d) => d.id === selectedId) ?? null : null),
      [drawings, selectedId]
    );

    useEffect(() => {
      const timer = window.setInterval(() => {
        setClockNow(new Date());
      }, 1000);
      return () => window.clearInterval(timer);
    }, []);

    placeLastTagRef.current = () => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      const bars = candlesRef.current;
      if (!chart || !series || bars.length === 0) {
        setLastTag((cur) => (cur === null ? cur : null));
        return;
      }
      const last = bars[bars.length - 1];
      const yRaw = series.priceToCoordinate(last.close);
      const { plotWidth, plotHeight } = getPaneBounds();
      if (yRaw === null || !Number.isFinite(yRaw) || yRaw < 0 || yRaw > plotHeight) {
        setLastTag((cur) => (cur === null ? cur : null));
        return;
      }
      const y = Math.round(yRaw * 2) / 2;
      const countdown = appearanceRef.current.showCountdown
        ? formatCountdownToBarClose(last.time, getTimeframeSeconds(timeframeRef.current), Date.now())
        : '';
      const prevClose = bars.length > 1 ? bars[bars.length - 2].close : last.open;
      const up = last.close >= prevClose;
      const price = formatPrice(last.close);
      const left = plotWidth;
      setLastTag((cur) =>
        cur && cur.y === y && cur.left === left && cur.price === price && cur.countdown === countdown && cur.up === up
          ? cur
          : { y, left, price, countdown, up }
      );
    };

    useEffect(() => {
      placeLastTagRef.current();
    }, [clockNow, candles]);

    const getIdleCursor = useCallback((tool: ActiveTool, cMode: CursorMode) => {
      if (tool === 'select') {
        if (cMode === 'dot') return 'cell';
        if (cMode === 'arrow' || cMode === 'magic') return 'default';
        return 'crosshair';
      }
      if (tool === 'eraser') return 'pointer';
      if (tool === 'zoom_box') return 'zoom-in';
      if (ANNOTATION_TOOLS.has(tool)) return 'text';
      return 'crosshair';
    }, []);

    useEffect(() => {
      draftPointsRef.current = [];
      setDraftCount(0);
      dragCreateStartXYRef.current = null;
      brushActiveRef.current = false;
      measureDraggingRef.current = false;
      zoomBoxRef.current = null;
      previewRef.current = null;
      if (activeTool !== 'measure') {
        measureRef.current = null;
      }
      setCursorStyle(getIdleCursor(activeTool, cursorMode));
    }, [activeTool, cursorMode, getIdleCursor]);

    const getPaneBounds = useCallback(() => {
      const chart = chartRef.current;
      const mount = mountRef.current;
      if (!chart || !mount) return { plotWidth: 0, plotHeight: 0, width: 0, height: 0 };
      const rect = mount.getBoundingClientRect();
      const pane = chart.paneSize(0);
      return {
        plotWidth: pane.width > 0 ? pane.width : Math.max(0, rect.width - 70),
        plotHeight: pane.height > 0 ? pane.height : Math.max(0, rect.height - 28),
        width: rect.width,
        height: rect.height,
      };
    }, []);

    const renderOverlayNow = useCallback(() => {
      const canvas = overlayCanvasRef.current;
      const chart = chartRef.current;
      const series = seriesRef.current;
      if (!canvas || !chart || !series) return;

      const { plotWidth, plotHeight, width, height } = getPaneBounds();
      if (width <= 0 || height <= 0) return;

      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const bars = candlesRef.current;
      if (bars.length > 0) {
        const intervalSec = getTimeframeSeconds(timeframeRef.current);
        const mapper = createCoordMapper(chart, series, bars, intervalSec);

        const dragOverride = dragPreviewPointsRef.current;
        let effectiveDrawings = drawingsRef.current;
        if (dragOverride?.clone) {
          const src = drawingsRef.current.find((d) => d.id === dragOverride.id);
          if (src) {
            effectiveDrawings = [
              ...drawingsRef.current,
              { ...src, id: `${src.id}__clonepreview`, points: dragOverride.points },
            ];
          }
        } else if (dragOverride) {
          effectiveDrawings = drawingsRef.current.map((d) =>
            d.id === dragOverride.id ? { ...d, points: dragOverride.points } : d
          );
        }

        renderDrawingsToCanvas(ctx, effectiveDrawings, mapper, {
          plotWidth,
          plotHeight,
          selectedId: selectedIdRef.current,
          hoveredId: hoveredIdRef.current,
          hideAllDrawings: hideAllRef.current,
          editingTextId: inlineEditRef.current?.kind === 'text' ? inlineEditRef.current.drawing?.id ?? null : null,
          preview: previewRef.current,
          measure: measureRef.current,
          zoomBox: zoomBoxRef.current,
          candles: candlesRef.current,
          watermark: appearanceRef.current.showWatermark
            ? {
                title: `${symbolRef.current} · ${formatTimeframeLabel(timeframeRef.current)}`,
                subtitle: 'WAVE CHART LAB · SUPERCHARTS',
              }
            : undefined,
        });
      }

      ctx.restore();
      placeLastTagRef.current();
    }, [getPaneBounds]);

    const scheduleRender = useCallback(() => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        renderOverlayNow();
      });
    }, [renderOverlayNow]);

    useEffect(() => {
      scheduleRender();
    }, [drawings, selectedId, activeTool, hideAllDrawings, scheduleRender]);

    const finishNonWaveTool = useCallback(() => {
      if (!stayModeRef.current) {
        onSelectTool('select');
      }
    }, [onSelectTool]);

    // Mount lightweight-charts v5 + Indicator Series
    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      const chart = createChart(mount, {
        width: mount.clientWidth,
        height: mount.clientHeight,
        layout: {
          background: { type: ColorType.Solid, color: TV_COLORS.bg },
          textColor: TV_COLORS.textPrimary,
          fontSize: 12,
          fontFamily: PRICE_FONT,
          attributionLogo: false,
        },
        grid: {
          vertLines: { color: TV_COLORS.grid },
          horzLines: { color: TV_COLORS.grid },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: {
            color: TV_COLORS.textSecondary,
            width: 1,
            style: 2,
            labelBackgroundColor: TV_COLORS.textPrimary,
          },
          horzLine: {
            color: TV_COLORS.textSecondary,
            width: 1,
            style: 2,
            labelBackgroundColor: TV_COLORS.textPrimary,
          },
        },
        rightPriceScale: {
          borderColor: TV_COLORS.border,
          scaleMargins: { top: 0.08, bottom: 0.08 },
        },
        timeScale: {
          borderColor: TV_COLORS.border,
          rightOffset: RIGHT_PAD,
          barSpacing: BAR_SPACING,
          minBarSpacing: 2.5,
          timeVisible: true,
          secondsVisible: false,
        },
        handleScroll: {
          mouseWheel: false,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true,
        },
        handleScale: {
          axisPressedMouseMove: { time: true, price: true },
          axisDoubleClickReset: { time: true, price: true },
          mouseWheel: false,
          pinch: true,
        },
      });

      // Volume Histogram on bottom 18%
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });

      // Overlay Line Indicators
      const ema20 = chart.addSeries(LineSeries, {
        color: '#2962FF',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const ema50 = chart.addSeries(LineSeries, {
        color: '#F59E0B',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const ema200 = chart.addSeries(LineSeries, {
        color: '#8B5CF6',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const bollUpper = chart.addSeries(LineSeries, {
        color: 'rgba(2, 132, 199, 0.72)',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const bollMid = chart.addSeries(LineSeries, {
        color: 'rgba(245, 158, 11, 0.75)',
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const bollLower = chart.addSeries(LineSeries, {
        color: 'rgba(2, 132, 199, 0.72)',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

      // Main K-line Series
      const series = chart.addSeries(CandlestickSeries, {
        upColor: TV_COLORS.up,
        downColor: TV_COLORS.down,
        borderUpColor: TV_COLORS.up,
        borderDownColor: TV_COLORS.down,
        wickUpColor: TV_COLORS.up,
        wickDownColor: TV_COLORS.down,
        lastValueVisible: false,
        priceLineVisible: false,
      });

      chartRef.current = chart;
      seriesRef.current = series;
      seriesKindRef.current = 'Candlestick';
      volSeriesRef.current = volSeries;
      ema20SeriesRef.current = ema20;
      ema50SeriesRef.current = ema50;
      ema200SeriesRef.current = ema200;
      bollUpperRef.current = bollUpper;
      bollMidRef.current = bollMid;
      bollLowerRef.current = bollLower;

      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        scheduleRender();
        applyLockedPriceSpanRef.current(range);
        const len = candlesRef.current.length;
        const show = Boolean(range && len > 0 && Number(range.to) < len - 1.25);
        setShowJumpLatest((prev) => (prev === show ? prev : show));
        if (range && len > 0 && suppressRangeClearRef.current === 0) {
          const clamped = clampVisibleLogical(Number(range.from), Number(range.to), len);
          if (
            Math.abs(clamped.from - Number(range.from)) > 0.75 ||
            Math.abs(clamped.to - Number(range.to)) > 0.75
          ) {
            suppressRangeClearRef.current += 1;
            chart.timeScale().setVisibleLogicalRange(clamped);
            suppressRangeClearRef.current -= 1;
          }
        }
        if (range && range.from < 6) {
          const now = Date.now();
          if (now - olderGateRef.current > 700) {
            olderGateRef.current = now;
            onNeedOlderRef.current?.();
          }
        }
      });

      chart.subscribeCrosshairMove((param) => {
        const bars = candlesRef.current;
        if (bars.length === 0) return;

        if (!param.time) {
          const cur = bars[bars.length - 1] ?? null;
          const prev = bars.length > 1 ? bars[bars.length - 2] : null;
          setHudPair({ cur, prev });
          onHoverCandleChange(cur, prev);
        } else {
          const t = Number(param.time);
          const idx = bars.findIndex((c) => c.time === t);
          if (idx >= 0) {
            const cur = bars[idx];
            const prev = idx > 0 ? bars[idx - 1] : null;
            setHudPair({ cur, prev });
            onHoverCandleChange(cur, prev);
          }
        }
        scheduleRender();
      });

      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            chart.applyOptions({ width, height });
            scheduleRender();
          }
        }
      });
      observer.observe(mount);

      return () => {
        observer.disconnect();
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        chart.remove();
        chartRef.current = null;
        seriesRef.current = null;
        volSeriesRef.current = null;
        ema20SeriesRef.current = null;
        ema50SeriesRef.current = null;
        ema200SeriesRef.current = null;
        bollUpperRef.current = null;
        bollMidRef.current = null;
        bollLowerRef.current = null;
      };
    }, [onHoverCandleChange, scheduleRender]);

    // Sync Indicator Series Data
    useEffect(() => {
      volSeriesRef.current?.setData(
        indicatorData.vol.map((v) => ({
          time: v.time as UTCTimestamp,
          value: v.value,
          color: v.color,
        }))
      );
      ema20SeriesRef.current?.setData(
        indicatorData.ema20.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
      ema50SeriesRef.current?.setData(
        indicatorData.ema50.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
      ema200SeriesRef.current?.setData(
        indicatorData.ema200.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
      bollUpperRef.current?.setData(
        indicatorData.boll.upper.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
      bollMidRef.current?.setData(
        indicatorData.boll.middle.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
      bollLowerRef.current?.setData(
        indicatorData.boll.lower.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );

      // Adjust main price scale bottom margin cleanly based on whether Volume is on
      chartRef.current?.priceScale('right').applyOptions({
        scaleMargins: {
          top: timeframe === '1M' ? 0.12 : 0.08,
          bottom: indicators.volume ? 0.2 : 0.08,
        },
      });
    }, [indicatorData, indicators.volume, timeframe]);

    // Sync right price scale mode. Dragging the axis updates autoScaleOn in the same gesture,
    // so this effect does not write `true` back over a free scale.
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const scale = chart.priceScale('right');
      if (priceScaleMode === 'log' && scale.options().mode !== PriceScaleMode.Logarithmic) {
        const range = scale.getVisibleRange();
        if (range && !(Math.min(range.from, range.to) > 0)) {
          const mid = Math.max(candlesRef.current.at(-1)?.close ?? 1, 1e-6);
          scale.setVisibleRange({ from: mid * 0.5, to: mid * 2 });
        }
      }
      scale.applyOptions({
        mode: lwcScaleMode(priceScaleMode),
        autoScale: autoScaleOn,
        invertScale,
      });
      if (!autoScaleOn && (priceScaleMode === 'percent' || priceScaleMode === 'indexed')) {
        scale.setAutoScale(false);
      }
      requestAnimationFrame(() => {
        scheduleRender();
        requestAnimationFrame(() => scheduleRender());
      });
    }, [priceScaleMode, autoScaleOn, invertScale, scheduleRender]);

    // Sync appearance settings (grid visibility, candle up/down colors, watermark)
    useEffect(() => {
      const chart = chartRef.current;
      const curSeries = seriesRef.current;
      if (!chart || !curSeries) return;

      chart.applyOptions({
        grid: {
          vertLines: { visible: appearance.showGrid, color: TV_COLORS.grid },
          horzLines: { visible: appearance.showGrid, color: TV_COLORS.grid },
        },
      });

      if (seriesKindRef.current === 'Bar') {
        (curSeries as ISeriesApi<'Bar'>).applyOptions({
          upColor: appearance.upColor,
          downColor: appearance.downColor,
        });
      } else if (seriesKindRef.current === 'Line') {
        (curSeries as ISeriesApi<'Line'>).applyOptions({
          color: '#131722',
          lineWidth: 2,
        });
      } else {
        (curSeries as ISeriesApi<'Candlestick'>).applyOptions({
          upColor: barStyle === 'hollow' ? 'rgba(0,0,0,0)' : appearance.upColor,
          downColor: appearance.downColor,
          borderUpColor: appearance.upColor,
          borderDownColor: appearance.downColor,
          wickUpColor: appearance.upColor,
          wickDownColor: appearance.downColor,
        });
      }
      scheduleRender();
    }, [appearance, barStyle, scheduleRender]);

    // Sync cursorMode crosshair lines
    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const showVert = cursorMode === 'crosshair' || cursorMode === 'vertical';
      const showHorz = cursorMode === 'crosshair' || cursorMode === 'horizontal';
      chart.applyOptions({
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: { visible: showVert, labelVisible: showVert },
          horzLine: { visible: showHorz, labelVisible: showHorz },
        },
      });
    }, [cursorMode]);

    // Switch K-line bar style cleanly (candles / hollow / bars)
    useEffect(() => {
      const chart = chartRef.current;
      const curSeries = seriesRef.current;
      if (!chart || !curSeries) return;

      const wantKind: MainSeriesKind =
        barStyle === 'bars' ? 'Bar' : barStyle === 'line' ? 'Line' : 'Candlestick';
      if (seriesKindRef.current !== wantKind) {
        const range = chart.timeScale().getVisibleLogicalRange();
        chart.removeSeries(curSeries);

        const nextSeries: MainSeries =
          wantKind === 'Bar'
            ? chart.addSeries(BarSeries, {
                upColor: TV_COLORS.up,
                downColor: TV_COLORS.down,
                thinBars: false,
                lastValueVisible: false,
                priceLineVisible: false,
              })
            : wantKind === 'Line'
              ? chart.addSeries(LineSeries, {
                  color: '#131722',
                  lineWidth: 2,
                  crosshairMarkerVisible: true,
                  priceLineVisible: false,
                  lastValueVisible: false,
                })
              : chart.addSeries(CandlestickSeries, {
                  upColor: barStyle === 'hollow' ? 'rgba(0,0,0,0)' : TV_COLORS.up,
                  downColor: TV_COLORS.down,
                  borderUpColor: TV_COLORS.up,
                  borderDownColor: TV_COLORS.down,
                  wickUpColor: TV_COLORS.up,
                  wickDownColor: TV_COLORS.down,
                  lastValueVisible: false,
                  priceLineVisible: false,
                });

        seriesRef.current = nextSeries;
        seriesKindRef.current = wantKind;
        applyMainSeriesData(nextSeries, wantKind, candlesRef.current);
        if (range) {
          chart.timeScale().setVisibleLogicalRange(range);
        }
        requestAnimationFrame(() => scheduleRender());
      } else if (wantKind === 'Candlestick') {
        (curSeries as ISeriesApi<'Candlestick'>).applyOptions({
          upColor: barStyle === 'hollow' ? 'rgba(0,0,0,0)' : TV_COLORS.up,
          downColor: TV_COLORS.down,
          borderUpColor: TV_COLORS.up,
          borderDownColor: TV_COLORS.down,
          wickUpColor: TV_COLORS.up,
          wickDownColor: TV_COLORS.down,
        });
      }
    }, [barStyle, scheduleRender]);

    const seenHomeTokenRef = useRef(homeToken);
    useEffect(() => {
      if (seenHomeTokenRef.current === homeToken) return;
      seenHomeTokenRef.current = homeToken;
      pendingRangeRef.current = null;
      setActiveRange(null);
    }, [homeToken]);

    // Sync candle data. Viewport resets only after the fetched series for this symbol/timeframe lands.
    useEffect(() => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      if (!chart || !series) return;
      if (!candleSeriesKey.startsWith(`${symbol}:${timeframe}:`)) return;

      if (candles.length === 0) {
        applyMainSeriesData(series, seriesKindRef.current, []);
        prevBarCountRef.current = 0;
        setHudPair({ cur: null, prev: null });
        onHoverCandleChange(null, null);
        scheduleRender();
        return;
      }

      const prevCount = prevBarCountRef.current;
      const logicalBefore = chart.timeScale().getVisibleLogicalRange();
      const timeBefore = chart.timeScale().getVisibleRange();
      const seriesChanged = appliedSeriesKeyRef.current !== candleSeriesKey;
      suppressRangeClearRef.current += 1;
      try {
      applyMainSeriesData(series, seriesKindRef.current, candles);
      if (isAshareCode(symbol)) {
        series.applyOptions({ priceFormat: { type: 'price', precision: 2, minMove: 0.01 } });
      }
      chart.applyOptions({
        timeScale: { secondsVisible: timeframe === '1m' },
      });

      const cur = candles[candles.length - 1];
      const prev = candles.length > 1 ? candles[candles.length - 2] : null;
      setHudPair({ cur, prev });
      onHoverCandleChange(cur, prev);

      if (seriesChanged) {
        appliedSeriesKeyRef.current = candleSeriesKey;
        const pending = pendingRangeRef.current;
        setAutoScaleOn(true);
        chart.priceScale('right').applyOptions({ autoScale: true });
        chart.timeScale().applyOptions({ rightOffset: RIGHT_PAD });
        if (pending && pending.timeframe === timeframe) {
          chart.timeScale().setVisibleLogicalRange(spanLogical(pending.rangeKey, candles));
        } else {
          pendingRangeRef.current = null;
          setActiveRange(null);
          chart.timeScale().setVisibleLogicalRange(homeLogical(candles.length));
        }
      } else if (logicalBefore && prevCount > 0) {
        const span = logicalBefore.to - logicalBefore.from;
        const following = logicalBefore.to >= prevCount - 1.5;
        if (following) {
          const rightPad = logicalBefore.to - (prevCount - 1);
          const next = clampVisibleLogical(
            candles.length - 1 + rightPad - span,
            candles.length - 1 + rightPad,
            candles.length
          );
          chart.timeScale().setVisibleLogicalRange(next);
        } else if (timeBefore) {
          chart.timeScale().setVisibleRange(timeBefore);
        }
      }
      prevBarCountRef.current = candles.length;
      } finally {
        suppressRangeClearRef.current -= 1;
      }

      requestAnimationFrame(() => scheduleRender());
    }, [candleSeriesKey, candles, symbol, timeframe, onHoverCandleChange, scheduleRender]);

    const handleResetZoom = useCallback(() => {
      const chart = chartRef.current;
      const bars = candlesRef.current;
      if (!chart || bars.length === 0) return;
      pendingRangeRef.current = null;
      setActiveRange(null);
      setAutoScaleOn(true);
      chart.priceScale('right').applyOptions({ autoScale: true });
      suppressRangeClearRef.current += 1;
      try {
        chart.timeScale().applyOptions({ rightOffset: RIGHT_PAD });
        chart.timeScale().setVisibleLogicalRange(homeLogical(bars.length));
      } finally {
        suppressRangeClearRef.current -= 1;
      }
      scheduleRender();
    }, [scheduleRender]);

    const handleZoomStep = useCallback(
      (factor: number) => {
        const chart = chartRef.current;
        const len = candlesRef.current.length;
        if (!chart || len === 0) return;
        const range = chart.timeScale().getVisibleLogicalRange();
        if (!range) return;
        clearQuickRangeRef.current();
        const span = range.to - range.from;
        const nextSpan = span * factor;
        const delta = (nextSpan - span) / 2;
        chart.timeScale().setVisibleLogicalRange(
          clampVisibleLogical(range.from - delta, range.to + delta, len)
        );
        scheduleRender();
      },
      [scheduleRender]
    );

    const handlePanStep = useCallback(
      (barsDelta: number) => {
        const chart = chartRef.current;
        const len = candlesRef.current.length;
        if (!chart || len === 0) return;
        const range = chart.timeScale().getVisibleLogicalRange();
        if (!range) return;
        clearQuickRangeRef.current();
        chart.timeScale().setVisibleLogicalRange(
          clampVisibleLogical(range.from + barsDelta, range.to + barsDelta, len)
        );
        scheduleRender();
      },
      [scheduleRender]
    );

    const applyQuickRange = useCallback((rangeKey: string) => {
      const chart = chartRef.current;
      const bars = candlesRef.current;
      if (!chart || bars.length === 0) return;
      setAutoScaleOn(true);
      suppressRangeClearRef.current += 1;
      try {
        chart.priceScale('right').applyOptions({ autoScale: true });
        chart.timeScale().applyOptions({ rightOffset: RIGHT_PAD });
        chart.timeScale().setVisibleLogicalRange(spanLogical(rangeKey, bars));
      } finally {
        suppressRangeClearRef.current -= 1;
      }
      scheduleRender();
    }, [scheduleRender]);

    const scrollToLatest = useCallback(() => {
      const chart = chartRef.current;
      const len = candlesRef.current.length;
      if (!chart || len === 0) return;
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      const span = Math.max(MIN_VISIBLE_BARS, Number(range.to) - Number(range.from));
      const target = clampVisibleLogical(len + RIGHT_PAD - span, len + RIGHT_PAD, len);
      const startFrom = Number(range.from);
      const startTo = Number(range.to);
      const t0 = performance.now();
      if (jumpRafRef.current) cancelAnimationFrame(jumpRafRef.current);
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / 280);
        const eased = 1 - (1 - t) * (1 - t) * (1 - t);
        suppressRangeClearRef.current += 1;
        try {
          chart.timeScale().setVisibleLogicalRange({
            from: startFrom + (target.from - startFrom) * eased,
            to: startTo + (target.to - startTo) * eased,
          });
        } finally {
          suppressRangeClearRef.current -= 1;
        }
        if (t < 1) jumpRafRef.current = requestAnimationFrame(step);
        else {
          jumpRafRef.current = 0;
          scheduleRender();
        }
      };
      jumpRafRef.current = requestAnimationFrame(step);
    }, [scheduleRender]);

    const handleSelectQuickRange = useCallback(
      (rangeKey: string) => {
        const nextTf = RANGE_TIMEFRAME[rangeKey];
        if (!nextTf) return;
        pendingRangeRef.current = { rangeKey, timeframe: nextTf };
        setActiveRange(rangeKey);
        const ready =
          nextTf === timeframeRef.current &&
          candleSeriesKey.startsWith(`${symbol}:${nextTf}:`);
        if (!ready) {
          if (nextTf !== timeframeRef.current) onChangeTimeframe(nextTf);
          return;
        }
        applyQuickRange(rangeKey);
      },
      [applyQuickRange, candleSeriesKey, onChangeTimeframe, symbol]
    );

    clearQuickRangeRef.current = () => {
      pendingRangeRef.current = null;
      setActiveRange((current) => (current === null ? current : null));
    };

    useEffect(() => {
      const handleGlobalDown = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null;
        if (
          target?.closest('.context-menu') ||
          target?.closest('.inline-editor-popover') ||
          target?.closest('.tv-floating-bar') ||
          target?.closest('.tv-ind-legend') ||
          target?.closest('.tv-tool-hint') ||
          target?.closest('.tv-nav-controls') ||
          target?.closest('.tv-buysell-row') ||
          target?.closest('.tv-scale-menu') ||
          target?.closest('.tv-scale-gear')
        ) {
          return;
        }
        setContextMenu(null);
        setScaleMenu(null);
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          draftPointsRef.current = [];
          setDraftCount(0);
          dragCreateStartXYRef.current = null;
          brushActiveRef.current = false;
          measureRef.current = null;
          measureDraggingRef.current = false;
          zoomBoxRef.current = null;
          previewRef.current = null;
          setContextMenu(null);
          cancelInlineRef.current();
          scheduleRender();
        }
      };
      window.addEventListener('mousedown', handleGlobalDown);
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('mousedown', handleGlobalDown);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [scheduleRender]);

    const buildPreview = useCallback((x: number, y: number): PreviewDrawing | null => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      const bars = candlesRef.current;
      const tool = activeToolRef.current;
      if (
        !chart ||
        !series ||
        bars.length === 0 ||
        tool === 'select' ||
        tool === 'eraser' ||
        tool === 'measure' ||
        tool === 'zoom_box'
      ) {
        return null;
      }

      const intervalSec = getTimeframeSeconds(timeframeRef.current);
      const mapper = createCoordMapper(chart, series, bars, intervalSec);
      const isWave = tool.startsWith('wave_');
      const snapped = mapper.snapPointer(x, y, {
        magnetMode: magnetModeRef.current,
        preferHighLow: isWave,
      });
      if (!snapped) return null;

      if (isWave) {
        const drafted = draftWaveLabel(tool, waveSymbolRef.current || 'I');
        return {
          tool_type: 'wave_label',
          layer_level: drafted.level,
          color: drafted.color,
          line_style: 'solid',
          label_text: drafted.label,
          points: [snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (
        tool === 'trendline' ||
        tool === 'ray' ||
        tool === 'info_line' ||
        tool === 'extended_line' ||
        tool === 'trend_angle' ||
        tool === 'regression_trend'
      ) {
        return {
          tool_type: tool,
          layer_level: 'auxiliary',
          color: '#2962FF',
          line_style: 'solid',
          label_text: '',
          points: [...draftPointsRef.current, snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (
        tool === 'horizontal_line' ||
        tool === 'horizontal_ray' ||
        tool === 'vertical_line' ||
        tool === 'cross_line'
      ) {
        return {
          tool_type: tool,
          layer_level: 'auxiliary',
          color: '#2962FF',
          line_style: 'solid',
          label_text: '',
          points: [snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (
        tool === 'channel' ||
        tool === 'flat_top_bottom' ||
        tool === 'disjoint_channel' ||
        tool === 'pitchfork' ||
        tool === 'schiff_pitchfork' ||
        tool === 'modified_schiff_pitchfork' ||
        tool === 'inside_pitchfork'
      ) {
        return {
          tool_type: tool,
          layer_level: 'auxiliary',
          color: '#2962FF',
          line_style: 'solid',
          label_text: '',
          points: [...draftPointsRef.current, snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (
        tool === 'fib_retracement' ||
        tool === 'fib_extension' ||
        tool === 'fib_channel' ||
        tool === 'fib_time_zone' ||
        tool === 'fib_speed_fan' ||
        tool === 'fib_trend_time' ||
        tool === 'fib_circles' ||
        tool === 'fib_spiral' ||
        tool === 'fib_speed_arcs' ||
        tool === 'fib_wedge' ||
        tool === 'pitchfan' ||
        tool === 'gann_box' ||
        tool === 'gann_square_fixed' ||
        tool === 'gann_square' ||
        tool === 'gann_fan'
      ) {
        return {
          tool_type: tool,
          layer_level: 'auxiliary',
          color: '#787B86',
          line_style: 'solid',
          label_text: '',
          points: [...draftPointsRef.current, snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (
        MULTI_POINT_COUNTS[tool] ||
        tool === 'cycle_lines' ||
        tool === 'time_cycles' ||
        tool === 'sine_line' ||
        tool === 'forecast' ||
        tool === 'bars_pattern' ||
        tool === 'ghost_feed' ||
        tool === 'projection' ||
        tool === 'anchored_vwap' ||
        tool === 'fixed_range_vp' ||
        tool === 'anchored_vp' ||
        tool === 'price_range' ||
        tool === 'date_range' ||
        tool === 'date_price_range' ||
        tool === 'ai_range'
      ) {
        return {
          tool_type: tool as ChartDrawing['tool_type'],
          layer_level: 'auxiliary',
          color: '#2962FF',
          line_style: 'solid',
          label_text: tool === 'ai_range' ? 'AI范围' : '',
          points: [...draftPointsRef.current, snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (tool === 'rect_zone' || tool === 'triangle_pattern') {
        return {
          tool_type: tool,
          layer_level: 'auxiliary',
          color: WAVE_COLORS.primary,
          line_style: 'solid',
          label_text: '',
          points: [...draftPointsRef.current, snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (tool === 'brush' || tool === 'highlighter') {
        if (draftPointsRef.current.length === 0) return null;
        return {
          tool_type: tool,
          layer_level: 'auxiliary',
          color: tool === 'highlighter' ? '#F59E0B' : WAVE_COLORS.primary,
          line_style: 'solid',
          label_text: '',
          points: [...draftPointsRef.current, snapped.point],
        };
      }

      if (ANNOTATION_TOOLS.has(tool)) {
        const preset = ANNOTATION_DEFAULTS[tool];
        const isEmojiTool =
          tool === 'emoji_mark' || tool === 'sticker_mark' || tool === 'icon_mark';
        return {
          tool_type: tool as ChartDrawing['tool_type'],
          layer_level: 'auxiliary',
          color: preset?.color ?? TV_COLORS.textPrimary,
          line_style: 'solid',
          label_text: isEmojiTool
            ? emojiLabelRef.current || preset?.label || '😀'
            : preset?.label || 'T',
          points: [snapped.point],
        };
      }

      if (tool === 'price_target') {
        const p1 = snapped.point;
        const p2 = priceTargetStub(chart, p1, intervalSec);
        return {
          tool_type: 'price_target',
          layer_level: 'auxiliary',
          color: degreeFromColor(twColorRef.current),
          line_style: 'solid',
          label_text: fibLabelRef.current,
          points: [p1, p2],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (tool === 'invalidation') {
        return {
          tool_type: 'invalidation',
          layer_level: 'auxiliary',
          color: WAVE_COLORS.invalidation,
          line_style: 'dashed',
          label_text: invalidPrefixRef.current || '止损/失效',
          points: [snapped.point],
          snapReticle: { x: snapped.x, y: snapped.y, snapped: snapped.snapped },
        };
      }

      if (tool === 'time_window') {
        return {
          tool_type: 'time_window',
          layer_level: 'auxiliary',
          color: twColorRef.current,
          line_style: 'dashed',
          label_text: twNoteRef.current,
          points: [snapped.point],
        };
      }

      return null;
    }, []);

    // Capture-phase pointer handling
    useEffect(() => {
      const card = cardRef.current;
      if (!card) return;

      const getLocalXY = (e: MouseEvent) => {
        const rect = card.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
      };

      const handleMouseDownCapture = (e: MouseEvent) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (
          target?.closest('.context-menu') ||
          target?.closest('.inline-text-editor') ||
          target?.closest('.inline-editor-popover') ||
          target?.closest('.tv-floating-bar') ||
          target?.closest('.tv-ind-legend') ||
          target?.closest('.tv-tool-hint') ||
          target?.closest('.tv-nav-controls') ||
          target?.closest('.tv-buysell-row')
        ) {
          return;
        }

        if (inlineEditRef.current) {
          e.preventDefault();
          e.stopPropagation();
          commitInlineRef.current();
          return;
        }

        const chart = chartRef.current;
        const series = seriesRef.current;
        const bars = candlesRef.current;
        if (!chart || !series || bars.length === 0) return;

        const { x, y } = getLocalXY(e);
        const { plotWidth, plotHeight, width } = getPaneBounds();
        if (x > plotWidth && x <= width + 8 && y >= 0 && y <= plotHeight) {
          chart.priceScale('right').setAutoScale(false);
          autoScaleRef.current = false;
          setAutoScaleOn(false);
          priceAxisDragRef.current = true;
          if (overlayFollowRafRef.current === 0) {
            const follow = () => {
              scheduleRender();
              overlayFollowRafRef.current = requestAnimationFrame(follow);
            };
            overlayFollowRafRef.current = requestAnimationFrame(follow);
          }
          return;
        }
        if (x < 0 || y < 0 || x > plotWidth || y > plotHeight) {
          return;
        }

        setContextMenu(null);

        const intervalSec = getTimeframeSeconds(timeframeRef.current);
        const mapper = createCoordMapper(chart, series, bars, intervalSec);
        const tool = activeToolRef.current;

        // Eraser tool
        if (tool === 'eraser') {
          if (hideAllRef.current) return;
          const hit = hitTestDrawings(
            drawingsRef.current,
            mapper,
            x,
            y,
            plotWidth,
            plotHeight,
            selectedIdRef.current
          );
          if (hit) {
            e.stopPropagation();
            e.preventDefault();
            void onDeleteDrawing(hit.drawing.id);
          }
          return;
        }

        // Select / Drag tool
        if (tool === 'select') {
          if (hideAllRef.current) return;
          const hit = hitTestDrawings(
            drawingsRef.current,
            mapper,
            x,
            y,
            plotWidth,
            plotHeight,
            selectedIdRef.current
          );
          if (hit) {
            e.stopPropagation();
            e.preventDefault();
            onSelectDrawing(hit.drawing.id);

            if (lockedRef.current || hit.drawing.locked) return;

            const startTime = mapper.xToTime(x);
            const startPrice = mapper.yToPrice(y);
            if (startTime !== null && startPrice !== null) {
              dragStateRef.current = {
                drawing: hit.drawing,
                handleIndex: hit.handleIndex,
                startX: x,
                startY: y,
                startTime,
                startPrice,
                origPoints: hit.drawing.points.map((p) => ({ ...p })),
                moved: false,
                cloneOnDrop: e.ctrlKey || e.metaKey,
              };
              setCursorStyle('grabbing');
            }
            return;
          } else {
            const range = chart.timeScale().getVisibleLogicalRange();
            chartGestureRef.current = range
              ? { from: Number(range.from), to: Number(range.to) }
              : null;
            if (!autoScaleRef.current) {
              const priceRange = chart.priceScale('right').getVisibleRange();
              const pStart = series.coordinateToPrice(y);
              const logical = chart.timeScale().getVisibleLogicalRange();
              const baseIndex = logical ? Math.max(0, Math.min(bars.length - 1, Math.round(Number(logical.from)))) : 0;
              const base = bars[baseIndex]?.close ?? pStart ?? 1;
              if (priceRange && pStart !== null && Number.isFinite(pStart)) {
                freePanRef.current = {
                  pStart: Number(pStart),
                  range: { from: priceRange.from, to: priceRange.to },
                  base: Number(base) || 1,
                };
                if (overlayFollowRafRef.current === 0) {
                  const follow = () => {
                    scheduleRender();
                    overlayFollowRafRef.current = requestAnimationFrame(follow);
                  };
                  overlayFollowRafRef.current = requestAnimationFrame(follow);
                }
              }
            }
            if (selectedIdRef.current !== null) {
              onSelectDrawing(null);
            }
            return;
          }
        }

        e.stopPropagation();
        e.preventDefault();

        // Zoom Box
        if (tool === 'zoom_box') {
          zoomBoxRef.current = { x1: x, y1: y, x2: x, y2: y };
          scheduleRender();
          return;
        }

        // Measure ruler
        if (tool === 'measure') {
          const snapped = mapper.snapPointer(x, y, { magnetMode: magnetModeRef.current });
          if (!snapped) return;
          if (!measureDraggingRef.current) {
            measureRef.current = { p1: snapped.point, p2: snapped.point, barCount: 0 };
            measureDraggingRef.current = true;
            dragCreateStartXYRef.current = { x, y };
            scheduleRender();
          } else {
            if (measureRef.current) {
              const p1 = measureRef.current.p1;
              const barCount = Math.abs(Math.round((snapped.point.time - p1.time) / intervalSec));
              measureRef.current = { p1, p2: snapped.point, barCount };
            }
            measureDraggingRef.current = false;
            dragCreateStartXYRef.current = null;
            scheduleRender();
          }
          return;
        }

        // Brush & Highlighter freehand
        if (tool === 'brush' || tool === 'highlighter') {
          const t = mapper.xToTime(x);
          const p = mapper.yToPrice(y);
          if (t === null || p === null) return;
          brushActiveRef.current = true;
          brushLastXYRef.current = { x, y };
          draftPointsRef.current = [{ time: t, price: p }];
          setDraftCount(1);
          scheduleRender();
          return;
        }

        const isWave = tool.startsWith('wave_');
        const snapped = mapper.snapPointer(x, y, {
          magnetMode: magnetModeRef.current,
          preferHighLow: isWave,
        });
        if (!snapped) return;

        // Annotation tools (text / notes / content / emoji)
        if (ANNOTATION_TOOLS.has(tool)) {
          const preset = ANNOTATION_DEFAULTS[tool];
          if (!hideAllRef.current && preset?.needsInput && (isInlineTextTool(tool) || tool === 'table_note')) {
            const hit = hitTestDrawings(
              drawingsRef.current,
              mapper,
              x,
              y,
              plotWidth,
              plotHeight,
              selectedIdRef.current
            );
            if (hit && (isInlineTextTool(hit.drawing.tool_type) || hit.drawing.tool_type === 'table_note')) {
              onSelectDrawing(hit.drawing.id);
              return;
            }
          }
          if (preset && !preset.needsInput) {
            const isEmojiTool =
              tool === 'emoji_mark' || tool === 'sticker_mark' || tool === 'icon_mark';
            const label =
              tool === 'price_label'
                ? formatPrice(snapped.point.price)
                : isEmojiTool
                  ? emojiLabelRef.current || preset.label
                  : preset.label;
            void onCreateDrawing({
              symbol: symbolRef.current,
              timeframe: timeframeRef.current,
              layer_level: 'auxiliary',
              tool_type: tool as ChartDrawing['tool_type'],
              color: preset.color,
              line_style: 'solid',
              label_text: label,
              points: [snapped.point],
            });
            finishNonWaveTool();
            return;
          }
          const toolType = tool as ChartDrawing['tool_type'];
          setInlineEdit({
            kind: isInlineTextTool(toolType) ? 'text' : 'plain',
            point: snapped.point,
            drawing: null,
            value: '',
            toolType,
            color: preset?.color ?? '#131722',
            fontSize: 14,
            fontWeight: 400,
          });
          return;
        }

        // Wave labels
        if (isWave) {
          const drafted = draftWaveLabel(tool, waveSymbolRef.current.trim() || 'I');
          void onCreateDrawing({
            symbol: symbolRef.current,
            timeframe: timeframeRef.current,
            layer_level: drafted.level,
            tool_type: 'wave_label',
            color: drafted.color,
            line_style: 'solid',
            label_text: drafted.label,
            points: [snapped.point],
          });
          onAfterWavePlaced();
          return;
        }

        // 1-click Long / Short Position (TradingView Risk/Reward box)
        if (tool === 'long_position' || tool === 'short_position') {
          const p0 = snapped.point;
          const isLong = tool === 'long_position';
          const endTime = p0.time + 18 * intervalSec;
          const targetPrice = isLong ? p0.price * 1.04 : p0.price * 0.96;
          const stopPrice = isLong ? p0.price * 0.98 : p0.price * 1.02;
          void onCreateDrawing({
            symbol: symbolRef.current,
            timeframe: timeframeRef.current,
            layer_level: 'auxiliary',
            tool_type: tool,
            color: isLong ? '#089981' : '#F23645',
            line_style: 'solid',
            label_text: '',
            points: [p0, { time: endTime, price: targetPrice }, { time: endTime, price: stopPrice }],
          });
          finishNonWaveTool();
          return;
        }

        // 1-point line, volume & arrow tools
        if (
          tool === 'horizontal_line' ||
          tool === 'horizontal_ray' ||
          tool === 'vertical_line' ||
          tool === 'cross_line' ||
          tool === 'anchored_vwap' ||
          tool === 'anchored_vp' ||
          tool === 'arrow_up' ||
          tool === 'arrow_down'
        ) {
          void onCreateDrawing({
            symbol: symbolRef.current,
            timeframe: timeframeRef.current,
            layer_level: 'auxiliary',
            tool_type: tool,
            color: tool === 'arrow_up' ? '#089981' : tool === 'arrow_down' ? '#F23645' : '#2962FF',
            line_style: 'solid',
            label_text: '',
            points: [snapped.point],
          });
          finishNonWaveTool();
          return;
        }

        // N-point patterns & Elliott Wave polylines (4, 5, 6, 7 points)
        const multiNeed = MULTI_POINT_COUNTS[tool];
        if (multiNeed) {
          const nextPts = [...draftPointsRef.current, snapped.point];
          if (nextPts.length < multiNeed) {
            draftPointsRef.current = nextPts;
            setDraftCount(nextPts.length);
            scheduleRender();
          } else {
            draftPointsRef.current = [];
            setDraftCount(0);
            previewRef.current = null;
            void onCreateDrawing({
              symbol: symbolRef.current,
              timeframe: timeframeRef.current,
              layer_level: 'auxiliary',
              tool_type: tool as ChartDrawing['tool_type'],
              color: '#2962FF',
              line_style: 'solid',
              label_text: '',
              points: nextPts,
            });
            finishNonWaveTool();
          }
          return;
        }

        // 2-point tools: click-click, or press-drag past 6px
        if (TWO_POINT_TOOLS.has(tool)) {
          if (draftPointsRef.current.length === 0) {
            draftPointsRef.current = [snapped.point];
            setDraftCount(1);
            dragCreateStartXYRef.current = { x, y };
            scheduleRender();
          } else {
            const p1 = draftPointsRef.current[0];
            const p2 = snapped.point;
            draftPointsRef.current = [];
            setDraftCount(0);
            dragCreateStartXYRef.current = null;
            previewRef.current = null;
            void onCreateDrawing({
              symbol: symbolRef.current,
              timeframe: timeframeRef.current,
              layer_level: 'auxiliary',
              tool_type: tool as ChartDrawing['tool_type'],
              color: tool === 'fib_retracement' ? '#787B86' : '#2962FF',
              line_style: 'solid',
              label_text: tool === 'ai_range' ? 'AI范围' : '',
              points: [p1, p2],
            });
            finishNonWaveTool();
          }
          return;
        }

        // 3-point tools
        if (
          tool === 'channel' ||
          tool === 'flat_top_bottom' ||
          tool === 'disjoint_channel' ||
          tool === 'pitchfork' ||
          tool === 'schiff_pitchfork' ||
          tool === 'modified_schiff_pitchfork' ||
          tool === 'inside_pitchfork' ||
          tool === 'fib_extension' ||
          tool === 'fib_channel' ||
          tool === 'fib_trend_time' ||
          tool === 'fib_wedge' ||
          tool === 'pitchfan' ||
          tool === 'projection' ||
          tool === 'rotated_rect' ||
          tool === 'ellipse_shape' ||
          tool === 'arc_shape' ||
          tool === 'triangle_pattern'
        ) {
          if (draftPointsRef.current.length < 2) {
            draftPointsRef.current = [...draftPointsRef.current, snapped.point];
            setDraftCount(draftPointsRef.current.length);
            scheduleRender();
          } else {
            const [p1, p2] = draftPointsRef.current;
            const p3 = snapped.point;
            draftPointsRef.current = [];
            setDraftCount(0);
            previewRef.current = null;
            void onCreateDrawing({
              symbol: symbolRef.current,
              timeframe: timeframeRef.current,
              layer_level: 'auxiliary',
              tool_type: tool as ChartDrawing['tool_type'],
              color:
                tool === 'fib_extension'
                  ? '#787B86'
                  : tool === 'triangle_pattern'
                    ? '#2962FF'
                    : '#2962FF',
              line_style: 'solid',
              label_text: '',
              points: [p1, p2, p3],
            });
            finishNonWaveTool();
          }
          return;
        }

        // 1-click auxiliary tools
        if (tool === 'price_target') {
          const p1 = snapped.point;
          const host = chartRef.current;
          const p2 = host ? priceTargetStub(host, p1, intervalSec) : { ...p1, time: p1.time + intervalSec };
          void onCreateDrawing({
            symbol: symbolRef.current,
            timeframe: timeframeRef.current,
            layer_level: 'auxiliary',
            tool_type: 'price_target',
            color: degreeFromColor(twColorRef.current),
            line_style: 'solid',
            label_text: fibLabelRef.current.trim(),
            points: [p1, p2],
          });
          finishNonWaveTool();
          return;
        }

        if (tool === 'invalidation') {
          void onCreateDrawing({
            symbol: symbolRef.current,
            timeframe: timeframeRef.current,
            layer_level: 'auxiliary',
            tool_type: 'invalidation',
            color: WAVE_COLORS.invalidation,
            line_style: 'dashed',
            label_text: invalidPrefixRef.current.trim() || '止损/失效',
            points: [snapped.point],
          });
          finishNonWaveTool();
          return;
        }

        if (tool === 'time_window') {
          void onCreateDrawing({
            symbol: symbolRef.current,
            timeframe: timeframeRef.current,
            layer_level: 'auxiliary',
            tool_type: 'time_window',
            color: twColorRef.current,
            line_style: 'dashed',
            label_text: twNoteRef.current.trim(),
            points: [snapped.point],
          });
          finishNonWaveTool();
          return;
        }
      };

      const handleMouseMove = (e: MouseEvent) => {
        const chart = chartRef.current;
        const series = seriesRef.current;
        const bars = candlesRef.current;
        if (!chart || !series || bars.length === 0) return;

        if (e.buttons !== 0 && !dragStateRef.current) {
          scheduleRender();
        }

        const { x, y } = getLocalXY(e);
        const { plotWidth, plotHeight, width } = getPaneBounds();

        const pan = freePanRef.current;
        if (pan && e.buttons === 1) {
          const scale = chart.priceScale('right');
          const mode = priceModeRef.current;
          writeScaleRange(scale, mode, pan.range);
          const pCurr = series.coordinateToPrice(y);
          if (pCurr !== null && Number.isFinite(Number(pCurr))) {
            const next = shiftPriceSpan(pan.range, pan.pStart, Number(pCurr), mode, pan.base);
            if (next) writeScaleRange(scale, mode, next);
          }
          scheduleRender();
          return;
        }

        // Zoom box active drag
        if (zoomBoxRef.current) {
          zoomBoxRef.current = {
            ...zoomBoxRef.current,
            x2: Math.max(0, Math.min(plotWidth, x)),
            y2: Math.max(0, Math.min(plotHeight, y)),
          };
          scheduleRender();
          return;
        }

        // Measure live update
        if (measureDraggingRef.current && measureRef.current) {
          const intervalSec = getTimeframeSeconds(timeframeRef.current);
          const mapper = createCoordMapper(chart, series, bars, intervalSec);
          const snapped = mapper.snapPointer(x, y, { magnetMode: magnetModeRef.current });
          if (snapped) {
            const p1 = measureRef.current.p1;
            const barCount = Math.abs(Math.round((snapped.point.time - p1.time) / intervalSec));
            measureRef.current = { p1, p2: snapped.point, barCount };
            scheduleRender();
          }
          return;
        }

        // Brush active drag
        if (brushActiveRef.current) {
          const last = brushLastXYRef.current;
          if (!last || Math.hypot(x - last.x, y - last.y) >= 5) {
            const intervalSec = getTimeframeSeconds(timeframeRef.current);
            const mapper = createCoordMapper(chart, series, bars, intervalSec);
            const t = mapper.xToTime(x);
            const p = mapper.yToPrice(y);
            if (t !== null && p !== null) {
              draftPointsRef.current.push({ time: t, price: p });
              brushLastXYRef.current = { x, y };
              previewRef.current = {
                tool_type: 'brush',
                layer_level: 'auxiliary',
                color: WAVE_COLORS.primary,
                line_style: 'solid',
                label_text: '',
                points: [...draftPointsRef.current],
              };
              scheduleRender();
            }
          }
          return;
        }

        // Dragging an existing object or handle
        const drag = dragStateRef.current;
        if (drag) {
          const intervalSec = getTimeframeSeconds(timeframeRef.current);
          const mapper = createCoordMapper(chart, series, bars, intervalSec);
          if (Math.hypot(x - drag.startX, y - drag.startY) > 2) {
            drag.moved = true;
          }

          if (drag.handleIndex !== null) {
            const snapped = mapper.snapPointer(x, y, {
              magnetMode: magnetModeRef.current,
              preferHighLow: drag.drawing.tool_type === 'wave_label',
            });
            if (!snapped) return;
            const nextPoints = drag.origPoints.map((p) => ({ ...p }));
            if (drag.drawing.tool_type === 'bars_pattern') {
              const origin = drag.origPoints[drag.handleIndex];
              const dt = snapped.point.time - origin.time;
              const dp = snapped.point.price - origin.price;
              for (let i = 0; i < nextPoints.length; i++) {
                nextPoints[i] = {
                  ...nextPoints[i],
                  time: drag.origPoints[i].time + dt,
                  price: drag.origPoints[i].price + dp,
                };
              }
            } else {
              nextPoints[drag.handleIndex] = {
                ...nextPoints[drag.handleIndex],
                time: snapped.point.time,
                price: snapped.point.price,
              };
            }
            if (drag.drawing.tool_type === 'price_target' && nextPoints.length >= 2) {
              const targetPrice = snapped.point.price;
              nextPoints[0].price = targetPrice;
              nextPoints[1].price = targetPrice;
            }
            dragPreviewPointsRef.current = {
              id: drag.drawing.id,
              points: nextPoints,
              clone: drag.cloneOnDrop,
            };
            scheduleRender();
            return;
          } else {
            const curTime = mapper.xToTime(x);
            const curPrice = mapper.yToPrice(y);
            if (curTime === null || curPrice === null) return;
            const dt = curTime - drag.startTime;
            const dp = curPrice - drag.startPrice;

            let nextPoints: DrawingPoint[];
            if (drag.drawing.tool_type === 'wave_label') {
              const snapped = mapper.snapPointer(x, y, {
                magnetMode: magnetModeRef.current,
                preferHighLow: true,
              });
              nextPoints = snapped
                ? [snapped.point]
                : [{ ...drag.origPoints[0], time: curTime, price: curPrice }];
            } else {
              nextPoints = drag.origPoints.map((p) => ({
                ...p,
                time: p.time + dt,
                price: p.price + dp,
              }));
            }

            dragPreviewPointsRef.current = {
              id: drag.drawing.id,
              points: nextPoints,
              clone: drag.cloneOnDrop,
            };
            scheduleRender();
            return;
          }
        }

        if (x > plotWidth && x <= width + 8 && y >= 0 && y <= plotHeight && !dragStateRef.current) {
          setCursorStyle('ns-resize');
        }

        if (x < 0 || y < 0 || x > plotWidth || y > plotHeight) {
          if (previewRef.current) {
            previewRef.current = null;
            scheduleRender();
          }
          if (hoveredIdRef.current !== null) {
            hoveredIdRef.current = null;
            scheduleRender();
          }
          return;
        }

        const tool = activeToolRef.current;
        if (tool === 'select' || tool === 'eraser') {
          if (hideAllRef.current) {
            setCursorStyle(getIdleCursor(tool, cursorModeRef.current));
            return;
          }
          const intervalSec = getTimeframeSeconds(timeframeRef.current);
          const mapper = createCoordMapper(chart, series, bars, intervalSec);
          const hit = hitTestDrawings(
            drawingsRef.current,
            mapper,
            x,
            y,
            plotWidth,
            plotHeight,
            selectedIdRef.current
          );
          const nextHover = hit ? hit.drawing.id : null;
          if (nextHover !== hoveredIdRef.current) {
            hoveredIdRef.current = nextHover;
            scheduleRender();
          }
          if (hit) {
            setCursorStyle(
              tool === 'eraser'
                ? 'pointer'
                : lockedRef.current || hit.drawing.locked
                  ? 'default'
                  : 'grab'
            );
          } else {
            setCursorStyle(getIdleCursor(tool, cursorModeRef.current));
          }
        } else {
          previewRef.current = buildPreview(x, y);
          setCursorStyle(getIdleCursor(tool, cursorModeRef.current));
          scheduleRender();
        }
      };

      const handleMouseUpWindow = (e: MouseEvent) => {
        const gesture = chartGestureRef.current;
        chartGestureRef.current = null;
        if (gesture) {
          const moved = chartRef.current?.timeScale().getVisibleLogicalRange();
          if (
            moved &&
            (Math.abs(Number(moved.from) - gesture.from) > 0.5 ||
              Math.abs(Number(moved.to) - gesture.to) > 0.5)
          ) {
            clearQuickRangeRef.current();
          }
        }
        const scaleChart = chartRef.current;
        const wasFreeMove = priceAxisDragRef.current || freePanRef.current !== null;
        freePanRef.current = null;
        priceAxisDragRef.current = false;
        if (overlayFollowRafRef.current) {
          cancelAnimationFrame(overlayFollowRafRef.current);
          overlayFollowRafRef.current = 0;
        }
        if (scaleChart) {
          const auto = Boolean(scaleChart.priceScale('right').options().autoScale);
          setAutoScaleOn((cur) => (cur === auto ? cur : auto));
          if (wasFreeMove && lockRatioRef.current) {
            const logical = scaleChart.timeScale().getVisibleLogicalRange();
            const price = scaleChart.priceScale('right').getVisibleRange();
            if (logical && price) {
              const bars = Math.abs(Number(logical.to) - Number(logical.from));
              if (bars > 1e-6) {
                lockPerBarRef.current =
                  priceModeRef.current === 'log' && price.from > 0 && price.to > 0
                    ? Math.abs(Math.log(price.to / price.from)) / bars
                    : Math.abs(price.to - price.from) / bars;
              }
            }
          }
          if (wasFreeMove) scheduleRender();
        }

        // Finish zoom box
        if (zoomBoxRef.current) {
          const box = zoomBoxRef.current;
          zoomBoxRef.current = null;
          const chart = chartRef.current;
          if (chart && Math.abs(box.x2 - box.x1) > 12) {
            const leftX = Math.min(box.x1, box.x2);
            const rightX = Math.max(box.x1, box.x2);
            const fromLogical = chart.timeScale().coordinateToLogical(leftX);
            const toLogical = chart.timeScale().coordinateToLogical(rightX);
            if (fromLogical !== null && toLogical !== null && toLogical > fromLogical) {
              const prev = chart.timeScale().getVisibleLogicalRange();
              if (prev) {
                zoomUndoRef.current = { from: Number(prev.from), to: Number(prev.to) };
                onZoomUndoChangeRef.current?.(true);
              }
              clearQuickRangeRef.current();
              chart.timeScale().setVisibleLogicalRange(
                clampVisibleLogical(
                  Number(fromLogical),
                  Number(toLogical),
                  candlesRef.current.length
                )
              );
            }
          }
          onSelectTool('select');
          scheduleRender();
          return;
        }

        // Finish measure drag
        if (measureDraggingRef.current && dragCreateStartXYRef.current) {
          const { x, y } = getLocalXY(e);
          if (Math.hypot(x - dragCreateStartXYRef.current.x, y - dragCreateStartXYRef.current.y) > 6) {
            measureDraggingRef.current = false;
            dragCreateStartXYRef.current = null;
          }
        }

        // Finish brush stroke
        if (brushActiveRef.current) {
          brushActiveRef.current = false;
          brushLastXYRef.current = null;
          const pts = [...draftPointsRef.current];
          draftPointsRef.current = [];
          setDraftCount(0);
          previewRef.current = null;
          if (pts.length >= 2) {
            const isHl = activeToolRef.current === 'highlighter';
            void onCreateDrawing({
              symbol: symbolRef.current,
              timeframe: timeframeRef.current,
              layer_level: 'auxiliary',
              tool_type: isHl ? 'highlighter' : 'brush',
              color: isHl ? '#F59E0B' : WAVE_COLORS.primary,
              line_style: 'solid',
              label_text: '',
              points: pts,
            });
            finishNonWaveTool();
          }
          scheduleRender();
          return;
        }

        // Support drag-to-create for 2-point tools
        const dragCreateStart = dragCreateStartXYRef.current;
        const tool = activeToolRef.current;
        if (
          dragCreateStart &&
          draftPointsRef.current.length === 1 &&
          TWO_POINT_TOOLS.has(tool)
        ) {
          const { x, y } = getLocalXY(e);
          if (Math.hypot(x - dragCreateStart.x, y - dragCreateStart.y) > 6) {
            const chart = chartRef.current;
            const series = seriesRef.current;
            const bars = candlesRef.current;
            if (chart && series && bars.length > 0) {
              const intervalSec = getTimeframeSeconds(timeframeRef.current);
              const mapper = createCoordMapper(chart, series, bars, intervalSec);
              const snapped = mapper.snapPointer(x, y, { magnetMode: magnetModeRef.current });
              if (snapped) {
                const p1 = draftPointsRef.current[0];
                draftPointsRef.current = [];
                setDraftCount(0);
                dragCreateStartXYRef.current = null;
                previewRef.current = null;
                void onCreateDrawing({
                  symbol: symbolRef.current,
                  timeframe: timeframeRef.current,
                  layer_level: 'auxiliary',
                  tool_type: tool as ChartDrawing['tool_type'],
                  color: tool === 'fib_retracement' ? '#787B86' : '#2962FF',
                  line_style: 'solid',
                  label_text: '',
                  points: [p1, snapped.point],
                });
                finishNonWaveTool();
              }
            }
          }
          dragCreateStartXYRef.current = null;
        }

        const drag = dragStateRef.current;
        if (!drag) return;
        dragStateRef.current = null;
        setCursorStyle(getIdleCursor(activeToolRef.current, cursorModeRef.current));

        const finalPreview = dragPreviewPointsRef.current;
        dragPreviewPointsRef.current = null;

        if (drag.moved && finalPreview) {
          if (drag.cloneOnDrop) {
            void onCreateDrawing({
              symbol: symbolRef.current,
              timeframe: drag.drawing.timeframe as Timeframe,
              layer_level: drag.drawing.layer_level,
              tool_type: drag.drawing.tool_type,
              color: drag.drawing.color,
              line_style: drag.drawing.line_style,
              line_width: drag.drawing.line_width,
              font_size: drag.drawing.font_size,
              font_weight: drag.drawing.font_weight,
              label_text: drag.drawing.label_text,
              points: finalPreview.points,
              visible: drag.drawing.visible,
            });
          } else {
            void onUpdateDrawing(drag.drawing.id, { points: finalPreview.points });
          }
        }
        scheduleRender();
      };

      const handleMouseLeave = () => {
        if (previewRef.current) {
          previewRef.current = null;
          scheduleRender();
        }
      };

      const handleContextMenu = (e: MouseEvent) => {
        if (hideAllRef.current) return;
        const chart = chartRef.current;
        const series = seriesRef.current;
        const bars = candlesRef.current;
        if (!chart || !series || bars.length === 0) return;

        const { x, y } = getLocalXY(e);
        const { plotWidth, plotHeight, width } = getPaneBounds();
        if (x > plotWidth && x <= width + 8 && y >= 0 && y <= plotHeight) {
          e.preventDefault();
          e.stopPropagation();
          setContextMenu(null);
          setScaleMenu({ x: e.clientX, y: e.clientY });
          return;
        }
        if (x < 0 || y < 0 || x > plotWidth || y > plotHeight) return;

        const intervalSec = getTimeframeSeconds(timeframeRef.current);
        const mapper = createCoordMapper(chart, series, bars, intervalSec);
        const hit = hitTestDrawings(
          drawingsRef.current,
          mapper,
          x,
          y,
          plotWidth,
          plotHeight,
          selectedIdRef.current
        );

        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          onSelectDrawing(hit.drawing.id);
          setContextMenu({
            x: Math.min(e.clientX, window.innerWidth - 210),
            y: Math.min(e.clientY, window.innerHeight - 240),
            drawing: hit.drawing,
          });
        }
      };

      const handleDoubleClick = (e: MouseEvent) => {
        const chart = chartRef.current;
        const series = seriesRef.current;
        const bars = candlesRef.current;
        if (!chart || !series || bars.length === 0) return;

        const { x, y } = getLocalXY(e);
        const { plotWidth, plotHeight, width } = getPaneBounds();
        if (x > plotWidth && x <= width + 8 && y >= 0 && y <= plotHeight) {
          setAutoScaleOn(true);
          chart.priceScale('right').applyOptions({ autoScale: true });
          scheduleRender();
          return;
        }
        if (hideAllRef.current) return;
        if (x < 0 || y < 0 || x > plotWidth || y > plotHeight) return;

        const intervalSec = getTimeframeSeconds(timeframeRef.current);
        const mapper = createCoordMapper(chart, series, bars, intervalSec);
        const hit = hitTestDrawings(
          drawingsRef.current,
          mapper,
          x,
          y,
          plotWidth,
          plotHeight,
          selectedIdRef.current
        );

        if (hit && hit.drawing.tool_type === 'price_target') {
          e.preventDefault();
          e.stopPropagation();
          dragStateRef.current = null;
          dragPreviewPointsRef.current = null;
          onSelectDrawing(hit.drawing.id);
          setInlineEdit({
            kind: 'plain',
            point: hit.drawing.points[0],
            drawing: hit.drawing,
            value: hit.drawing.label_text,
            toolType: 'price_target',
            color: hit.drawing.color || '#131722',
            fontSize: 14,
            fontWeight: 700,
          });
          scheduleRender();
          return;
        }

        if (hit && (isInlineTextTool(hit.drawing.tool_type) || hit.drawing.tool_type === 'table_note')) {
          e.preventDefault();
          e.stopPropagation();
          dragStateRef.current = null;
          dragPreviewPointsRef.current = null;
          onSelectDrawing(hit.drawing.id);
          const toolType = hit.drawing.tool_type;
          setInlineEdit({
            kind: isInlineTextTool(toolType) ? 'text' : 'plain',
            point: hit.drawing.points[0],
            drawing: hit.drawing,
            value: hit.drawing.label_text,
            toolType,
            color: hit.drawing.color || '#131722',
            fontSize: normalizeFontSize(hit.drawing.font_size),
            fontWeight: normalizeFontWeight(hit.drawing.font_weight),
          });
          scheduleRender();
        }
      };

      const handleWheel = (e: WheelEvent) => {
        const chart = chartRef.current;
        if (!chart) return;
        const { x, y } = getLocalXY(e);
        const { plotWidth, plotHeight } = getPaneBounds();
        if (x < 0 || y < 0 || x > plotWidth || y > plotHeight) {
          scheduleRender();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const timeScale = chart.timeScale();
        const range = timeScale.getVisibleLogicalRange();
        if (!range) return;
        const from = Number(range.from);
        const to = Number(range.to);
        const len = candlesRef.current.length;
        if (len === 0) return;
        clearQuickRangeRef.current();
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          const barSpacing = timeScale.options().barSpacing || 8;
          const shift = e.deltaX / Math.max(barSpacing, 1);
          timeScale.setVisibleLogicalRange(clampVisibleLogical(from + shift, to + shift, len));
        } else {
          const logical = timeScale.coordinateToLogical(x);
          const anchor = logical === null ? (from + to) / 2 : Number(logical);
          const factor = Math.exp(e.deltaY * 0.0015);
          const nextFrom = anchor - (anchor - from) * factor;
          const nextTo = anchor + (to - anchor) * factor;
          timeScale.setVisibleLogicalRange(clampVisibleLogical(nextFrom, nextTo, len));
        }
        scheduleRender();
      };

      card.addEventListener('mousedown', handleMouseDownCapture, true);
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUpWindow);
      card.addEventListener('mouseleave', handleMouseLeave);
      card.addEventListener('contextmenu', handleContextMenu, true);
      card.addEventListener('dblclick', handleDoubleClick, true);
      card.addEventListener('wheel', handleWheel, { capture: true, passive: false });

      return () => {
        card.removeEventListener('mousedown', handleMouseDownCapture, true);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUpWindow);
        card.removeEventListener('mouseleave', handleMouseLeave);
        card.removeEventListener('contextmenu', handleContextMenu, true);
        card.removeEventListener('dblclick', handleDoubleClick, true);
        card.removeEventListener('wheel', handleWheel, { capture: true });
      };
    }, [
      buildPreview,
      finishNonWaveTool,
      getIdleCursor,
      getPaneBounds,
      onAfterWavePlaced,
      onCreateDrawing,
      onDeleteDrawing,
      onSelectDrawing,
      onSelectTool,
      onUpdateDrawing,
      scheduleRender,
    ]);

    applyLockedPriceSpanRef.current = (range) => {
      if (!range || !lockRatioRef.current || autoScaleRef.current) return;
      if (freePanRef.current || priceAxisDragRef.current || lockApplyingRef.current) return;
      const perBar = lockPerBarRef.current;
      const chart = chartRef.current;
      if (perBar == null || !chart) return;
      const price = chart.priceScale('right').getVisibleRange();
      if (!price) return;
      const bars = Math.abs(Number(range.to) - Number(range.from));
      if (bars < 1e-6) return;
      const mode = priceModeRef.current;
      let next: PriceSpan | null = null;
      if (mode === 'log') {
        if (!(price.from > 0) || !(price.to > 0)) return;
        const mid = Math.sqrt(price.from * price.to);
        const logSpan = perBar * bars;
        next = orderedSpan(mid / Math.exp(logSpan / 2), mid * Math.exp(logSpan / 2));
        if (!next || !(next.from > 0)) return;
      } else {
        const mid = (price.from + price.to) / 2;
        const span = perBar * bars;
        next = orderedSpan(mid - span / 2, mid + span / 2);
      }
      if (!next) return;
      if (Math.abs(next.from - price.from) < Math.abs(price.to - price.from) * 0.004) return;
      lockApplyingRef.current = true;
      writeScaleRange(chart.priceScale('right'), mode, next);
      lockApplyingRef.current = false;
      scheduleRender();
    };

    const fitPriceScale = () => {
      const chart = chartRef.current;
      autoScaleRef.current = true;
      setAutoScaleOn(true);
      if (chart) {
        chart.priceScale('right').setAutoScale(true);
      }
      requestAnimationFrame(() => {
        scheduleRender();
        requestAnimationFrame(() => scheduleRender());
      });
    };

    const rememberLockSpan = () => {
      const chart = chartRef.current;
      if (!chart || !lockRatioRef.current) return;
      const logical = chart.timeScale().getVisibleLogicalRange();
      const price = chart.priceScale('right').getVisibleRange();
      if (!logical || !price) return;
      const bars = Math.abs(Number(logical.to) - Number(logical.from));
      if (bars < 1e-6) return;
      lockPerBarRef.current =
        priceModeRef.current === 'log' && price.from > 0 && price.to > 0
          ? Math.abs(Math.log(price.to / price.from)) / bars
          : Math.abs(price.to - price.from) / bars;
    };

    scaleApiRef.current = {
      fitPrice: fitPriceScale,
      setMode: (mode) => setPriceScaleMode(mode),
      toggleInvert: () => setInvertScale((value) => !value),
    };

    useImperativeHandle(
      ref,
      () => ({
        fitPriceScale: () => scaleApiRef.current.fitPrice(),
        setPriceScaleMode: (mode) => scaleApiRef.current.setMode(mode),
        toggleInvertScale: () => scaleApiRef.current.toggleInvert(),
        consumeEditingKey: (key) => {
          if (key === 'Backspace') {
            if (draftPointsRef.current.length === 0) return false;
            draftPointsRef.current = draftPointsRef.current.slice(0, -1);
            setDraftCount(draftPointsRef.current.length);
            if (draftPointsRef.current.length === 0) {
              dragCreateStartXYRef.current = null;
              previewRef.current = null;
            }
            scheduleRender();
            return true;
          }
          const hadDraft =
            draftPointsRef.current.length > 0 ||
            previewRef.current !== null ||
            measureRef.current !== null ||
            zoomBoxRef.current !== null ||
            brushActiveRef.current;
          draftPointsRef.current = [];
          setDraftCount(0);
          dragCreateStartXYRef.current = null;
          brushActiveRef.current = false;
          measureRef.current = null;
          measureDraggingRef.current = false;
          zoomBoxRef.current = null;
          previewRef.current = null;
          setContextMenu(null);
          if (hadDraft) scheduleRender();
          return hadDraft;
        },
        resetZoom: handleResetZoom,
        undoLastZoom: () => {
          const chart = chartRef.current;
          const prev = zoomUndoRef.current;
          if (!chart || !prev) return;
          chart.timeScale().setVisibleLogicalRange(prev);
          zoomUndoRef.current = null;
          onZoomUndoChangeRef.current?.(false);
          scheduleRender();
        },
        copyScreenshot: async () => {
          const chart = chartRef.current;
          const series = seriesRef.current;
          if (!chart || !series) {
            throw new Error('Chart not ready');
          }

          const baseCanvas = chart.takeScreenshot(true, false);
          const { plotWidth, plotHeight, width } = getPaneBounds();
          const scale = width > 0 ? baseCanvas.width / width : window.devicePixelRatio || 1;

          const out = document.createElement('canvas');
          out.width = baseCanvas.width;
          out.height = baseCanvas.height;
          const ctx = out.getContext('2d');
          if (!ctx) throw new Error('Canvas context unavailable');

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, out.width, out.height);
          ctx.drawImage(baseCanvas, 0, 0);

          const bars = candlesRef.current;
          if (bars.length > 0) {
            ctx.save();
            ctx.scale(scale, scale);
            const intervalSec = getTimeframeSeconds(timeframeRef.current);
            const mapper = createCoordMapper(chart, series, bars, intervalSec);
            const caption = `${symbolRef.current} · ${timeframeRef.current.toUpperCase()} · lkYYhl2t`;
            renderDrawingsToCanvas(ctx, drawingsRef.current, mapper, {
              plotWidth,
              plotHeight,
              selectedId: null,
              hoveredId: null,
              hideAllDrawings: hideAllRef.current,
              isExport: true,
              exportCaption: caption,
              candles: bars,
            });
            ctx.restore();
          }

          const blob = await new Promise<Blob>((resolve, reject) => {
            out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
          });

          try {
            if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
              return 'clipboard';
            }
          } catch {
            // Fall back to download
          }

          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `wavelab-${symbolRef.current}-${timeframeRef.current}-${Date.now()}.png`;
          a.click();
          URL.revokeObjectURL(url);
          return 'download';
        },
      }),
      [getPaneBounds, handleResetZoom, scheduleRender]
    );

    const readAnchor = (point: DrawingPoint) => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      const bars = candlesRef.current;
      if (!chart || !series || bars.length === 0) return null;
      const intervalSec = getTimeframeSeconds(timeframeRef.current);
      const mapper = createCoordMapper(chart, series, bars, intervalSec);
      const x = mapper.timeToX(point.time);
      const y = mapper.priceToY(point.price);
      if (x === null || y === null) return null;
      return { x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2 };
    };

    const cancelInlineEdit = () => {
      if (!inlineEditRef.current) return;
      inlineEditRef.current = null;
      setInlineEdit(null);
      setEditorPos(null);
      scheduleRender();
    };

    const commitInlineEdit = () => {
      const current = inlineEditRef.current;
      if (!current) return;
      inlineEditRef.current = null;
      setInlineEdit(null);
      setEditorPos(null);
      const val = current.value.trim();
      if (!current.drawing) {
        if (!val) {
          scheduleRender();
          return;
        }
        void onCreateDrawing({
          symbol: symbolRef.current,
          timeframe: timeframeRef.current,
          layer_level: 'auxiliary',
          tool_type: current.toolType,
          color: current.color,
          line_style: 'solid',
          font_size: current.fontSize,
          font_weight: current.fontWeight,
          label_text: val,
          points: [current.point],
        });
        finishNonWaveTool();
        scheduleRender();
        return;
      }
      if (!val) {
        scheduleRender();
        return;
      }
      const prevSize = normalizeFontSize(current.drawing.font_size);
      const prevWeight = normalizeFontWeight(current.drawing.font_weight);
      if (
        val === current.drawing.label_text &&
        current.color === current.drawing.color &&
        current.fontSize === prevSize &&
        current.fontWeight === prevWeight
      ) {
        scheduleRender();
        return;
      }
      void onUpdateDrawing(current.drawing.id, {
        label_text: val,
        color: current.color,
        font_size: current.fontSize,
        font_weight: current.fontWeight,
      });
      scheduleRender();
    };

    commitInlineRef.current = commitInlineEdit;
    cancelInlineRef.current = cancelInlineEdit;

    useLayoutEffect(() => {
      if (!inlineEdit) {
        setEditorPos(null);
        return;
      }
      const place = () => {
        const session = inlineEditRef.current;
        if (!session) return;
        const next = readAnchor(session.point);
        setEditorPos((prev) => {
          if (!next) return null;
          if (prev && prev.x === next.x && prev.y === next.y) return prev;
          return next;
        });
      };
      place();
      let raf = 0;
      const tick = () => {
        place();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      scheduleRender();
      return () => cancelAnimationFrame(raf);
      // sessionKey restarts placement when a different note is opened
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inlineEdit?.drawing?.id, inlineEdit?.point.time, inlineEdit?.point.price, inlineEdit?.kind]);

    const handleFloatingColorPick = (color: string) => {
      if (inlineEdit) {
        setInlineEdit({ ...inlineEdit, color });
        return;
      }
      if (!selectedDrawing) return;
      void onUpdateDrawing(selectedDrawing.id, { color });
    };

    const handleTextFontSize = (size: number) => {
      if (inlineEdit) {
        setInlineEdit({ ...inlineEdit, fontSize: normalizeFontSize(size) });
        return;
      }
      if (!selectedDrawing || !isInlineTextTool(selectedDrawing.tool_type)) return;
      void onUpdateDrawing(selectedDrawing.id, { font_size: normalizeFontSize(size) });
    };

    const handleTextBold = () => {
      if (inlineEdit) {
        setInlineEdit({
          ...inlineEdit,
          fontWeight: inlineEdit.fontWeight === 700 ? 400 : 700,
        });
        return;
      }
      if (!selectedDrawing || !isInlineTextTool(selectedDrawing.tool_type)) return;
      const next = normalizeFontWeight(selectedDrawing.font_weight) === 700 ? 400 : 700;
      void onUpdateDrawing(selectedDrawing.id, { font_weight: next });
    };

    const handleCycleLineStyle = () => {
      if (!selectedDrawing) return;
      const idx = LINE_STYLE_CYCLE.indexOf(selectedDrawing.line_style);
      const next = LINE_STYLE_CYCLE[(idx + 1) % LINE_STYLE_CYCLE.length];
      void onUpdateDrawing(selectedDrawing.id, { line_style: next });
    };

    const hudCandle = hudPair.cur;
    const prevHudCandle = hudPair.prev;
    const isUpBar = hudCandle ? hudCandle.close >= hudCandle.open : true;
    const barColorClass = isUpBar ? 'up' : 'down';

    const refPrice =
      prevHudCandle && prevHudCandle.close > 0 ? prevHudCandle.close : hudCandle?.open ?? 0;
    const pctChange =
      hudCandle && refPrice > 0 ? ((hudCandle.close - refPrice) / refPrice) * 100 : null;
    const ampPct =
      hudCandle && hudCandle.low > 0
        ? ((hudCandle.high - hudCandle.low) / hudCandle.low) * 100
        : null;

    const lastBar = candles.length > 0 ? candles[candles.length - 1] : undefined;

    const hudTime = hudCandle?.time;
    const ema20Val = hudTime ? indicatorData.ema20Map.get(hudTime) : undefined;
    const ema50Val = hudTime ? indicatorData.ema50Map.get(hudTime) : undefined;
    const ema200Val = hudTime ? indicatorData.ema200Map.get(hudTime) : undefined;
    const bollUpVal = hudTime ? indicatorData.bollUpMap.get(hudTime) : undefined;
    const bollMidVal = hudTime ? indicatorData.bollMidMap.get(hudTime) : undefined;
    const bollLowVal = hudTime ? indicatorData.bollLowMap.get(hudTime) : undefined;

    const toolHint = getActiveToolHint(activeTool, activeWaveSymbol, draftCount);
    const textChrome =
      inlineEdit?.kind === 'text'
        ? inlineEdit
        : !inlineEdit && selectedDrawing && isInlineTextTool(selectedDrawing.tool_type)
          ? {
              color: selectedDrawing.color,
              fontSize: normalizeFontSize(selectedDrawing.font_size),
              fontWeight: normalizeFontWeight(selectedDrawing.font_weight),
            }
          : null;
    const textLayout =
      inlineEdit?.kind === 'text' && editorPos
        ? layoutInlineText({
            tool: inlineEdit.toolType,
            text: inlineEdit.value,
            anchorX: editorPos.x,
            anchorY: editorPos.y,
            fontSize: inlineEdit.fontSize,
            fontWeight: inlineEdit.fontWeight,
          })
        : null;

    return (
      <main className="tv-chart-stage">
        <div
          className="tv-chart-canvas-wrap"
          ref={cardRef}
          tabIndex={-1}
          data-cursor={cursorStyle}
          style={{ cursor: cursorStyle }}
        >
          {/* Top-Left OHLC + Live Status + Interactive Indicator Legend */}
          {hudCandle && (
            <div className="tv-legend-stack">
              <div className="tv-ohlc-line">
                <span className="tv-live-dot" title="行情每 8 秒刷新" />
                <span className="tv-ohlc-title">
                  {isAshareCode(symbol) ? `${symbolName || symbol} (${symbol})` : symbol === 'BTCUSDT' ? 'BTC/USDT' : symbol === 'GOLD' ? 'GOLD' : symbol}
                </span>
                <span className="tv-ohlc-venue">
                  · {isAshareCode(symbol) && timeframe === '4h' ? '4H (日内合成)' : isAshareCode(symbol) ? compactTimeframeLabel(timeframe) : formatTimeframeLabel(timeframe)} · {formatVenueLabel(symbol, dataSource, symbolVenue)}
                </span>
                {loading && <span className="tv-symbol-loading">加载中</span>}
                <div className="tv-ohlc-vals">
                  <span className={`tv-ohlc-pair ${barColorClass}`}>
                    开<span>{formatLegendPrice(symbol, hudCandle.open)}</span>
                  </span>
                  <span className={`tv-ohlc-pair ${barColorClass}`}>
                    高<span>{formatLegendPrice(symbol, hudCandle.high)}</span>
                  </span>
                  <span className={`tv-ohlc-pair ${barColorClass}`}>
                    低<span>{formatLegendPrice(symbol, hudCandle.low)}</span>
                  </span>
                  <span className={`tv-ohlc-pair ${barColorClass}`}>
                    收<span>{formatLegendPrice(symbol, hudCandle.close)}</span>
                  </span>
                  {pctChange !== null && (
                    <span className={`tv-ohlc-pair ${pctChange >= 0 ? 'up' : 'down'}`}>
                      <span>
                        ({pctChange >= 0 ? '+' : ''}
                        {pctChange.toFixed(2)}%)
                      </span>
                    </span>
                  )}
                  {ampPct !== null && (
                    <span className="tv-ohlc-amp">振幅 {ampPct.toFixed(2)}%</span>
                  )}
                </div>
              </div>

              {/* Signature TradingView Supercharts Sell / Buy Spread Strip */}
              {appearance.showBuySell && lastBar && (
                <div className="tv-buysell-row">
                  <div className="tv-bs-pill sell">
                    <span className="tv-bs-price">
                      {formatLegendPrice(symbol, lastBar.close - (symbol === 'BTCUSDT' ? 0.5 : isAshareCode(symbol) ? 0.01 : 0.1))}
                    </span>
                    <span className="tv-bs-tag">SELL</span>
                  </div>
                  <span className="tv-bs-spread">
                    {symbol === 'BTCUSDT' ? '1.00' : isAshareCode(symbol) ? '0.02' : '0.20'}
                  </span>
                  <div className="tv-bs-pill buy">
                    <span className="tv-bs-price">
                      {formatLegendPrice(symbol, lastBar.close + (symbol === 'BTCUSDT' ? 0.5 : isAshareCode(symbol) ? 0.01 : 0.1))}
                    </span>
                    <span className="tv-bs-tag">BUY</span>
                  </div>
                </div>
              )}

              {/* TradingView Style Indicator Legend Lines */}
              <div className="tv-ind-legend">
                {indicators.volume && (
                  <div className="tv-ind-chip">
                    <span className="tv-ind-name">Vol</span>
                    <span className={`tv-ind-val ${barColorClass}`}>
                      {formatVolume(hudCandle.volume)}
                    </span>
                    <button
                      type="button"
                      className="tv-ind-close"
                      title="隐藏成交量"
                      onClick={() => onToggleIndicator('volume')}
                    >
                      <X size={11} strokeWidth={1.8} />
                    </button>
                  </div>
                )}
                {indicators.ema20 && (
                  <div className="tv-ind-chip">
                    <span className="tv-ind-name">EMA 20</span>
                    <span className="tv-ind-val" style={{ color: '#2962FF' }}>
                      {ema20Val !== undefined ? formatPrice(ema20Val) : '—'}
                    </span>
                    <button
                      type="button"
                      className="tv-ind-close"
                      title="隐藏 EMA 20"
                      onClick={() => onToggleIndicator('ema20')}
                    >
                      <X size={11} strokeWidth={1.8} />
                    </button>
                  </div>
                )}
                {indicators.ema50 && (
                  <div className="tv-ind-chip">
                    <span className="tv-ind-name">EMA 50</span>
                    <span className="tv-ind-val" style={{ color: '#F59E0B' }}>
                      {ema50Val !== undefined ? formatPrice(ema50Val) : '—'}
                    </span>
                    <button
                      type="button"
                      className="tv-ind-close"
                      title="隐藏 EMA 50"
                      onClick={() => onToggleIndicator('ema50')}
                    >
                      <X size={11} strokeWidth={1.8} />
                    </button>
                  </div>
                )}
                {indicators.ema200 && (
                  <div className="tv-ind-chip">
                    <span className="tv-ind-name">EMA 200</span>
                    <span className="tv-ind-val" style={{ color: '#8B5CF6' }}>
                      {ema200Val !== undefined ? formatPrice(ema200Val) : '—'}
                    </span>
                    <button
                      type="button"
                      className="tv-ind-close"
                      title="隐藏 EMA 200"
                      onClick={() => onToggleIndicator('ema200')}
                    >
                      <X size={11} strokeWidth={1.8} />
                    </button>
                  </div>
                )}
                {indicators.boll && (
                  <div className="tv-ind-chip">
                    <span className="tv-ind-name">BOLL(20,2)</span>
                    <span className="tv-ind-val" style={{ color: '#0284C7' }}>
                      {bollUpVal !== undefined ? formatPrice(bollUpVal) : '—'}
                    </span>
                    <span className="tv-ind-val" style={{ color: '#F59E0B' }}>
                      {bollMidVal !== undefined ? formatPrice(bollMidVal) : '—'}
                    </span>
                    <span className="tv-ind-val" style={{ color: '#0284C7' }}>
                      {bollLowVal !== undefined ? formatPrice(bollLowVal) : '—'}
                    </span>
                    <button
                      type="button"
                      className="tv-ind-close"
                      title="隐藏布林带"
                      onClick={() => onToggleIndicator('boll')}
                    >
                      <X size={11} strokeWidth={1.8} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Native Floating Toolbar when any drawing is selected */}
          {((activeTool === 'wave_primary' ||
            activeTool === 'wave_intermediate' ||
            activeTool === 'wave_minor' ||
            selectedDrawing?.tool_type === 'wave_label') &&
            !hideAllDrawings) && (
            <WaveDegreeBar
              activeTool={activeTool}
              activeWaveSymbol={activeWaveSymbol}
              selected={selectedDrawing?.tool_type === 'wave_label' ? selectedDrawing : null}
              fallbackColor={timeWindowColor}
              onSelectWavePreset={onSelectWavePreset}
              onUpdateDrawing={onUpdateDrawing}
              onCloneDrawing={onCloneDrawing}
              onDeleteDrawing={onDeleteDrawing}
              onToggleDrawingsLocked={onToggleDrawingsLocked}
              drawingsLocked={drawingsLocked}
            />
          )}

          {(textChrome || (selectedDrawing && selectedDrawing.tool_type !== 'wave_label' && !inlineEdit)) && !hideAllDrawings && (
            <div
              className="tv-floating-bar"
              role="toolbar"
              aria-label="选中对象悬浮工具条"
              onMouseDown={(e) => {
                if (inlineEdit) e.preventDefault();
              }}
            >
              <div className="tv-float-swatches">
                {FLOAT_SWATCHES.map((sw) => {
                  const activeColor = (textChrome?.color ?? selectedDrawing?.color ?? '').toUpperCase();
                  return (
                  <button
                    key={sw.color}
                    type="button"
                    className={`tv-float-swatch ${
                      activeColor === sw.color.toUpperCase() ? 'active' : ''
                    }`}
                    title={sw.label}
                    onClick={() => handleFloatingColorPick(sw.color)}
                  >
                    <span className="tv-dot" style={{ background: sw.color }} />
                  </button>
                  );
                })}
              </div>
              <span className="tv-float-sep" />
              {textChrome ? (
                <>
                  {TEXT_FONT_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={`tv-float-style-btn ${textChrome.fontSize === size ? 'active' : ''}`}
                      title={`${size}px`}
                      onClick={() => handleTextFontSize(size)}
                    >
                      {size}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`tv-float-style-btn ${textChrome.fontWeight === 700 ? 'active' : ''}`}
                    title="加粗"
                    onClick={handleTextBold}
                  >
                    B
                  </button>
                </>
              ) : selectedDrawing ? (
                <>
                  {LINE_WIDTHS.map((width) => (
                    <button
                      key={width}
                      type="button"
                      className={`tv-float-style-btn ${
                        (selectedDrawing.line_width ?? 1) === width ? 'active' : ''
                      }`}
                      title={`${width}px`}
                      onClick={() => void onUpdateDrawing(selectedDrawing.id, { line_width: width })}
                    >
                      {width}px
                    </button>
                  ))}
                  <span className="tv-float-sep" />
                  {LINE_STYLE_CYCLE.map((style) => (
                    <button
                      key={style}
                      type="button"
                      className={`tv-float-style-btn ${selectedDrawing.line_style === style ? 'active' : ''}`}
                      title={style === 'solid' ? '实线' : style === 'dashed' ? '虚线' : '点线'}
                      onClick={() => void onUpdateDrawing(selectedDrawing.id, { line_style: style })}
                    >
                      {style === 'solid' ? '实线' : style === 'dashed' ? '虚线' : '点线'}
                    </button>
                  ))}
                </>
              ) : null}
              {selectedDrawing && (!inlineEdit || inlineEdit.drawing?.id === selectedDrawing.id) && (
                <>
                  <span className="tv-float-sep" />
                  <button
                    type="button"
                    className="tv-float-icon-btn"
                    title="克隆"
                    onClick={() => void onCloneDrawing(selectedDrawing)}
                  >
                    <Copy size={14} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    className={`tv-float-icon-btn ${drawingsLocked ? 'active' : ''}`}
                    title={drawingsLocked ? '解锁绘图' : '锁定绘图'}
                    onClick={onToggleDrawingsLocked}
                  >
                    <Lock size={14} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    className="tv-float-icon-btn danger"
                    title="删除"
                    onClick={() => {
                      cancelInlineRef.current();
                      void onDeleteDrawing(selectedDrawing.id);
                    }}
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                  </button>
                </>
              )}
            </div>
          )}

          {/* Active Drawing Tool Hint Pill (Bottom-Center) */}
          {toolHint && (
            <div className="tv-tool-hint">
              <span className="tv-dot" style={{ background: '#2962FF' }} />
              <span>{toolHint}</span>
              <button
                type="button"
                className="tv-tool-hint-exit"
                onClick={() => onSelectTool('select')}
              >
                退出 (Esc)
              </button>
            </div>
          )}

          {/* Classic TradingView Hover Bottom-Center Chart Nav Controls */}
          {!toolHint && candles.length > 0 && (
            <div className="tv-nav-controls" role="group" aria-label="图表快捷缩放与平移">
              <button
                type="button"
                className="tv-nav-btn"
                title="缩小"
                onClick={() => handleZoomStep(1.25)}
              >
                <Minus size={14} strokeWidth={1.6} />
              </button>
              <button
                type="button"
                className="tv-nav-btn"
                title="放大"
                onClick={() => handleZoomStep(0.8)}
              >
                <Plus size={14} strokeWidth={1.6} />
              </button>
              <span className="tv-nav-sep" />
              <button
                type="button"
                className="tv-nav-btn"
                title="向左平移"
                onClick={() => handlePanStep(-18)}
              >
                <ChevronLeft size={14} strokeWidth={1.6} />
              </button>
              <button
                type="button"
                className="tv-nav-btn"
                title="向右平移"
                onClick={() => handlePanStep(18)}
              >
                <ChevronRight size={14} strokeWidth={1.6} />
              </button>
              <span className="tv-nav-sep" />
              <button
                type="button"
                className="tv-nav-btn"
                title="重置图表视图（时间与价格）"
                onClick={handleResetZoom}
              >
                <RotateCcw size={13} strokeWidth={1.6} />
              </button>
            </div>
          )}

          {/* TradingView lightweight-charts v5 mount */}
          <div className="chart-mount" ref={mountRef} />

          {/* High-DPI Canvas 2D Elliott Wave overlay */}
          <canvas className="drawing-canvas-overlay" ref={overlayCanvasRef} />
          <span className="tv-wl-mark" aria-hidden="true">WL</span>
          {lastTag && (
            <div
              className={`tv-last-tag ${lastTag.up ? 'up' : 'down'}`}
              style={{ top: lastTag.y, left: lastTag.left }}
            >
              <div className="tv-last-price">{lastTag.price}</div>
              {lastTag.countdown ? <div className="tv-last-count">{lastTag.countdown}</div> : null}
            </div>
          )}

          {inlineEdit && editorPos && inlineEdit.kind === 'text' && textLayout && (
            <textarea
              ref={(node) => {
                textAreaRef.current = node;
                if (node && node.dataset.armed !== '1') {
                  node.dataset.armed = '1';
                  node.focus();
                  const len = node.value.length;
                  node.setSelectionRange(len, len);
                }
              }}
              key={inlineEdit.drawing?.id ?? `${inlineEdit.point.time}-${inlineEdit.point.price}`}
              className={`inline-text-editor${textLayout.hasFill ? ' has-fill' : ''}`}
              style={{
                left: textLayout.x,
                top: textLayout.y,
                width: textLayout.width,
                height: textLayout.height,
                padding: `${textLayout.padY}px ${textLayout.padX}px`,
                font: textFont(inlineEdit.fontSize, inlineEdit.fontWeight),
                lineHeight: `${textLayout.lineHeight}px`,
                color: inlineEdit.color,
                background: textLayout.hasFill ? TEXT_BOX_FILL : 'transparent',
              }}
              value={inlineEdit.value}
              spellCheck={false}
              onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
              onBlur={(e) => {
                const next = e.relatedTarget as HTMLElement | null;
                if (next?.closest('.tv-floating-bar') || next?.closest('.inline-text-editor')) return;
                commitInlineRef.current();
              }}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
                skipNextEnterRef.current = true;
                window.setTimeout(() => {
                  skipNextEnterRef.current = false;
                }, 40);
              }}
              onKeyDown={(e) => {
                const composing =
                  composingRef.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  if (composing) return;
                  e.preventDefault();
                  commitInlineRef.current();
                  return;
                }
                if (e.key === 'Enter' && (composing || skipNextEnterRef.current)) {
                  skipNextEnterRef.current = false;
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  cancelInlineRef.current();
                }
              }}
            />
          )}

          {inlineEdit && editorPos && inlineEdit.kind === 'plain' && (
            <input
              className="inline-text-editor has-fill"
              autoFocus
              style={{
                left: editorPos.x,
                top: inlineEdit.toolType === 'price_target' ? editorPos.y - 26 : editorPos.y,
                width: inlineEdit.toolType === 'price_target' ? 132 : 180,
                height: 28,
                padding: '0 8px',
                color: inlineEdit.color,
                background: TEXT_BOX_FILL,
              }}
              value={inlineEdit.value}
              onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
              onBlur={() => commitInlineRef.current()}
              onKeyDown={(e) => {
                const composing =
                  composingRef.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
                if (e.key === 'Enter') {
                  if (composing || skipNextEnterRef.current) {
                    skipNextEnterRef.current = false;
                    return;
                  }
                  e.preventDefault();
                  commitInlineRef.current();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  cancelInlineRef.current();
                }
              }}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
                skipNextEnterRef.current = true;
                window.setTimeout(() => {
                  skipNextEnterRef.current = false;
                }, 40);
              }}
            />
          )}

          {showJumpLatest && (
            <button type="button" className="tv-jump-latest" title="回到最新 K 线" onClick={scrollToLatest}>
              &gt;&gt;
            </button>
          )}

          {loading && candles.length === 0 && (
            <div className="chart-status-overlay">
              <span>正在加载 {symbol} {formatTimeframeLabel(timeframe)} K 线...</span>
            </div>
          )}

          {error && candles.length === 0 && (
            <div className="chart-status-overlay">
              <div style={{ fontWeight: 600, color: '#F23645' }}>行情加载失败</div>
              <div style={{ fontSize: 12, color: '#787B86' }}>{error}</div>
              <button type="button" className="tv-retry-btn" onClick={onRetryLoad}>
                重新请求
              </button>
            </div>
          )}
        </div>

        {/* Bottom 28px Quick Range Bar + UTC+8 Clock + Native TradingView % / log / 自动 */}
        <footer className="tv-bottombar">
          <div className="tv-range-group" role="group" aria-label="日期范围">
            {QUICK_RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                className={`tv-range-btn ${activeRange === r.key ? 'active' : ''}`}
                title={r.title}
                onClick={() => handleSelectQuickRange(r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="tv-bottombar-right">
            <span className="tv-chart-credit">Charting by TradingView</span>
            <span className="tv-clock">{formatUtc8Clock(clockNow)}</span>
            <span className="tv-vdivider" style={{ height: 14, margin: '0 4px' }} />
            <button
              type="button"
              className={`tv-scale-btn ${priceScaleMode === 'percent' ? 'active' : ''}`}
              title="百分比坐标 (Alt+P)"
              onClick={() => setPriceScaleMode((m) => (m === 'percent' ? 'normal' : 'percent'))}
            >
              %
            </button>
            <button
              type="button"
              className={`tv-scale-btn ${priceScaleMode === 'log' ? 'active' : ''}`}
              title="对数坐标 (Alt+L)"
              onClick={() => setPriceScaleMode((m) => (m === 'log' ? 'normal' : 'log'))}
            >
              log
            </button>
            <button
              type="button"
              className={`tv-scale-btn ${autoScaleOn ? 'active' : ''}`}
              title={autoScaleOn ? '关闭自动贴合，进入自由缩放' : '自动贴合价格 (Alt+R)'}
              onClick={() => {
                if (autoScaleOn) setAutoScaleOn(false);
                else fitPriceScale();
              }}
            >
              auto
            </button>
            <button
              ref={gearRef}
              type="button"
              className={`tv-scale-gear ${scaleMenu ? 'active' : ''}`}
              title="价格坐标设置"
              aria-label="价格坐标设置"
              onClick={() => {
                if (scaleMenu) {
                  setScaleMenu(null);
                  return;
                }
                const rect = gearRef.current?.getBoundingClientRect();
                if (!rect) return;
                setScaleMenu({ x: rect.right, y: rect.top });
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M8 1.7 12.9 4.5v7L8 14.3 3.1 11.5v-7L8 1.7z" />
                <circle cx="8" cy="8" r="2.05" />
              </svg>
            </button>
          </div>
        </footer>

        {scaleMenu && (
          <div
            className="tv-scale-menu"
            style={{
              left: Math.max(8, Math.min(scaleMenu.x, window.innerWidth - 12)),
              top: scaleMenu.y > 280 ? scaleMenu.y - 6 : scaleMenu.y + 6,
              transform: scaleMenu.y > 280 ? 'translate(-100%, -100%)' : 'translate(-100%, 0)',
            }}
            role="menu"
          >
            <button
              type="button"
              onClick={() => {
                if (autoScaleOn) setAutoScaleOn(false);
                else fitPriceScale();
                setScaleMenu(null);
              }}
            >
              <span className="tv-scale-check">{autoScaleOn ? '✓' : ''}</span>
              <span>自动 (调整数据适于屏幕)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLockPriceRatio((on) => {
                  const next = !on;
                  lockRatioRef.current = next;
                  if (next) {
                    autoScaleRef.current = false;
                    setAutoScaleOn(false);
                    requestAnimationFrame(() => rememberLockSpan());
                  }
                  return next;
                });
                setScaleMenu(null);
              }}
            >
              <span className="tv-scale-check">{lockPriceRatio ? '✓' : ''}</span>
              <span>锁定价格对K线比例</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInvertScale((value) => !value);
                setScaleMenu(null);
              }}
            >
              <span className="tv-scale-check">{invertScale ? '✓' : ''}</span>
              <span>翻转价格坐标</span>
              <span className="tv-scale-hint">Alt+I</span>
            </button>
            <div className="tv-scale-sep" />
            {(
              [
                ['normal', '常规', ''],
                ['percent', '百分比', 'Alt+P'],
                ['indexed', '基准100', ''],
                ['log', '对数', 'Alt+L'],
              ] as const
            ).map(([mode, label, hint]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setPriceScaleMode(mode);
                  setScaleMenu(null);
                }}
              >
                <span className="tv-scale-check">{priceScaleMode === mode ? '✓' : ''}</span>
                <span>{label}</span>
                {hint ? <span className="tv-scale-hint">{hint}</span> : null}
              </button>
            ))}
          </div>
        )}

        {/* Right-click Context Menu */}
        {contextMenu && (
          <div
            className="context-menu"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {contextMenu.drawing.tool_type === 'wave_label' && (
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  const target = contextMenu.drawing;
                  const p0 = target.points[0];
                  setContextMenu(null);
                  if (!p0) return;
                  const nextPlacement = p0.placement === 'below' ? 'above' : 'below';
                  void onUpdateDrawing(target.id, {
                    points: [{ ...p0, placement: nextPlacement }],
                  });
                }}
              >
                <ArrowUpDown size={14} strokeWidth={1.5} />
                <span>切换上方 / 下方标注</span>
              </button>
            )}

            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = contextMenu.drawing;
                setContextMenu(null);
                void onCloneDrawing(target);
              }}
            >
              <Copy size={14} strokeWidth={1.5} />
              <span>克隆</span>
            </button>

            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = contextMenu.drawing;
                setContextMenu(null);
                void onUpdateDrawing(target.id, { locked: !target.locked });
              }}
            >
              {contextMenu.drawing.locked ? (
                <LockOpen size={14} strokeWidth={1.5} />
              ) : (
                <Lock size={14} strokeWidth={1.5} />
              )}
              <span>{contextMenu.drawing.locked ? '解锁' : '锁定'}</span>
            </button>

            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = contextMenu.drawing;
                setContextMenu(null);
                void onUpdateDrawing(target.id, { visible: false });
              }}
            >
              <EyeOff size={14} strokeWidth={1.5} />
              <span>隐藏</span>
            </button>

            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = contextMenu.drawing;
                const zs = drawingsRef.current.map((d) => d.z_index ?? 0);
                const next = (zs.length ? Math.max(...zs) : 0) + 1;
                setContextMenu(null);
                void onUpdateDrawing(target.id, { z_index: next });
              }}
            >
              <ArrowUpToLine size={14} strokeWidth={1.5} />
              <span>置于顶层</span>
            </button>

            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = contextMenu.drawing;
                const zs = drawingsRef.current.map((d) => d.z_index ?? 0);
                const next = (zs.length ? Math.min(...zs) : 0) - 1;
                setContextMenu(null);
                void onUpdateDrawing(target.id, { z_index: next });
              }}
            >
              <ArrowDownToLine size={14} strokeWidth={1.5} />
              <span>置于底层</span>
            </button>

            <div className="context-menu-sep" />

            <button
              type="button"
              className="context-menu-item danger"
              onClick={() => {
                const target = contextMenu.drawing;
                setContextMenu(null);
                void onDeleteDrawing(target.id);
              }}
            >
              <Trash2 size={14} strokeWidth={1.5} />
              <span>删除</span>
            </button>
          </div>
        )}

      </main>
    );
  }
);
