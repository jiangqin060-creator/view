import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearDrawings,
  createDrawing,
  deleteDrawing,
  fetchDrawings,
  fetchKlines,
  updateDrawing,
  type CreateDrawingPayload,
  type UpdateDrawingPatch,
} from './api/client';
import {
  ChartSettingsModal,
  DEFAULT_APPEARANCE,
  type ChartAppearanceSettings,
} from './components/ChartSettingsModal';
import { ChartWorkspace, type ChartWorkspaceHandle } from './components/ChartWorkspace';
import { LeftToolbar } from './components/LeftToolbar';
import {
  RightWidgetBar,
  type QuoteSummary,
  type RightDrawerTab,
} from './components/RightWidgetBar';
import { TopBar } from './components/TopBar';
import {
  getNextWaveSymbol,
  getObjectTreeGroup,
  getTimeframeSeconds,
  isUnconfirmedDrawing,
  PRICE_TARGET_PRESETS,
  SYMBOLS,
  promoteUnconfirmedWave,
  UNCONFIRMED_CHIPS,
  WAVE_CHIPS,
  WAVE_COLORS,
} from './constants/waveSpec';
import type {
  ActiveTool,
  BarStyle,
  Candle,
  ChartDrawing,
  CountScenario,
  CursorMode,
  LineStyleType,
  ObjectTreeGroupKey,
  SymbolKey,
  Timeframe,
} from './types/chart';
import type { MagnetMode } from './utils/coordinates';
import { DEFAULT_INDICATORS, type IndicatorConfig } from './utils/indicators';
import { loadPrefs, savePrefs } from './utils/preferences';
import {
  isAshareCode,
  isUnsupportedAshareTimeframe,
  loadRecentSymbols,
  pushRecentSymbol,
  saveRecentSymbols,
  type RecentSymbol,
} from './utils/symbols';
import type { ImpulseCount } from './utils/waveRules';

type HistoryEntry =
  | { type: 'create'; drawing: ChartDrawing }
  | { type: 'delete'; drawings: ChartDrawing[] }
  | { type: 'update'; id: string; before: ChartDrawing; after: ChartDrawing };

function drawingToPayload(d: ChartDrawing): CreateDrawingPayload {
  return {
    id: d.id,
    symbol: String(d.symbol || 'BTCUSDT').trim().toUpperCase(),
    timeframe: d.timeframe as Timeframe,
    layer_level: d.layer_level,
    tool_type: d.tool_type,
    color: d.color,
    line_style: d.line_style,
    line_width: d.line_width,
    font_size: d.font_size,
    font_weight: d.font_weight,
    label_text: d.label_text,
    points: d.points,
    visible: d.visible,
    scenario: d.scenario === 'alt' ? 'alt' : 'main',
    locked: Boolean(d.locked),
    z_index: d.z_index ?? 0,
  };
}

function drawingToPatch(d: ChartDrawing): UpdateDrawingPatch {
  return {
    layer_level: d.layer_level,
    color: d.color,
    line_style: d.line_style,
    line_width: d.line_width,
    font_size: d.font_size,
    font_weight: d.font_weight,
    label_text: d.label_text,
    points: d.points,
    visible: d.visible,
    scenario: d.scenario === 'alt' ? 'alt' : 'main',
    locked: Boolean(d.locked),
    z_index: d.z_index ?? 0,
  };
}

function mergeCandles(base: Candle[], incoming: Candle[]): Candle[] {
  const map = new Map<number, Candle>();
  for (const candle of base) map.set(candle.time, candle);
  for (const candle of incoming) map.set(candle.time, candle);
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

function summarizeCandles(list: Candle[]): QuoteSummary | undefined {
  if (list.length === 0) return undefined;
  const last = list[list.length - 1];
  const prev = list.length > 1 ? list[list.length - 2] : last;
  const ref = prev.close > 0 ? prev.close : last.open;
  const changeAbs = last.close - ref;
  const changePct = ref > 0 ? (changeAbs / ref) * 100 : 0;
  const recent = list.slice(-120);
  let high = recent[0].high;
  let low = recent[0].low;
  for (const candle of recent) {
    if (candle.high > high) high = candle.high;
    if (candle.low < low) low = candle.low;
  }
  return {
    price: last.close,
    changeAbs,
    changePct,
    high,
    low,
    volume: last.volume,
  };
}

export function App() {
  const [storedPrefs] = useState(() => loadPrefs());
  const [symbol, setSymbol] = useState<SymbolKey>(storedPrefs.symbol ?? 'BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>(storedPrefs.timeframe ?? '4h');
  const [barStyle, setBarStyle] = useState<BarStyle>(storedPrefs.barStyle ?? 'candles');
  const [cursorMode, setCursorMode] = useState<CursorMode>(storedPrefs.cursorMode ?? 'crosshair');
  const [indicators, setIndicators] = useState<IndicatorConfig>(
    storedPrefs.indicators ?? DEFAULT_INDICATORS
  );
  const [appearance, setAppearance] = useState<ChartAppearanceSettings>(
    storedPrefs.appearance
      ? { ...DEFAULT_APPEARANCE, ...storedPrefs.appearance }
      : DEFAULT_APPEARANCE
  );
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const [candles, setCandles] = useState<Candle[]>([]);
  const [candleSeriesKey, setCandleSeriesKey] = useState<string>('');
  const [homeToken, setHomeToken] = useState(0);
  const [quotes, setQuotes] = useState<Partial<Record<string, QuoteSummary>>>({});
  const [symbolProfiles, setSymbolProfiles] = useState<Record<string, { name: string; venue: string }>>(() => {
    const map: Record<string, { name: string; venue: string }> = {};
    for (const item of SYMBOLS) map[item.key] = { name: item.fullName, venue: item.venue };
    return map;
  });
  const [recentSymbols, setRecentSymbols] = useState<RecentSymbol[]>(() => loadRecentSymbols());
  const [dataSource, setDataSource] = useState<string>('');
  const [loadingKlines, setLoadingKlines] = useState<boolean>(true);
  const [klineError, setKlineError] = useState<string | null>(null);

  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [prevHoveredCandle, setPrevHoveredCandle] = useState<Candle | null>(null);

  const [allDrawings, setAllDrawings] = useState<ChartDrawing[]>([]);
  const [filterByTimeframe, setFilterByTimeframe] = useState<boolean>(
    storedPrefs.filterByTimeframe ?? false
  );
  const [countView, setCountView] = useState<'main' | 'alt' | 'all'>('all');
  const [activeScenario, setActiveScenario] = useState<CountScenario>('main');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rightDrawerTab, setRightDrawerTab] = useState<RightDrawerTab>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 920 ? 'tree' : null
  );

  // LeftToolbar Group 4 Bottom State Controls
  const [magnetMode, setMagnetMode] = useState<MagnetMode>(storedPrefs.magnetMode ?? 'weak');
  const [stayInDrawingMode, setStayInDrawingMode] = useState<boolean>(false);
  const [drawingsLocked, setDrawingsLocked] = useState<boolean>(false);
  const [hideAllDrawings, setHideAllDrawings] = useState<boolean>(false);
  const [indicatorsHidden, setIndicatorsHidden] = useState<boolean>(false);
  const [canUndoZoom, setCanUndoZoom] = useState<boolean>(false);

  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);

  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [activeWaveSymbol, setActiveWaveSymbol] = useState<string>('I');
  const [pendingEmojiLabel, setPendingEmojiLabel] = useState<string>('😀');

  const [fibTargetLabel, setFibTargetLabel] = useState<string>(PRICE_TARGET_PRESETS[2]);
  const [invalidationPrefix, setInvalidationPrefix] = useState<string>('止损/失效');
  const [timeWindowColor, setTimeWindowColor] = useState<string>(WAVE_COLORS.primary);
  const [timeWindowNote, setTimeWindowNote] = useState<string>('');

  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle');
  const [toast, setToast] = useState<string | null>(null);

  const workspaceRef = useRef<ChartWorkspaceHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const klineReqIdRef = useRef(0);
  const activeSeriesRef = useRef('');
  const drawingReqIdRef = useRef(0);
  const allDrawingsRef = useRef<ChartDrawing[]>(allDrawings);
  allDrawingsRef.current = allDrawings;
  const pointerOverChartRef = useRef(false);
  const candlesRef = useRef<Candle[]>(candles);
  candlesRef.current = candles;
  const historyLockRef = useRef(false);
  const noMoreHistoryRef = useRef<Set<string>>(new Set());
  const activeScenarioRef = useRef<CountScenario>(activeScenario);
  activeScenarioRef.current = activeScenario;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const pushHistory = useCallback((entry: HistoryEntry) => {
    setUndoStack((prev) => [...prev.slice(-49), entry]);
    setRedoStack([]);
  }, []);

  const loadKlines = useCallback(async (sym: SymbolKey, tf: Timeframe) => {
    const reqId = ++klineReqIdRef.current;
    const sameSeries =
      activeSeriesRef.current.startsWith(`${sym}:${tf}:`) && !activeSeriesRef.current.endsWith(':pending');
    setLoadingKlines(true);
    setKlineError(null);
    if (!sameSeries) {
      activeSeriesRef.current = `${sym}:${tf}:pending`;
      setCandles([]);
      setCandleSeriesKey(`${sym}:${tf}:pending`);
    }
    if (isAshareCode(sym) && isUnsupportedAshareTimeframe(tf)) {
      if (reqId === klineReqIdRef.current) {
        setKlineError('A 股没有 6h / 12h 周期');
        setLoadingKlines(false);
      }
      return;
    }
    try {
      noMoreHistoryRef.current.delete(`${sym}:${tf}`);
      const res = await fetchKlines(sym, tf);
      if (reqId !== klineReqIdRef.current) return;
      setCandles(res.candles);
      activeSeriesRef.current = `${sym}:${tf}:${reqId}`;
      setCandleSeriesKey(`${sym}:${tf}:${reqId}`);
      setDataSource(res.source);
      const summary = summarizeCandles(res.candles);
      if (summary) {
        setQuotes((prev) => ({ ...prev, [sym]: summary }));
      }
      if (res.name || res.venue) {
        const name = res.name?.trim() || sym;
        const venue = res.venue?.trim() || '';
        setSymbolProfiles((prev) => ({
          ...prev,
          [sym]: { name: name || prev[sym]?.name || sym, venue: venue || prev[sym]?.venue || '' },
        }));
        if (isAshareCode(sym) && res.name) {
          setRecentSymbols((prev) => {
            const next = pushRecentSymbol(prev, { code: sym, name, venue: venue || 'A股' });
            saveRecentSymbols(next);
            return next;
          });
        }
      }
    } catch (err) {
      if (reqId !== klineReqIdRef.current) return;
      setKlineError(err instanceof Error ? err.message : '无法获取行情数据');
    } finally {
      if (reqId === klineReqIdRef.current) {
        setLoadingKlines(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadKlines(symbol, timeframe);
  }, [symbol, timeframe, loadKlines]);

  useEffect(() => {
    savePrefs({
      symbol,
      timeframe,
      barStyle,
      indicators,
      appearance,
      magnetMode,
      filterByTimeframe,
      cursorMode,
      chromeRev: 2,
    });
  }, [appearance, barStyle, cursorMode, filterByTimeframe, indicators, magnetMode, symbol, timeframe]);

  const refreshQuiet = useCallback(async (sym: SymbolKey, tf: Timeframe) => {
    if (document.hidden) return;
    const reqId = klineReqIdRef.current;
    try {
      const res = await fetchKlines(sym, tf);
      if (reqId !== klineReqIdRef.current) return;
      let merged: Candle[] = [];
      setCandles((prev) => {
        merged = mergeCandles(prev, res.candles);
        return merged;
      });
      setDataSource(res.source);
      const summary = summarizeCandles(merged);
      if (summary) setQuotes((prev) => ({ ...prev, [sym]: summary }));
    } catch {
      // Keep the candles already on screen.
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshQuiet(symbol, timeframe);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refreshQuiet, symbol, timeframe]);

  const loadOlderCandles = useCallback(async () => {
    const key = `${symbol}:${timeframe}`;
    if (historyLockRef.current || noMoreHistoryRef.current.has(key)) return;
    const oldest = candlesRef.current[0]?.time;
    if (!oldest) return;
    historyLockRef.current = true;
    const reqId = klineReqIdRef.current;
    try {
      const res = await fetchKlines(symbol, timeframe, oldest - 1);
      if (reqId !== klineReqIdRef.current) return;
      const fresh = res.candles.filter((candle) => candle.time < oldest);
      const exchangePageEnded = symbol === 'BTCUSDT' && res.candles.length < 1000;
      if (fresh.length === 0 || exchangePageEnded) {
        noMoreHistoryRef.current.add(key);
      }
      if (fresh.length > 0) {
        let merged: Candle[] = [];
        setCandles((prev) => {
          merged = mergeCandles(prev, fresh);
          return merged;
        });
        const summary = summarizeCandles(merged);
        if (summary) setQuotes((prev) => ({ ...prev, [symbol]: summary }));
      }
    } catch {
      // The next pan left can ask again.
    } finally {
      historyLockRef.current = false;
    }
  }, [symbol, timeframe]);

  // Background fetch other watchlist symbol quote once for the TradingView Watchlist drawer
  useEffect(() => {
    if (symbol !== 'BTCUSDT' && symbol !== 'GOLD') return;
    const other: SymbolKey = symbol === 'BTCUSDT' ? 'GOLD' : 'BTCUSDT';
    if (quotes[other]) return;
    fetchKlines(other, '2h')
      .then((res) => {
        const s = summarizeCandles(res.candles);
        if (s) setQuotes((prev) => ({ ...prev, [other]: s }));
      })
      .catch(() => {
        // Non-blocking background quote fetch
      });
  }, [symbol, quotes]);

  // Track fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const loadDrawings = useCallback(
    async (sym: SymbolKey) => {
      const reqId = ++drawingReqIdRef.current;
      setAllDrawings([]);
      try {
        const list = await fetchDrawings(sym);
        if (reqId !== drawingReqIdRef.current) return;
        setAllDrawings(list);
      } catch (err) {
        if (reqId !== drawingReqIdRef.current) return;
        showToast(err instanceof Error ? err.message : '加载 SQLite 画线失败');
      }
    },
    [showToast]
  );

  useEffect(() => {
    setSelectedId(null);
    setUndoStack([]);
    setRedoStack([]);
    void loadDrawings(symbol);
  }, [symbol, loadDrawings]);

  const visibleDrawings = useMemo(() => {
    return allDrawings.filter((d) => {
      if (filterByTimeframe && d.timeframe !== timeframe) return false;
      if (d.tool_type === 'wave_label' && countView !== 'all') {
        const scenario = d.scenario === 'alt' ? 'alt' : 'main';
        if (scenario !== countView) return false;
      }
      return true;
    }).sort((a, b) => {
      const dz = (a.z_index ?? 0) - (b.z_index ?? 0);
      if (dz !== 0) return dz;
      if (a.created_at === b.created_at) return 0;
      return a.created_at < b.created_at ? -1 : 1;
    });
  }, [allDrawings, countView, filterByTimeframe, timeframe]);

  const unconfirmedCount = useMemo(
    () => allDrawings.filter(isUnconfirmedDrawing).length,
    [allDrawings]
  );

  const handleToggleIndicator = useCallback((key: keyof IndicatorConfig) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSelectTool = useCallback(
    (tool: ActiveTool) => {
      setActiveTool(tool);
      if (tool === 'wave_primary') {
        setTimeWindowColor(WAVE_COLORS.primary);
        if (!(WAVE_CHIPS.primary as readonly string[]).includes(activeWaveSymbol)) {
          setActiveWaveSymbol(WAVE_CHIPS.primary[0]);
        }
      } else if (tool === 'wave_intermediate') {
        setTimeWindowColor(WAVE_COLORS.intermediate);
        if (!(WAVE_CHIPS.intermediate as readonly string[]).includes(activeWaveSymbol)) {
          setActiveWaveSymbol(WAVE_CHIPS.intermediate[0]);
        }
      } else if (tool === 'wave_minor') {
        setTimeWindowColor(WAVE_COLORS.minor);
        if (!(WAVE_CHIPS.minor as readonly string[]).includes(activeWaveSymbol)) {
          setActiveWaveSymbol(WAVE_CHIPS.minor[0]);
        }
      } else if (tool === 'wave_unconfirmed') {
        const allUnconfirmed: readonly string[] = [
          ...UNCONFIRMED_CHIPS.primary,
          ...UNCONFIRMED_CHIPS.intermediate,
          ...UNCONFIRMED_CHIPS.minor,
        ];
        if (!allUnconfirmed.includes(activeWaveSymbol)) {
          setActiveWaveSymbol(UNCONFIRMED_CHIPS.primary[0]);
        }
      }
    },
    [activeWaveSymbol]
  );

  const handleSelectWavePreset = useCallback(
    (
      tool: 'wave_primary' | 'wave_intermediate' | 'wave_minor' | 'wave_unconfirmed',
      sym: string
    ) => {
      setActiveTool(tool);
      setActiveWaveSymbol(sym);
      if (tool === 'wave_primary') setTimeWindowColor(WAVE_COLORS.primary);
      else if (tool === 'wave_intermediate') setTimeWindowColor(WAVE_COLORS.intermediate);
      else if (tool === 'wave_minor') setTimeWindowColor(WAVE_COLORS.minor);
    },
    []
  );

  const handlePickEmojiMark = useCallback(
    (payload: { kind: 'emoji' | 'sticker' | 'icon'; char: string }) => {
      setPendingEmojiLabel(payload.char);
      const tool: ActiveTool =
        payload.kind === 'sticker'
          ? 'sticker_mark'
          : payload.kind === 'icon'
            ? 'icon_mark'
            : 'emoji_mark';
      setActiveTool(tool);
    },
    []
  );

  const handleCycleMagnetMode = useCallback(() => {
    setMagnetMode((cur) => {
      const next: MagnetMode = cur === 'off' ? 'weak' : cur === 'weak' ? 'strong' : 'off';
      showToast(
        next === 'strong'
          ? '强磁模式：强制吸附最近 K 线 OHLC 极值'
          : next === 'weak'
            ? '弱磁模式：距离开高低收 12px 内才吸附'
            : '磁铁吸附已关闭'
      );
      return next;
    });
  }, [showToast]);

  const handleCreateDrawing = useCallback(
    async (payload: CreateDrawingPayload) => {
      try {
        const saved = await createDrawing({
          ...payload,
          scenario:
            payload.tool_type === 'wave_label'
              ? activeScenarioRef.current
              : payload.scenario ?? 'main',
        });
        setAllDrawings((prev) => [...prev, saved]);
        setSelectedId(saved.id);
        pushHistory({ type: 'create', drawing: saved });
      } catch (err) {
        showToast(err instanceof Error ? err.message : '保存画线失败');
      }
    },
    [pushHistory, showToast]
  );

  const handleUpdateDrawing = useCallback(
    async (id: string, patch: UpdateDrawingPatch) => {
      const before = allDrawingsRef.current.find((d) => d.id === id);
      setAllDrawings((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                ...patch,
                points: patch.points ?? d.points,
              }
            : d
        )
      );
      try {
        const updated = await updateDrawing(id, patch);
        setAllDrawings((prev) => prev.map((d) => (d.id === id ? updated : d)));
        if (before) {
          pushHistory({ type: 'update', id, before, after: updated });
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '更新画线失败');
        void loadDrawings(symbol);
      }
    },
    [loadDrawings, pushHistory, showToast, symbol]
  );

  const handleDeleteDrawing = useCallback(
    async (id: string) => {
      const target = allDrawingsRef.current.find((d) => d.id === id);
      setAllDrawings((prev) => prev.filter((d) => d.id !== id));
      if (selectedId === id) setSelectedId(null);
      try {
        await deleteDrawing(id);
        if (target) {
          pushHistory({ type: 'delete', drawings: [target] });
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '删除画线失败');
        void loadDrawings(symbol);
      }
    },
    [loadDrawings, pushHistory, selectedId, showToast, symbol]
  );

  const handleCloneDrawing = useCallback(
    async (drawing: ChartDrawing) => {
      const intervalSec = getTimeframeSeconds(timeframe);
      const timeShift = intervalSec * 6;
      const clonedPoints = drawing.points.map((p) => ({
        ...p,
        time: p.time + timeShift,
      }));
      await handleCreateDrawing({
        symbol,
        timeframe,
        layer_level: drawing.layer_level,
        tool_type: drawing.tool_type,
        color: drawing.color,
        line_style: drawing.line_style,
        line_width: drawing.line_width,
        font_size: drawing.font_size,
        font_weight: drawing.font_weight,
        label_text: drawing.label_text,
        points: clonedPoints,
        visible: true,
      });
      showToast('已克隆平行对象，可直接拖拽至目标时空位');
    },
    [handleCreateDrawing, showToast, symbol, timeframe]
  );

  const handleClearUnconfirmed = useCallback(async () => {
    const targets = allDrawingsRef.current.filter(isUnconfirmedDrawing);
    if (targets.length === 0) return;
    const ids = new Set(targets.map((t) => t.id));
    setAllDrawings((prev) => prev.filter((d) => !ids.has(d.id)));
    if (selectedId && ids.has(selectedId)) setSelectedId(null);
    try {
      await Promise.all(targets.map((t) => deleteDrawing(t.id)));
      pushHistory({ type: 'delete', drawings: targets });
      showToast(`已清除 ${targets.length} 个推演浪 (?)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '清除推演浪失败');
      void loadDrawings(symbol);
    }
  }, [loadDrawings, pushHistory, selectedId, showToast, symbol]);

  const handleClearAllDrawings = useCallback(async () => {
    const snapshot = [...allDrawingsRef.current];
    if (snapshot.length === 0) return;
    if (!window.confirm(`清空 ${symbol} 的全部画线？撤销可以恢复。`)) return;
    setAllDrawings([]);
    setSelectedId(null);
    try {
      await clearDrawings(symbol);
      pushHistory({ type: 'delete', drawings: snapshot });
      showToast(`已清空 ${symbol} 全部画线`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '清空画线失败');
      void loadDrawings(symbol);
    }
  }, [loadDrawings, pushHistory, showToast, symbol]);

  const handleUndo = useCallback(async () => {
    const entry = undoStack[undoStack.length - 1];
    if (!entry) return;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, entry]);

    try {
      if (entry.type === 'create') {
        setAllDrawings((prev) => prev.filter((d) => d.id !== entry.drawing.id));
        if (selectedId === entry.drawing.id) setSelectedId(null);
        await deleteDrawing(entry.drawing.id);
      } else if (entry.type === 'delete') {
        const restored = await Promise.all(
          entry.drawings.map((d) => createDrawing(drawingToPayload(d)))
        );
        setAllDrawings((prev) => [...prev, ...restored]);
      } else if (entry.type === 'update') {
        const restored = await updateDrawing(entry.id, drawingToPatch(entry.before));
        setAllDrawings((prev) => prev.map((d) => (d.id === entry.id ? restored : d)));
      }
    } catch {
      void loadDrawings(symbol);
    }
  }, [loadDrawings, selectedId, symbol, undoStack]);

  const handleRedo = useCallback(async () => {
    const entry = redoStack[redoStack.length - 1];
    if (!entry) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, entry]);

    try {
      if (entry.type === 'create') {
        const recreated = await createDrawing(drawingToPayload(entry.drawing));
        setAllDrawings((prev) => [...prev, recreated]);
        setSelectedId(recreated.id);
      } else if (entry.type === 'delete') {
        const ids = new Set(entry.drawings.map((d) => d.id));
        setAllDrawings((prev) => prev.filter((d) => !ids.has(d.id)));
        await Promise.all(entry.drawings.map((d) => deleteDrawing(d.id)));
      } else if (entry.type === 'update') {
        const updated = await updateDrawing(entry.id, drawingToPatch(entry.after));
        setAllDrawings((prev) => prev.map((d) => (d.id === entry.id ? updated : d)));
      }
    } catch {
      void loadDrawings(symbol);
    }
  }, [loadDrawings, redoStack, symbol]);

  const handlePromoteWave = useCallback(
    async (drawing: ChartDrawing, explicitLevel?: 'primary' | 'intermediate' | 'minor') => {
      const promoted = promoteUnconfirmedWave(drawing.label_text, explicitLevel);
      await handleUpdateDrawing(drawing.id, promoted);
      showToast(`已将 ${drawing.label_text} 转正为 ${promoted.label_text}`);
    },
    [handleUpdateDrawing, showToast]
  );

  const handleToggleVisible = useCallback(
    (drawing: ChartDrawing) => {
      void handleUpdateDrawing(drawing.id, { visible: !drawing.visible });
    },
    [handleUpdateDrawing]
  );

  const handleUpdateLineStyle = useCallback(
    (id: string, line_style: LineStyleType) => {
      void handleUpdateDrawing(id, { line_style });
    },
    [handleUpdateDrawing]
  );

  const handleToggleGroupVisible = useCallback(
    (group: ObjectTreeGroupKey, nextVisible: boolean) => {
      const targets = visibleDrawings.filter((d) => getObjectTreeGroup(d) === group);
      for (const item of targets) {
        if (item.visible !== nextVisible) {
          void handleUpdateDrawing(item.id, { visible: nextVisible });
        }
      }
    },
    [handleUpdateDrawing, visibleDrawings]
  );

  const handleAfterWavePlaced = useCallback(() => {
    setActiveWaveSymbol((cur) => getNextWaveSymbol(cur));
  }, []);

  const handleSetWaveScenario = useCallback(
    (id: string, scenario: CountScenario) => {
      void handleUpdateDrawing(id, { scenario });
    },
    [handleUpdateDrawing]
  );

  const handlePlaceInvalidation = useCallback(
    async (count: ImpulseCount) => {
      const end = count.pivots[count.pivots.length - 1];
      if (!end) return;
      await handleCreateDrawing({
        symbol,
        timeframe,
        layer_level: 'auxiliary',
        tool_type: 'invalidation',
        color: WAVE_COLORS.invalidation,
        line_style: 'dashed',
        label_text: '失效',
        points: [{ time: end.time, price: count.invalidationPrice }],
      });
      showToast('已按这组浪画出失效位');
    },
    [handleCreateDrawing, showToast, symbol, timeframe]
  );

  const handlePlaceTargets = useCallback(
    async (count: ImpulseCount) => {
      const start = count.pivots[0];
      const end = count.pivots[count.pivots.length - 1];
      if (!start || !end) return;
      const span = Math.max(end.time - start.time, getTimeframeSeconds(timeframe) * 16);
      for (const target of count.targets) {
        await handleCreateDrawing({
          symbol,
          timeframe,
          layer_level: 'auxiliary',
          tool_type: 'price_target',
          color: '#2962FF',
          line_style: 'dashed',
          label_text: target.label,
          points: [
            { time: end.time, price: target.price },
            { time: end.time + span, price: target.price },
          ],
        });
      }
      showToast('已画出 5 浪目标');
    },
    [handleCreateDrawing, showToast, symbol, timeframe]
  );

  const handleHoverCandleChange = useCallback((cur: Candle | null, prev: Candle | null) => {
    setHoveredCandle(cur);
    setPrevHoveredCandle(prev);
  }, []);

  const handleResetZoom = useCallback(() => {
    workspaceRef.current?.resetZoom();
    showToast('已重置图表视图');
  }, [showToast]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      pointerOverChartRef.current = Boolean(target?.closest('.tv-chart-canvas-wrap'));
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Global keyboard shortcuts. Capture phase so a focused toolbar button cannot swallow them.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

      const overChart = pointerOverChartRef.current;

      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (workspaceRef.current?.consumeEditingKey('Backspace')) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      if (e.key === 'Escape') {
        const clearedDraft = workspaceRef.current?.consumeEditingKey('Escape') ?? false;
        if (clearedDraft || overChart) {
          e.preventDefault();
          e.stopPropagation();
          setActiveTool('select');
          setSelectedId(null);
          setSettingsOpen(false);
        }
        return;
      }

      if (overChart && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) void handleRedo();
        else void handleUndo();
        return;
      }
      if (overChart && (e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        e.stopPropagation();
        void handleRedo();
        return;
      }

      if (e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'r') {
          e.preventDefault();
          if (e.shiftKey) handleSelectTool('rect_zone');
          else workspaceRef.current?.fitPriceScale();
          return;
        }
        if (k === 'p') {
          e.preventDefault();
          workspaceRef.current?.setPriceScaleMode('percent');
          return;
        }
        if (k === 'l') {
          e.preventDefault();
          workspaceRef.current?.setPriceScaleMode('log');
          return;
        }
        if (k === 'i') {
          e.preventDefault();
          workspaceRef.current?.toggleInvertScale();
          return;
        }
        if (k === 't') {
          e.preventDefault();
          handleSelectTool('trendline');
          return;
        }
        if (k === 'h') {
          e.preventDefault();
          handleSelectTool('horizontal_line');
          return;
        }
        if (k === 'j') {
          e.preventDefault();
          handleSelectTool('horizontal_ray');
          return;
        }
        if (k === 'v') {
          e.preventDefault();
          handleSelectTool('vertical_line');
          return;
        }
        if (k === 'c') {
          e.preventDefault();
          handleSelectTool('cross_line');
          return;
        }
        if (k === 'f') {
          e.preventDefault();
          handleSelectTool('fib_retracement');
          return;
        }
      }

      if (overChart && (e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        e.stopPropagation();
        void handleDeleteDrawing(selectedId);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key.toLowerCase()) {
        case 'v':
          handleSelectTool('select');
          break;
        case 'e':
          handleSelectTool('eraser');
          break;
        case 't':
          handleSelectTool('trendline');
          break;
        case 'c':
          handleSelectTool('channel');
          break;
        case 'f':
          handleSelectTool('fib_retracement');
          break;
        case 'g':
          handleSelectTool('fib_extension');
          break;
        case 'r':
          handleSelectTool('rect_zone');
          break;
        case 'y':
          handleSelectTool('triangle_pattern');
          break;
        case 'b':
          handleSelectTool('brush');
          break;
        case 'n':
          handleSelectTool('text_note');
          break;
        case 'm':
          handleSelectTool('measure');
          break;
        case 'p':
          handleSelectTool('price_target');
          break;
        case 'x':
          handleSelectTool('invalidation');
          break;
        case 'w':
          handleSelectTool('time_window');
          break;
        case 'd':
          if (selectedId) {
            const target = allDrawingsRef.current.find((d) => d.id === selectedId);
            if (target) void handleCloneDrawing(target);
          }
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    handleCloneDrawing,
    handleDeleteDrawing,
    handleRedo,
    handleResetZoom,
    handleSelectTool,
    handleUndo,
    selectedId,
  ]);

  const handleCopyScreenshot = useCallback(async () => {
    if (!workspaceRef.current) return;
    try {
      const mode = await workspaceRef.current.copyScreenshot();
      setCopyState('copied');
      showToast(mode === 'clipboard' ? '盘面快照已复制' : '已自动下载 PNG 盘面快照');
      window.setTimeout(() => setCopyState('idle'), 2000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '截图导出失败');
    }
  }, [showToast]);

  const latestCandle = candles.length > 0 ? candles[candles.length - 1] : undefined;
  const prevLatestCandle = candles.length > 1 ? candles[candles.length - 2] : undefined;

  return (
    <div className="app-shell">
      <TopBar
        symbol={symbol}
        timeframe={timeframe}
        barStyle={barStyle}
        recentSymbols={recentSymbols}
        symbolName={symbolProfiles[symbol]?.name}
        onChangeSymbol={(next) => {
          setHomeToken((n) => n + 1);
          setSymbol(next);
          if (isAshareCode(next) && isUnsupportedAshareTimeframe(timeframe)) {
            setTimeframe('4h');
            showToast('A 股没有 6h / 12h，已改到 4h');
          }
        }}
        onChangeTimeframe={(next) => {
          if (isAshareCode(symbol) && isUnsupportedAshareTimeframe(next)) {
            showToast('A 股没有 6h / 12h 周期');
            return;
          }
          setHomeToken((n) => n + 1);
          setTimeframe(next);
        }}
        onChangeBarStyle={setBarStyle}
        indicators={indicators}
        onToggleIndicator={handleToggleIndicator}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={() => void handleUndo()}
        onRedo={() => void handleRedo()}
        loading={loadingKlines}
        onRefresh={() => void loadKlines(symbol, timeframe)}
        onCopyScreenshot={() => void handleCopyScreenshot()}
        copyState={copyState}
        sidebarOpen={rightDrawerTab !== null}
        onToggleSidebar={() => setRightDrawerTab((cur) => (cur ? null : 'tree'))}
      />

      <div className="workspace-body">
        <LeftToolbar
          activeTool={activeTool}
          cursorMode={cursorMode}
          onSelectTool={handleSelectTool}
          onChangeCursorMode={setCursorMode}
          magnetMode={magnetMode}
          onCycleMagnetMode={handleCycleMagnetMode}
          onSetMagnetMode={(mode) => {
            setMagnetMode(mode);
            showToast(mode === 'strong' ? '强磁' : mode === 'weak' ? '弱磁' : '磁铁已关闭');
          }}
          stayInDrawingMode={stayInDrawingMode}
          onToggleStayInDrawingMode={() => {
            setStayInDrawingMode((v) => {
              showToast(!v ? '保持绘图模式已开启' : '保持绘图模式已关闭');
              return !v;
            });
          }}
          drawingsLocked={drawingsLocked}
          onToggleLockDrawings={() => {
            setDrawingsLocked((v) => {
              showToast(!v ? '已锁定所有绘图，防止误触拖拽' : '已解锁绘图拖拽编辑');
              return !v;
            });
          }}
          hideAllDrawings={hideAllDrawings}
          indicatorsHidden={indicatorsHidden}
          onToggleHideAllDrawings={() => {
            setHideAllDrawings((v) => {
              showToast(!v ? '已隐藏全部绘图' : '已显示全部绘图');
              return !v;
            });
          }}
          onToggleHideIndicators={() => {
            setIndicatorsHidden((v) => {
              showToast(!v ? '已隐藏全部指标' : '已显示全部指标');
              return !v;
            });
          }}
          onToggleHideBoth={() => {
            const both = hideAllDrawings && indicatorsHidden;
            setHideAllDrawings(!both);
            setIndicatorsHidden(!both);
            showToast(both ? '已显示绘图和指标' : '已隐藏绘图和指标');
          }}
          syncDrawings={!filterByTimeframe}
          onToggleSyncDrawings={() => {
            setFilterByTimeframe((v) => {
              showToast(v ? '绘图跨周期显示' : '仅显示当前周期绘图');
              return !v;
            });
          }}
          hasSelection={selectedId !== null}
          onDeleteSelected={() => {
            if (selectedId) void handleDeleteDrawing(selectedId);
          }}
          onClearAll={() => void handleClearAllDrawings()}
          onRemoveIndicators={() => {
            setIndicators({ volume: false, ema20: false, ema50: false, ema200: false, boll: false });
            setIndicatorsHidden(false);
            showToast('已移除指标');
          }}
          onRemoveBoth={() => {
            setIndicators({ volume: false, ema20: false, ema50: false, ema200: false, boll: false });
            setIndicatorsHidden(false);
            void handleClearAllDrawings();
          }}
          onPickIcon={(glyph) => handlePickEmojiMark({ kind: 'icon', char: glyph })}
          activeGlyph={pendingEmojiLabel}
          canUndoZoom={canUndoZoom}
          onUndoZoom={() => workspaceRef.current?.undoLastZoom()}
        />

        <ChartWorkspace
          ref={workspaceRef}
          symbol={symbol}
          symbolName={symbolProfiles[symbol]?.name}
          symbolVenue={symbolProfiles[symbol]?.venue}
          timeframe={timeframe}
          onChangeTimeframe={setTimeframe}
          candleSeriesKey={candleSeriesKey}
          homeToken={homeToken}
          barStyle={barStyle}
          cursorMode={cursorMode}
          indicators={
            indicatorsHidden
              ? { volume: false, ema20: false, ema50: false, ema200: false, boll: false }
              : indicators
          }
          onZoomUndoChange={setCanUndoZoom}
          appearance={appearance}
          onToggleIndicator={handleToggleIndicator}
          dataSource={dataSource}
          candles={candles}
          loading={loadingKlines}
          error={klineError}
          onRetryLoad={() => void loadKlines(symbol, timeframe)}
          drawings={visibleDrawings}
          selectedId={selectedId}
          onSelectDrawing={setSelectedId}
          drawingsLocked={drawingsLocked}
          onToggleDrawingsLocked={() => {
            setDrawingsLocked((v) => {
              showToast(!v ? '已锁定所有绘图，防止误触拖拽' : '已解锁绘图拖拽编辑');
              return !v;
            });
          }}
          hideAllDrawings={hideAllDrawings}
          stayInDrawingMode={stayInDrawingMode}
          activeTool={activeTool}
          onSelectTool={handleSelectTool}
          magnetMode={magnetMode}
          activeWaveSymbol={activeWaveSymbol}
          pendingEmojiLabel={pendingEmojiLabel}
          fibTargetLabel={fibTargetLabel}
          invalidationPrefix={invalidationPrefix}
          timeWindowColor={timeWindowColor}
          timeWindowNote={timeWindowNote}
          onCreateDrawing={handleCreateDrawing}
          onUpdateDrawing={handleUpdateDrawing}
          onDeleteDrawing={handleDeleteDrawing}
          onCloneDrawing={handleCloneDrawing}
          onPromoteWave={handlePromoteWave}
          onSelectWavePreset={handleSelectWavePreset}
          onAfterWavePlaced={handleAfterWavePlaced}
          onHoverCandleChange={handleHoverCandleChange}
          onNeedOlderHistory={() => void loadOlderCandles()}
        />

        <RightWidgetBar
          activeTab={rightDrawerTab}
          onSelectTab={setRightDrawerTab}
          symbol={symbol}
          drawings={visibleDrawings}
          selectedId={selectedId}
          timeframe={timeframe}
          onSelectDrawing={setSelectedId}
          onToggleVisible={handleToggleVisible}
          onDelete={(id) => void handleDeleteDrawing(id)}
          onRename={(drawing, name) => void handleUpdateDrawing(drawing.id, { label_text: name })}
          hoveredCandle={hoveredCandle}
          prevCandle={prevHoveredCandle}
        />
      </div>

      {settingsOpen && (
        <ChartSettingsModal
          settings={appearance}
          onChange={setAppearance}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {toast && <div className="tv-toast-topright">{toast}</div>}
    </div>
  );
}

export default App;
