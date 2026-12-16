import { useState } from 'react';
import { formatFullDateTime, formatPrice, formatVolume, getToolDisplayName } from '../constants/waveSpec';
import type { Candle, ChartDrawing, SymbolKey, Timeframe } from '../types/chart';

export type RightDrawerTab = 'watchlist' | 'tree' | 'data' | null;

export interface QuoteSummary {
  price: number;
  changeAbs: number;
  changePct: number;
  high: number;
  low: number;
  volume?: number;
}

interface RightWidgetBarProps {
  activeTab: RightDrawerTab;
  onSelectTab: (tab: RightDrawerTab) => void;
  symbol: SymbolKey;
  drawings: ChartDrawing[];
  selectedId: string | null;
  timeframe: Timeframe;
  onSelectDrawing: (id: string) => void;
  onToggleVisible: (drawing: ChartDrawing) => void;
  onDelete: (id: string) => void;
  onRename: (drawing: ChartDrawing, name: string) => void;
  hoveredCandle: Candle | null;
  prevCandle: Candle | null;
}

function RowIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 12.5L13.5 3.5" stroke="#131722" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function RightWidgetBar(props: RightWidgetBarProps) {
  const {
    activeTab,
    onSelectTab,
    symbol,
    drawings,
    selectedId,
    timeframe,
    onSelectDrawing,
    onToggleVisible,
    onDelete,
    onRename,
    hoveredCandle,
    prevCandle,
  } = props;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (activeTab === null) return null;

  const panel: 'tree' | 'data' = activeTab === 'data' ? 'data' : 'tree';
  const rows = [...drawings].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));

  const basePrice = prevCandle && prevCandle.close > 0 ? prevCandle.close : hoveredCandle?.open ?? 0;
  const changeAbs = hoveredCandle && basePrice > 0 ? hoveredCandle.close - basePrice : null;
  const changePct = changeAbs !== null && basePrice > 0 ? (changeAbs / basePrice) * 100 : null;
  const isUp = hoveredCandle ? hoveredCandle.close >= hoveredCandle.open : true;

  const commitRename = (drawing: ChartDrawing) => {
    const next = draftName.trim();
    setEditingId(null);
    if (next && next !== (drawing.label_text || getToolDisplayName(drawing.tool_type, drawing.layer_level))) {
      onRename(drawing, next);
    }
  };

  return (
    <aside className="tv-rightbar" aria-label="对象树与数据窗口">
      <div className="tv-rightbar-tabs">
        <button
          type="button"
          className={`tv-tab-btn ${panel === 'tree' ? 'active' : ''}`}
          onClick={() => onSelectTab('tree')}
        >
          对象树
        </button>
        <button
          type="button"
          className={`tv-tab-btn ${panel === 'data' ? 'active' : ''}`}
          onClick={() => onSelectTab('data')}
        >
          数据窗口
        </button>
      </div>

      {panel === 'tree' ? (
        <div className="tv-tree-list">
          {rows.length === 0 && <div className="tv-tree-empty">还没有绘图对象</div>}
          {rows.map((item) => {
            const fallback = getToolDisplayName(item.tool_type, item.layer_level);
            const name = item.label_text?.trim() || fallback;
            const selected = item.id === selectedId;
            return (
              <div
                key={item.id}
                className={`tv-tree-row ${selected ? 'selected' : ''} ${item.visible ? '' : 'hidden-row'}`}
                onClick={() => onSelectDrawing(item.id)}
              >
                <div className="tv-tree-row-left">
                  <RowIcon />
                  {editingId === item.id ? (
                    <input
                      className="tv-tree-rename"
                      autoFocus
                      value={draftName}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setDraftName(e.target.value)}
                      onBlur={() => commitRename(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(item);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                    />
                  ) : (
                    <span
                      className="tv-tree-row-name"
                      title={name}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingId(item.id);
                        setDraftName(name);
                      }}
                    >
                      {name}
                    </span>
                  )}
                </div>
                <div className="tv-tree-row-actions">
                  <button
                    type="button"
                    className="tv-row-icon-btn"
                    title={item.visible ? '隐藏' : '显示'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVisible(item);
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                      {item.visible ? (
                        <>
                          <path d="M1.6 8S4 4.2 8 4.2 14.4 8 14.4 8 12 11.8 8 11.8 1.6 8 1.6 8z" fill="none" stroke="currentColor" strokeWidth="1.3" />
                          <circle cx="8" cy="8" r="1.6" fill="currentColor" />
                        </>
                      ) : (
                        <path d="M2.2 2.8l11.6 10.4M3.4 5.6C2.2 6.6 1.6 8 1.6 8S4 11.8 8 11.8c1 .1 1.9-.2 2.6-.6M6.2 4.6C6.8 4.3 7.4 4.2 8 4.2c4 0 6.4 3.8 6.4 3.8a10 10 0 0 1-1.6 1.8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                      )}
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="tv-row-icon-btn"
                    title="删除"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(item.id);
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3.5 4.8h9M6.2 4.8V3.6h3.6v1.2M5.4 4.8l.5 7.6h4.2l.5-7.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="tv-data-window">
          <div className="tv-dw-symbol">
            {symbol} · {timeframe}
          </div>
          {hoveredCandle ? (
            <div className="tv-dw-rows">
              <DwRow k="时间" v={formatFullDateTime(hoveredCandle.time)} />
              <DwRow k="开盘" v={formatPrice(hoveredCandle.open)} tone={isUp ? 'up' : 'down'} />
              <DwRow k="最高" v={formatPrice(hoveredCandle.high)} tone={isUp ? 'up' : 'down'} />
              <DwRow k="最低" v={formatPrice(hoveredCandle.low)} tone={isUp ? 'up' : 'down'} />
              <DwRow k="收盘" v={formatPrice(hoveredCandle.close)} tone={isUp ? 'up' : 'down'} />
              <DwRow
                k="涨跌额"
                v={changeAbs === null ? '—' : `${changeAbs >= 0 ? '+' : ''}${formatPrice(changeAbs)}`}
                tone={changeAbs !== null && changeAbs < 0 ? 'down' : 'up'}
              />
              <DwRow
                k="涨跌幅"
                v={changePct === null ? '—' : `${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`}
                tone={changePct !== null && changePct < 0 ? 'down' : 'up'}
              />
              <DwRow k="成交量" v={formatVolume(hoveredCandle.volume)} />
            </div>
          ) : (
            <div className="tv-tree-empty">把十字光标移到 K 线上查看开高低收。</div>
          )}
        </div>
      )}
    </aside>
  );
}

function DwRow({ k, v, tone }: { k: string; v: string; tone?: 'up' | 'down' }) {
  return (
    <div className="tv-dw-row">
      <span className="tv-dw-key">{k}</span>
      <span className={`tv-dw-val ${tone ?? ''}`}>{v}</span>
    </div>
  );
}
