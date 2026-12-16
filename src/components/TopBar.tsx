import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SYMBOLS } from '../constants/waveSpec';
import type { BarStyle, SymbolKey, Timeframe } from '../types/chart';
import type { IndicatorConfig } from '../utils/indicators';
import type { RecentSymbol } from '../utils/symbols';

interface TopBarProps {
  symbol: SymbolKey;
  symbolName?: string;
  recentSymbols: RecentSymbol[];
  timeframe: Timeframe;
  barStyle: BarStyle;
  onChangeSymbol: (s: SymbolKey) => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onChangeBarStyle: (style: BarStyle) => void;
  indicators: IndicatorConfig;
  onToggleIndicator: (key: keyof IndicatorConfig) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  loading: boolean;
  onRefresh: () => void;
  onCopyScreenshot: () => void;
  copyState: 'idle' | 'copied';
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

const PINNED: Array<{ key: Timeframe; label: string }> = [
  { key: '15m', label: '15m' },
  { key: '1h', label: '1h' },
  { key: '2h', label: '2h' },
  { key: '4h', label: '4h' },
  { key: '1d', label: '1D' },
];

const SEARCH_TABS = [
  { id: 'all', label: '全部' },
  { id: 'crypto', label: '加密' },
  { id: 'commodity', label: '大宗' },
  { id: 'cn', label: 'A股' },
] as const;

type SearchTab = (typeof SEARCH_TABS)[number]['id'];

interface SearchRow {
  code: string;
  name: string;
  venue: string;
  group: 'crypto' | 'commodity' | 'cn';
}

const BAR_STYLES: Array<{ key: BarStyle; label: string }> = [
  { key: 'candles', label: '实心蜡烛' },
  { key: 'hollow', label: '空心蜡烛' },
  { key: 'bars', label: '美国线' },
  { key: 'line', label: '收盘价折线' },
];

function IconBtn({
  title,
  disabled,
  active,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`tv-top-icon-btn ${active ? 'active' : ''}`}
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TopBar(props: TopBarProps) {
  const {
    symbol,
    symbolName,
    recentSymbols,
    timeframe,
    barStyle,
    onChangeSymbol,
    onChangeTimeframe,
    onChangeBarStyle,
    indicators,
    onToggleIndicator,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    loading,
    onRefresh,
    onCopyScreenshot,
    copyState,
    sidebarOpen,
    onToggleSidebar,
  } = props;

  const [openMenu, setOpenMenu] = useState<'symbol' | 'barStyle' | 'indicators' | null>(null);
  const [query, setQuery] = useState('');
  const [searchTab, setSearchTab] = useState<SearchTab>('all');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (openMenu !== 'symbol') return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [openMenu]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.tv-dropdown-anchor')) return;
      setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDocDown);
    return () => window.removeEventListener('mousedown', onDocDown);
  }, []);

  const offList = PINNED.some((item) => item.key === timeframe) ? null : timeframe;
  const needle = query.trim().toLowerCase();
  const catalog: SearchRow[] = [
    ...SYMBOLS.map((item) => ({
      code: item.key,
      name: item.fullName,
      venue: item.venue,
      group: item.group,
    })),
    ...recentSymbols
      .filter((item) => !SYMBOLS.some((builtin) => builtin.key === item.code))
      .map((item) => ({
        code: item.code,
        name: item.name,
        venue: item.venue,
        group: 'cn' as const,
      })),
  ];
  const visibleRows = catalog.filter((row) => {
    if (searchTab !== 'all' && row.group !== searchTab) return false;
    if (!needle) return true;
    return (
      row.code.toLowerCase().includes(needle) ||
      row.name.toLowerCase().includes(needle) ||
      row.venue.toLowerCase().includes(needle)
    );
  });
  const directCode = /^\d{6}$/.test(query.trim()) ? query.trim() : '';
  const directAlreadyListed = directCode !== '' && visibleRows.some((row) => row.code === directCode);

  const chooseSymbol = (code: string) => {
    onChangeSymbol(code.trim().toUpperCase());
    setOpenMenu(null);
    setQuery('');
  };

  return (
    <header className="tv-topbar">
      <div className="tv-topbar-left">
        <div className="tv-dropdown-anchor">
          <button
            type="button"
            className={`tv-symbol-trigger ${openMenu === 'symbol' ? 'active' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'symbol' ? null : 'symbol'))}
            title={symbolName ? `切换品种 · ${symbolName}` : '切换品种'}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.2" fill="none" stroke="#131722" strokeWidth="1.5" />
              <path d="M10.2 10.2L13.2 13.2" stroke="#131722" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="tv-symbol-code">{symbol}</span>
            {loading && <span className="tv-symbol-loading">加载中</span>}
          </button>
          {openMenu === 'symbol' && (
            <div className="tv-symbol-search" role="dialog" aria-label="品种搜索">
              <div className="tv-symbol-search-input">
                <input
                  ref={searchInputRef}
                  value={query}
                  placeholder="搜索品种或输入 6 位代码"
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      setOpenMenu(null);
                      return;
                    }
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    if (directCode) {
                      chooseSymbol(directCode);
                      return;
                    }
                    if (visibleRows.length > 0) chooseSymbol(visibleRows[0].code);
                  }}
                />
                {loading && <span className="tv-symbol-loading">正在加载 {symbol}…</span>}
              </div>
              <div className="tv-symbol-search-tabs" role="tablist">
                {SEARCH_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    className={searchTab === tab.id ? 'active' : ''}
                    onClick={() => setSearchTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="tv-symbol-search-list">
                {visibleRows.map((row) => (
                  <button
                    key={row.code}
                    type="button"
                    className={`tv-symbol-search-row ${symbol === row.code ? 'active' : ''}`}
                    onClick={() => chooseSymbol(row.code)}
                  >
                    <span className="tv-symbol-search-main">
                      <span className="tv-dropdown-code">{row.code}</span>
                      <span className="tv-dropdown-desc">{row.name}</span>
                    </span>
                    <span className="tv-dropdown-venue">{row.venue}</span>
                  </button>
                ))}
                {directCode && !directAlreadyListed && (
                  <button type="button" className="tv-symbol-search-row" onClick={() => chooseSymbol(directCode)}>
                    <span className="tv-symbol-search-main">
                      <span className="tv-dropdown-code">{directCode}</span>
                      <span className="tv-dropdown-desc">加载该代码的全周期 K 线</span>
                    </span>
                  </button>
                )}
                {visibleRows.length === 0 && !directCode && (
                  <div className="tv-symbol-search-empty">没有匹配的品种</div>
                )}
              </div>
            </div>
          )}
        </div>

        <span className="tv-vdivider" />

        <div className="tv-tf-group" role="group" aria-label="周期">
          {PINNED.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`tv-tf-btn ${timeframe === item.key ? 'active' : ''}`}
              onClick={() => onChangeTimeframe(item.key)}
            >
              {item.label}
            </button>
          ))}
          {offList && (
            <button type="button" className="tv-tf-btn active" title="当前周期">
              {offList}
            </button>
          )}
        </div>

        <span className="tv-vdivider" />

        <div className="tv-dropdown-anchor">
          <button
            type="button"
            className={`tv-top-icon-btn ${openMenu === 'barStyle' ? 'active' : ''}`}
            title="K 线样式"
            aria-label="K 线样式"
            onClick={() => setOpenMenu((m) => (m === 'barStyle' ? null : 'barStyle'))}
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <line x1="6.5" y1="3" x2="6.5" y2="6" stroke="currentColor" strokeWidth="1.4" />
              <rect
                x="4.5"
                y="6"
                width="4"
                height="7.5"
                fill={barStyle === 'hollow' || barStyle === 'line' || barStyle === 'bars' ? 'none' : 'currentColor'}
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <line x1="6.5" y1="13.5" x2="6.5" y2="17" stroke="currentColor" strokeWidth="1.4" />
              <line x1="13.5" y1="4" x2="13.5" y2="7" stroke="currentColor" strokeWidth="1.4" />
              <rect x="11.5" y="7" width="4" height="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <line x1="13.5" y1="13" x2="13.5" y2="16.5" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
          {openMenu === 'barStyle' && (
            <div className="tv-dropdown-menu" style={{ width: 148 }}>
              {BAR_STYLES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`tv-dropdown-action ${barStyle === item.key ? 'active' : ''}`}
                  onClick={() => {
                    onChangeBarStyle(item.key);
                    setOpenMenu(null);
                  }}
                >
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="tv-vdivider" />

        <div className="tv-dropdown-anchor">
          <button
            type="button"
            className={`tv-top-text-btn ${openMenu === 'indicators' ? 'active' : ''}`}
            title="指标"
            aria-label="指标"
            onClick={() => setOpenMenu((m) => (m === 'indicators' ? null : 'indicators'))}
          >
            指标
          </button>
          {openMenu === 'indicators' && (
            <div className="tv-dropdown-menu" style={{ width: 168 }} role="menu">
              {(
                [
                  ['volume', '成交量'],
                  ['ema20', 'EMA 20'],
                  ['ema50', 'EMA 50'],
                  ['ema200', 'EMA 200'],
                  ['boll', '布林带'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`tv-dropdown-action ${indicators[key] ? 'active' : ''}`}
                  onClick={() => onToggleIndicator(key)}
                >
                  <span className="tv-menu-check">{indicators[key] ? '✓' : ''}</span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="tv-vdivider" />

        <IconBtn title="撤销" disabled={!canUndo} onClick={onUndo}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path d="M6.2 5.2L3.2 8l3 2.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3.6 8h6.2a4.2 4.2 0 1 1 0 8.4H8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </IconBtn>
        <IconBtn title="重做" disabled={!canRedo} onClick={onRedo}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path d="M11.8 5.2L14.8 8l-3 2.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M14.4 8H8.2a4.2 4.2 0 1 0 0 8.4H10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </IconBtn>
      </div>

      <div className="tv-topbar-right">
        <span className="tv-layout-code" title="布局">
          lkYYhl2t
        </span>
        <span className="tv-vdivider" />
        <IconBtn title="刷新" onClick={onRefresh}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={loading ? 'tv-spin' : ''}>
            <path d="M13.2 8A5.2 5.2 0 1 1 8 2.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M8 1.2v3.2H5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </IconBtn>
        <IconBtn title={copyState === 'copied' ? '已复制盘面' : '快照'} active={copyState === 'copied'} onClick={onCopyScreenshot}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 5.2h7.2v7.6H3z" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5.8 5.2V3.2h7.2v7.6h-2" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="6.6" cy="8.2" r="1.1" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </IconBtn>
        <IconBtn title="右侧边栏" active={sidebarOpen} onClick={onToggleSidebar}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2" y="2.5" width="12" height="11" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10 2.5v11" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </IconBtn>
      </div>
    </header>
  );
}
