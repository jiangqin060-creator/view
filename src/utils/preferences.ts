import type { ChartAppearanceSettings } from '../components/ChartSettingsModal';
import { TIMEFRAMES } from '../constants/waveSpec';
import type { BarStyle, CursorMode, SymbolKey, Timeframe } from '../types/chart';
import type { MagnetMode } from './coordinates';
import { DEFAULT_INDICATORS, type IndicatorConfig } from './indicators';

const STORAGE_KEY = 'wave-lab-prefs-v1';

export interface WaveLabPrefs {
  symbol: SymbolKey;
  timeframe: Timeframe;
  barStyle: BarStyle;
  indicators: IndicatorConfig;
  appearance: ChartAppearanceSettings;
  magnetMode: MagnetMode;
  filterByTimeframe: boolean;
  cursorMode: CursorMode;
  chromeRev: number;
}

const CHROME_REV = 2;

const TIMEFRAME_KEYS = new Set<string>(TIMEFRAMES.map((item) => item.key));
const BAR_STYLES = new Set<BarStyle>(['candles', 'hollow', 'bars', 'line']);
const MAGNETS = new Set<MagnetMode>(['off', 'weak', 'strong']);
const CURSORS = new Set<CursorMode>(['crosshair', 'horizontal', 'vertical', 'dot', 'arrow', 'magic']);

export function loadPrefs(): Partial<WaveLabPrefs> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<WaveLabPrefs>;
    const next: Partial<WaveLabPrefs> = {};
    if (typeof parsed.symbol === 'string') {
      const saved = parsed.symbol.trim().toUpperCase();
      if (saved === 'BTCUSDT' || saved === 'GOLD' || /^\d{6}$/.test(saved)) next.symbol = saved;
    }
    if (parsed.timeframe && TIMEFRAME_KEYS.has(parsed.timeframe)) next.timeframe = parsed.timeframe;
    if (parsed.barStyle && BAR_STYLES.has(parsed.barStyle)) next.barStyle = parsed.barStyle;
    if (parsed.magnetMode && MAGNETS.has(parsed.magnetMode)) next.magnetMode = parsed.magnetMode;
    if (parsed.cursorMode && CURSORS.has(parsed.cursorMode)) next.cursorMode = parsed.cursorMode;
    if (typeof parsed.filterByTimeframe === 'boolean') next.filterByTimeframe = parsed.filterByTimeframe;
    const chromeCurrent = parsed.chromeRev === CHROME_REV;
    if (parsed.indicators && typeof parsed.indicators === 'object' && chromeCurrent) {
      next.indicators = { ...DEFAULT_INDICATORS, ...parsed.indicators };
    } else if (!chromeCurrent) {
      next.indicators = { ...DEFAULT_INDICATORS };
    }
    if (parsed.appearance && typeof parsed.appearance === 'object') {
      next.appearance = chromeCurrent
        ? parsed.appearance
        : { ...parsed.appearance, showWatermark: false };
    }
    next.chromeRev = CHROME_REV;
    return next;
  } catch {
    return {};
  }
}

export function savePrefs(prefs: WaveLabPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or a full disk should not break the chart.
  }
}
