import type {
  ChartDrawing,
  LayerLevel,
  ObjectTreeGroupKey,
  SymbolKey,
  Timeframe,
} from '../types/chart';

export const WAVE_COLORS = {
  primary: '#0284C7',      // 海蓝色 - 主要级别 (22px)
  intermediate: '#131722', // 纯黑 - 中等级别 (19px)
  minor: '#15803D',        // 翠绿 - 次等级别 (16px)
  unconfirmed: '#787B86',  // 中性灰 - 未确认推演浪
  auxiliary: '#131722',    // 纯黑 - 形态辅助线
  invalidation: '#DC2626', // 砖红色 - 止损/失效位红虚线
} as const;

export const TV_COLORS = {
  bg: '#FFFFFF',
  hover: '#F0F3FA',
  selected: '#E3EFFD',
  border: '#E0E3EB',
  grid: '#F2F4F8',
  textPrimary: '#131722',
  textSecondary: '#787B86',
  disabled: '#B2B5BE',
  accent: '#2962FF',
  up: '#089981',
  down: '#F23645',
} as const;

export const WAVE_SEQUENCES = {
  primary: {
    impulse: ['I', 'II', 'III', 'IV', 'V'],
    corrective: ['A', 'B', 'C'],
    complex: ['W', 'X', 'Y'],
  },
  intermediate: {
    impulse: ['(1)', '(2)', '(3)', '(4)', '(5)'],
    corrective: ['(a)', '(b)', '(c)'],
    complex: ['(w)', '(x)', '(y)'],
  },
  minor: {
    impulse: ['1', '2', '3', '4', '5'],
    corrective: ['a', 'b', 'c'],
    complex: ['w', 'x', 'y'],
  },
} as const;

export const WAVE_CHIPS = {
  primary: ['I', 'II', 'III', 'IV', 'V', 'A', 'B', 'C', 'W', 'X', 'Y'],
  intermediate: ['(1)', '(2)', '(3)', '(4)', '(5)', '(a)', '(b)', '(c)', '(w)', '(x)', '(y)'],
  minor: ['1', '2', '3', '4', '5', 'a', 'b', 'c', 'w', 'x', 'y'],
} as const;

export type WaveDegree = 'primary' | 'intermediate' | 'minor';

export function waveLabelFontSize(level: string | undefined): number {
  if (level === 'primary') return 22;
  if (level === 'intermediate') return 19;
  return 16;
}

const WAVE_DEGREE_ROWS: ReadonlyArray<readonly (readonly string[])[]> = [
  [WAVE_SEQUENCES.primary.impulse, WAVE_SEQUENCES.intermediate.impulse, WAVE_SEQUENCES.minor.impulse],
  [WAVE_SEQUENCES.primary.corrective, WAVE_SEQUENCES.intermediate.corrective, WAVE_SEQUENCES.minor.corrective],
  [WAVE_SEQUENCES.primary.complex, WAVE_SEQUENCES.intermediate.complex, WAVE_SEQUENCES.minor.complex],
];

const DEGREE_INDEX: Record<WaveDegree, number> = {
  primary: 0,
  intermediate: 1,
  minor: 2,
};

export function parseWaveLabel(raw: string): { base: string; suffix: '' | '?' | 'or a' | 'or 1' } {
  const text = raw.trim();
  const orMatch = text.match(/^(.*?)(?:\s+or\s+(a|1))\s*$/i);
  if (orMatch) {
    const base = orMatch[1].replace(/\?+$/g, '').trim();
    return { base, suffix: orMatch[2].toLowerCase() === '1' ? 'or 1' : 'or a' };
  }
  if (/\?$/.test(text)) return { base: text.replace(/\?+$/g, '').trim(), suffix: '?' };
  return { base: text, suffix: '' };
}

export function composeWaveLabel(base: string, suffix: '' | '?' | 'or a' | 'or 1'): string {
  const clean = base.trim();
  if (!clean) return suffix === '?' ? '?' : suffix;
  if (suffix === '?') return `${clean}?`;
  if (suffix) return `${clean} ${suffix}`;
  return clean;
}

export function relocateWaveBase(base: string, level: WaveDegree): string {
  const clean = base.trim();
  for (const rows of WAVE_DEGREE_ROWS) {
    for (const row of rows) {
      const index = row.indexOf(clean);
      if (index === -1) continue;
      return rows[DEGREE_INDEX[level]][index] ?? rows[DEGREE_INDEX[level]][0];
    }
  }
  return WAVE_SEQUENCES[level].impulse[0];
}

export const UNCONFIRMED_CHIPS = {
  primary: ['I?', 'II?', 'III?', 'IV?', 'V?', 'A?', 'B?', 'C?'],
  intermediate: ['(1)?', '(2)?', '(3)?', '(4)?', '(5)?'],
  minor: ['1?', '2?', '3?', '4?', '5?'],
} as const;

export const PRICE_TARGET_PRESETS = [
  '0.382',
  '0.5',
  '0.618',
  '1.0',
  '1.618',
  '2.618',
  '0.62W1RET',
  '1WaATP',
] as const;

export const FIB_RETRACEMENT_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

const FIB_RETRACEMENT_COLOR: Record<string, string> = {
  '0': '#787B86',
  '0.236': '#F23645',
  '0.382': '#FF9800',
  '0.5': '#4CAF50',
  '0.618': '#089981',
  '0.786': '#00BCD4',
  '1': '#787B86',
};

export function fibRetracementColor(level: number): string {
  return FIB_RETRACEMENT_COLOR[String(level)] ?? '#787B86';
}

export function fibExtensionColor(level: number): string {
  if (level === 0.618) return '#089981';
  if (level === 1 || level === 1.0) return '#2962FF';
  if (level === 1.272) return '#FF9800';
  if (level === 1.618) return '#F23645';
  if (level === 2.618) return '#9C27B0';
  return '#787B86';
}

export const FIB_EXTENSION_LEVELS = [0.618, 1.0, 1.272, 1.618, 2.618] as const;

export const TIME_WINDOW_COLOR_OPTIONS: Array<{
  level: 'primary' | 'intermediate' | 'minor';
  label: string;
  color: string;
}> = [
  { level: 'primary', label: '海蓝主浪', color: WAVE_COLORS.primary },
  { level: 'intermediate', label: '纯黑中浪', color: WAVE_COLORS.intermediate },
  { level: 'minor', label: '翠绿次浪', color: WAVE_COLORS.minor },
];

export const OBJECT_TREE_GROUPS: Array<{
  key: ObjectTreeGroupKey;
  title: string;
  dotColor: string;
}> = [
  {
    key: 'primary',
    title: '主要级别 · 海蓝 (I–V / A–C)',
    dotColor: WAVE_COLORS.primary,
  },
  {
    key: 'intermediate',
    title: '中等级别 · 黑色 ((1)–(5))',
    dotColor: WAVE_COLORS.intermediate,
  },
  {
    key: 'minor',
    title: '次等级别 · 绿色 (1–5)',
    dotColor: WAVE_COLORS.minor,
  },
  {
    key: 'auxiliary',
    title: '推演与辅助 · 灰色 / 止损 / 目标',
    dotColor: WAVE_COLORS.unconfirmed,
  },
];

export const SYMBOLS: Array<{
  key: SymbolKey;
  shortName: string;
  fullName: string;
  venue: string;
  description: string;
  precision: number;
  group: 'crypto' | 'commodity' | 'cn';
}> = [
  {
    key: 'BTCUSDT',
    shortName: 'BTCUSDT',
    fullName: 'BTC/USDT',
    venue: 'Binance',
    description: '比特币',
    precision: 2,
    group: 'crypto',
  },
  {
    key: 'GOLD',
    shortName: 'GOLD',
    fullName: 'GOLD',
    venue: 'GC=F',
    description: '现货黄金',
    precision: 2,
    group: 'commodity',
  },
  {
    key: '000001',
    shortName: '000001',
    fullName: '上证指数',
    venue: 'SSE',
    description: '上证指数',
    precision: 2,
    group: 'cn',
  },
  {
    key: '000688',
    shortName: '000688',
    fullName: '科创50',
    venue: 'SSE',
    description: '科创50',
    precision: 2,
    group: 'cn',
  },
  {
    key: '399006',
    shortName: '399006',
    fullName: '创业板指',
    venue: 'SZSE',
    description: '创业板指',
    precision: 2,
    group: 'cn',
  },
];

export const TIMEFRAMES: Array<{
  key: Timeframe;
  label: string;
  group: '分钟' | '小时' | '日及以上';
  seconds: number;
}> = [
  { key: '1m', label: '1分', group: '分钟', seconds: 60 },
  { key: '5m', label: '5分', group: '分钟', seconds: 300 },
  { key: '15m', label: '15分', group: '分钟', seconds: 900 },
  { key: '30m', label: '30分', group: '分钟', seconds: 1800 },
  { key: '1h', label: '1小时', group: '小时', seconds: 3600 },
  { key: '2h', label: '2小时', group: '小时', seconds: 7200 },
  { key: '4h', label: '4小时', group: '小时', seconds: 14400 },
  { key: '6h', label: '6小时', group: '小时', seconds: 21600 },
  { key: '12h', label: '12小时', group: '小时', seconds: 43200 },
  { key: '1d', label: '日', group: '日及以上', seconds: 86400 },
  { key: '1w', label: '周', group: '日及以上', seconds: 7 * 86400 },
  { key: '1M', label: '月', group: '日及以上', seconds: 30 * 86400 },
];

/** Bottom date-range buttons switch the chart onto these timeframes. */
export const RANGE_TIMEFRAME: Record<string, Timeframe> = {
  '1D': '15m',
  '5D': '1h',
  '1M': '2h',
  '3M': '4h',
  '6M': '1d',
  YTD: '1d',
  '1Y': '1d',
  '5Y': '1d',
  ALL: '1d',
};

/** Bar counts for spans that are a fixed window ending at the latest bar. */
export const RANGE_BAR_COUNTS: Record<string, number> = {
  '1D': 96,
  '5D': 120,
  '1M': 360,
  '3M': 540,
  '6M': 180,
  '1Y': 365,
};

export const QUICK_RANGES: Array<{
  key: string;
  label: string;
  title: string;
}> = [
  { key: '1D', label: '1D', title: '1天' },
  { key: '5D', label: '5D', title: '5天' },
  { key: '1M', label: '1M', title: '1个月' },
  { key: '3M', label: '3M', title: '3个月' },
  { key: '6M', label: '6M', title: '6个月' },
  { key: 'YTD', label: 'YTD', title: '今年至今' },
  { key: '1Y', label: '1Y', title: '1年' },
  { key: '5Y', label: '5Y', title: '5年' },
  { key: 'ALL', label: 'All', title: '全部数据' },
];

/** Start time for a TradingView-style date range, ending at the last bar. */
export function quickRangeStart(key: string, endSec: number): number | null {
  if (key === 'ALL') return null;
  if (key === 'YTD') {
    const shifted = new Date((endSec + 8 * 3600) * 1000);
    const year = shifted.getUTCFullYear();
    return Math.floor(Date.UTC(year, 0, 1) / 1000) - 8 * 3600;
  }
  const months: Record<string, number> = { '1M': 1, '3M': 3, '6M': 6 };
  if (months[key]) {
    const date = new Date(endSec * 1000);
    date.setUTCMonth(date.getUTCMonth() - months[key]);
    return Math.floor(date.getTime() / 1000);
  }
  const days: Record<string, number> = { '1D': 1, '5D': 5, '1Y': 365, '5Y': 365 * 5 };
  const span = days[key];
  if (!span) return null;
  return endSec - span * 86400;
}

export function getTimeframeSeconds(tf: Timeframe): number {
  return TIMEFRAMES.find((t) => t.key === tf)?.seconds ?? 14400;
}

export function formatTimeframeLabel(tf: string): string {
  return TIMEFRAMES.find((item) => item.key === tf)?.label ?? tf;
}

export function inferWaveLevelFromLabel(rawLabel: string): 'primary' | 'intermediate' | 'minor' {
  const clean = rawLabel.replace(/\?+$/g, '').trim();
  if (/^(I|II|III|IV|V|A|B|C|W|X|Y)$/.test(clean)) {
    return 'primary';
  }
  if (/^\(([1-5]|[a-cA-Cw-yW-Y])\)$/.test(clean)) {
    return 'intermediate';
  }
  if (/^([1-5]|[a-cw-y])$/.test(clean)) {
    return 'minor';
  }
  if (clean.startsWith('(') && clean.endsWith(')')) return 'intermediate';
  if (clean === clean.toUpperCase() && /[A-Z]/.test(clean)) return 'primary';
  return 'minor';
}

export function promoteUnconfirmedWave(
  labelText: string,
  targetLevel?: 'primary' | 'intermediate' | 'minor'
): {
  layer_level: 'primary' | 'intermediate' | 'minor';
  color: string;
  label_text: string;
} {
  const cleanLabel = labelText.replace(/\?+$/g, '').trim() || 'I';
  const level = targetLevel ?? inferWaveLevelFromLabel(cleanLabel);
  return {
    layer_level: level,
    color: WAVE_COLORS[level],
    label_text: cleanLabel,
  };
}

/** Smart Elliott Wave sequence progression (I→II→III→IV→V, A→B→C, W→X→Y) */
export function getNextWaveSymbol(current: string, isUnconfirmed = false): string {
  const clean = current.replace(/\?+$/g, '').trim();
  const suffix = isUnconfirmed ? '?' : '';

  const allFamilies: ReadonlyArray<readonly string[]> = [
    WAVE_SEQUENCES.primary.impulse,
    WAVE_SEQUENCES.primary.corrective,
    WAVE_SEQUENCES.primary.complex,
    WAVE_SEQUENCES.intermediate.impulse,
    WAVE_SEQUENCES.intermediate.corrective,
    WAVE_SEQUENCES.intermediate.complex,
    WAVE_SEQUENCES.minor.impulse,
    WAVE_SEQUENCES.minor.corrective,
    WAVE_SEQUENCES.minor.complex,
  ];

  for (const seq of allFamilies) {
    const idx = seq.indexOf(clean);
    if (idx !== -1) {
      return `${seq[(idx + 1) % seq.length]}${suffix}`;
    }
  }
  return current;
}

export function getObjectTreeGroup(drawing: ChartDrawing): ObjectTreeGroupKey {
  if (drawing.tool_type === 'wave_label') {
    if (drawing.layer_level === 'primary') return 'primary';
    if (drawing.layer_level === 'intermediate') return 'intermediate';
    if (drawing.layer_level === 'minor') return 'minor';
    return 'auxiliary';
  }
  return 'auxiliary';
}

export function isUnconfirmedDrawing(drawing: ChartDrawing): boolean {
  return drawing.layer_level === 'unconfirmed' || drawing.label_text.trim().endsWith('?');
}

export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return '—';
  const abs = Math.abs(price);
  if (abs >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function formatVolume(vol?: number): string {
  if (vol === undefined || !Number.isFinite(vol)) return '—';
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return vol.toFixed(2);
}

export function formatShortDate(unixSeconds: number, includeTime = false): string {
  const d = new Date(unixSeconds * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  if (!includeTime) return `${mm}/${dd}`;
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

export function formatFullDateTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function formatDuration(seconds: number): string {
  const abs = Math.abs(seconds);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  if (days > 0) return hours > 0 ? `${days}天 ${hours}时` : `${days}天`;
  if (hours > 0) return mins > 0 ? `${hours}时 ${mins}分` : `${hours}小时`;
  return `${mins}分`;
}

export function formatObjectRowTitle(drawing: ChartDrawing): string {
  const p0 = drawing.points?.[0];
  if (drawing.tool_type === 'wave_label') {
    const sym = drawing.label_text || '?';
    switch (drawing.layer_level) {
      case 'primary':
        return `海蓝主浪 · ${sym}`;
      case 'intermediate':
        return `黑色中浪 · ${sym}`;
      case 'minor':
        return `绿色次浪 · ${sym}`;
      case 'unconfirmed':
        return `推演浪 · ${sym}`;
      default:
        return `波浪 · ${sym}`;
    }
  }
  if (drawing.tool_type === 'invalidation') {
    const priceStr = p0 ? formatPrice(p0.price) : '';
    return `止损/失效 · ${priceStr}`;
  }
  if (drawing.tool_type === 'price_target') {
    const tag = drawing.label_text || '';
    const priceStr = p0 ? formatPrice(p0.price) : '';
    return tag ? `目标 ${tag} · ${priceStr}` : `价格目标 · ${priceStr}`;
  }
  if (drawing.tool_type === 'fib_retracement') {
    return drawing.label_text ? `斐波那契回撤 · ${drawing.label_text}` : '斐波那契回撤';
  }
  if (drawing.tool_type === 'fib_extension') {
    return drawing.label_text ? `趋势扩展 · ${drawing.label_text}` : '斐波那契扩展';
  }
  if (drawing.tool_type === 'time_window') {
    const dateStr = p0 ? formatShortDate(p0.time, false) : '';
    const extra = drawing.label_text ? ` ${drawing.label_text}` : '';
    return `时间窗 · ${dateStr}${extra}`;
  }
  if (drawing.tool_type === 'channel') {
    return drawing.label_text ? `平行通道 · ${drawing.label_text}` : '平行通道';
  }
  if (drawing.tool_type === 'rect_zone') {
    return drawing.label_text ? `矩形区间 · ${drawing.label_text}` : '矩形区间';
  }
  if (drawing.tool_type === 'triangle_pattern') {
    return drawing.label_text ? `三角形态 · ${drawing.label_text}` : '三角形态框';
  }
  if (drawing.tool_type === 'brush') {
    return drawing.label_text ? `画笔 · ${drawing.label_text}` : '画笔标记';
  }
  if (
    drawing.tool_type === 'text_note' ||
    drawing.tool_type === 'price_note' ||
    drawing.tool_type === 'pin_anchor' ||
    drawing.tool_type === 'table_note' ||
    drawing.tool_type === 'callout' ||
    drawing.tool_type === 'comment' ||
    drawing.tool_type === 'price_label' ||
    drawing.tool_type === 'signpost' ||
    drawing.tool_type === 'flag_mark' ||
    drawing.tool_type === 'image_content' ||
    drawing.tool_type === 'tweet_post' ||
    drawing.tool_type === 'idea_content' ||
    drawing.tool_type === 'emoji_mark' ||
    drawing.tool_type === 'sticker_mark' ||
    drawing.tool_type === 'icon_mark'
  ) {
    const name = getToolDisplayName(drawing.tool_type);
    return drawing.label_text ? `${name} · ${drawing.label_text}` : name;
  }
  const name = getToolDisplayName(drawing.tool_type, drawing.layer_level);
  if (
    drawing.tool_type === 'horizontal_line' ||
    drawing.tool_type === 'horizontal_ray' ||
    drawing.tool_type === 'cross_line'
  ) {
    const priceStr = p0 ? formatPrice(p0.price) : '';
    return priceStr ? `${name} · ${priceStr}` : name;
  }
  if (drawing.tool_type === 'vertical_line') {
    const dateStr = p0 ? formatShortDate(p0.time, false) : '';
    return dateStr ? `${name} · ${dateStr}` : name;
  }
  return drawing.label_text ? `${name} · ${drawing.label_text}` : name;
}

export function getToolDisplayName(toolType: ChartDrawing['tool_type'], layerLevel?: LayerLevel): string {
  switch (toolType) {
    case 'wave_label':
      return layerLevel === 'unconfirmed' ? '推演浪' : '波浪标注';
    case 'trendline':
      return '趋势线';
    case 'ray':
      return '射线';
    case 'info_line':
      return '信息线';
    case 'extended_line':
      return '延长线';
    case 'trend_angle':
      return '趋势角度';
    case 'horizontal_line':
      return '水平线';
    case 'horizontal_ray':
      return '水平射线';
    case 'vertical_line':
      return '垂直线';
    case 'cross_line':
      return '横线';
    case 'channel':
      return '平行通道';
    case 'regression_trend':
      return '回归趋势';
    case 'flat_top_bottom':
      return '平顶/平底';
    case 'disjoint_channel':
      return '不相交通道';
    case 'pitchfork':
      return '分叉线';
    case 'schiff_pitchfork':
      return '希夫干草叉';
    case 'modified_schiff_pitchfork':
      return '改良希夫干草叉';
    case 'inside_pitchfork':
      return '内部分叉线';
    case 'price_target':
      return '价格目标';
    case 'fib_retracement':
      return '斐波那契回撤';
    case 'fib_extension':
      return '斐波那契趋势扩展';
    case 'fib_channel':
      return '斐波那契通道';
    case 'fib_time_zone':
      return '斐波那契时区';
    case 'fib_speed_fan':
      return '斐波那契速度阻力扇';
    case 'fib_trend_time':
      return '斐波那契趋势时间';
    case 'fib_circles':
      return '斐波那契圈';
    case 'fib_spiral':
      return '斐波那契螺旋';
    case 'fib_speed_arcs':
      return '斐波那契速度阻力弧';
    case 'fib_wedge':
      return '斐波那契楔形';
    case 'pitchfan':
      return '倾斜扇形';
    case 'gann_box':
      return '江恩箱';
    case 'gann_square_fixed':
      return '固定江恩正方';
    case 'gann_square':
      return '江恩正方';
    case 'gann_fan':
      return '江恩扇';
    case 'pattern_xabcd':
      return 'XABCD形态';
    case 'pattern_cypher':
      return '赛福形态';
    case 'pattern_head_shoulders':
      return '头肩形态';
    case 'pattern_abcd':
      return 'ABCD形态';
    case 'pattern_triangle_abcd':
      return '三角形态';
    case 'pattern_three_drives':
      return '三驱形态';
    case 'ew_impulse':
      return '艾略特驱动浪 (12345)';
    case 'ew_correction':
      return '艾略特调整浪 (ABC)';
    case 'ew_triangle':
      return '艾略特三角波 (A·B·C·D·E)';
    case 'ew_double_combo':
      return '艾略特双重组合 (WXY)';
    case 'ew_triple_combo':
      return '艾略特三重组合浪 (W·X·Y·X·Z)';
    case 'cycle_lines':
      return '循环线';
    case 'time_cycles':
      return '时间循环';
    case 'sine_line':
      return '正弦线';
    case 'long_position':
      return '多头仓位';
    case 'short_position':
      return '空头仓位';
    case 'forecast':
      return '仓位预测';
    case 'bars_pattern':
      return 'K线形态';
    case 'ghost_feed':
      return '模拟K线';
    case 'projection':
      return '扇形';
    case 'anchored_vwap':
      return '锚定VWAP';
    case 'fixed_range_vp':
      return '固定范围成交量分布图';
    case 'anchored_vp':
      return '锚定成交量分布图';
    case 'price_range':
      return '价格范围';
    case 'date_range':
      return '日期范围';
    case 'date_price_range':
      return '日期和价格范围';
    case 'ai_range':
      return 'AI范围';
    case 'highlighter':
      return '荧光笔';
    case 'arrow_marker':
      return '箭头标记';
    case 'arrow_line':
      return '箭头';
    case 'arrow_up':
      return '向上箭头';
    case 'arrow_down':
      return '向下箭头';
    case 'rotated_rect':
      return '旋转矩形';
    case 'path_arrow':
      return '路径';
    case 'circle_shape':
      return '圆';
    case 'ellipse_shape':
      return '椭圆';
    case 'polyline_shape':
      return '折线';
    case 'arc_shape':
      return '弧形';
    case 'curve_shape':
      return '曲线';
    case 'double_curve_shape':
      return '双曲线';
    case 'invalidation':
      return '止损/失效';
    case 'time_window':
      return '时间窗';
    case 'rect_zone':
      return '矩形区间';
    case 'triangle_pattern':
      return '三角形态';
    case 'brush':
      return '画笔';
    case 'text_note':
      return '笔记';
    case 'price_note':
      return '价格笔记';
    case 'pin_anchor':
      return '置顶';
    case 'table_note':
      return '表格';
    case 'callout':
      return '标注';
    case 'comment':
      return '评论';
    case 'price_label':
      return '价格标签';
    case 'signpost':
      return '指示牌';
    case 'flag_mark':
      return '旗标';
    case 'image_content':
      return '图片';
    case 'tweet_post':
      return '帖子';
    case 'idea_content':
      return '观点';
    case 'emoji_mark':
      return '表情';
    case 'sticker_mark':
      return '贴纸';
    case 'icon_mark':
      return '图标';
    default:
      return toolType;
  }
}
