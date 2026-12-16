import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Trash2 } from 'lucide-react';
import {
  formatFullDateTime,
  formatObjectRowTitle,
  formatPrice,
  formatVolume,
  getObjectTreeGroup,
  isUnconfirmedDrawing,
  OBJECT_TREE_GROUPS,
  WAVE_COLORS,
} from '../constants/waveSpec';
import type {
  ActiveTool,
  Candle,
  ChartDrawing,
  LineStyleType,
  ObjectTreeGroupKey,
  SymbolKey,
  Timeframe,
} from '../types/chart';

interface ObjectTreeProps {
  symbol: SymbolKey;
  drawings: ChartDrawing[];
  selectedId: string | null;
  timeframe: Timeframe;
  filterByTimeframe: boolean;
  onToggleFilterByTimeframe: () => void;
  onSelect: (id: string) => void;
  onSelectTool: (tool: ActiveTool) => void;
  onToggleVisible: (drawing: ChartDrawing) => void;
  onToggleGroupVisible: (group: ObjectTreeGroupKey, nextVisible: boolean) => void;
  onUpdateLineStyle: (id: string, style: LineStyleType) => void;
  onClone: (drawing: ChartDrawing) => void;
  onDelete: (id: string) => void;
  onPromote: (drawing: ChartDrawing) => void;
  hoveredCandle: Candle | null;
  prevCandle: Candle | null;
}

const LINE_STYLE_LABELS: Array<{ key: LineStyleType; label: string }> = [
  { key: 'solid', label: '实线' },
  { key: 'dashed', label: '虚线' },
  { key: 'dotted', label: '点线' },
];

export function ObjectTree({
  symbol,
  drawings,
  selectedId,
  timeframe,
  filterByTimeframe,
  onToggleFilterByTimeframe,
  onSelect,
  onSelectTool,
  onToggleVisible,
  onToggleGroupVisible,
  onUpdateLineStyle,
  onClone,
  onDelete,
  onPromote,
  hoveredCandle,
  prevCandle,
}: ObjectTreeProps) {
  const [activeTab, setActiveTab] = useState<'tree' | 'data'>('tree');
  const [openGroups, setOpenGroups] = useState<Record<ObjectTreeGroupKey, boolean>>({
    primary: true,
    intermediate: true,
    minor: true,
    auxiliary: true,
  });

  const grouped: Record<ObjectTreeGroupKey, ChartDrawing[]> = {
    primary: [],
    intermediate: [],
    minor: [],
    auxiliary: [],
  };
  for (const d of drawings) {
    grouped[getObjectTreeGroup(d)].push(d);
  }

  const selectedDrawing = selectedId ? drawings.find((d) => d.id === selectedId) ?? null : null;

  const toggleGroup = (key: ObjectTreeGroupKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Data window metrics
  const basePrice =
    prevCandle && prevCandle.close > 0 ? prevCandle.close : hoveredCandle?.open ?? 0;
  const changeAbs = hoveredCandle && basePrice > 0 ? hoveredCandle.close - basePrice : null;
  const changePct =
    changeAbs !== null && basePrice > 0 ? (changeAbs / basePrice) * 100 : null;
  const amplitudePct =
    hoveredCandle && hoveredCandle.low > 0
      ? ((hoveredCandle.high - hoveredCandle.low) / hoveredCandle.low) * 100
      : null;
  const isUp = hoveredCandle ? hoveredCandle.close >= hoveredCandle.open : true;

  return (
    <aside className="tv-rightbar" aria-label="右侧对象树与数据窗口">
      <div className="tv-rightbar-tabs">
        <div className="tv-tab-strip">
          <button
            type="button"
            className={`tv-tab-btn ${activeTab === 'tree' ? 'active' : ''}`}
            onClick={() => setActiveTab('tree')}
          >
            <span>对象树</span>
            <span className="tv-tab-count">{drawings.length}</span>
          </button>
          <button
            type="button"
            className={`tv-tab-btn ${activeTab === 'data' ? 'active' : ''}`}
            onClick={() => setActiveTab('data')}
          >
            <span>数据窗口</span>
          </button>
        </div>

        {activeTab === 'tree' && (
          <button
            type="button"
            className={`tv-scope-btn ${filterByTimeframe ? 'active' : ''}`}
            onClick={onToggleFilterByTimeframe}
            title="切换显示全周期或仅当前周期画线"
          >
            {filterByTimeframe ? `仅 ${timeframe.toUpperCase()}` : '全周期'}
          </button>
        )}
      </div>

      {activeTab === 'tree' ? (
        <>
          <div className="tv-tree-list">
            {OBJECT_TREE_GROUPS.map((group) => {
              const items = grouped[group.key];
              const isOpen = openGroups[group.key];
              const anyVisible = items.some((i) => i.visible);

              return (
                <div className="tv-group-section" key={group.key}>
                  <div className="tv-group-row" onClick={() => toggleGroup(group.key)}>
                    <div className="tv-group-row-left">
                      {isOpen ? (
                        <ChevronDown size={13} strokeWidth={1.5} color="#787B86" />
                      ) : (
                        <ChevronRight size={13} strokeWidth={1.5} color="#787B86" />
                      )}
                      <span className="tv-dot" style={{ background: group.dotColor }} />
                      <span className="tv-group-title">{group.title}</span>
                      <span className="tv-group-count">{items.length}</span>
                    </div>

                    {items.length > 0 && (
                      <div className="tv-group-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="tv-row-icon-btn"
                          title={anyVisible ? '整组隐藏' : '整组显示'}
                          onClick={() => onToggleGroupVisible(group.key, !anyVisible)}
                        >
                          {anyVisible ? (
                            <Eye size={13} strokeWidth={1.5} />
                          ) : (
                            <EyeOff size={13} strokeWidth={1.5} />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {isOpen && items.length > 0 && (
                    <div className="tv-group-items">
                      {items.map((item) => {
                        const isSelected = item.id === selectedId;
                        const isUnconfirmed = isUnconfirmedDrawing(item);

                        return (
                          <div
                            key={item.id}
                            className={`tv-tree-row ${isSelected ? 'selected' : ''} ${
                              item.visible ? '' : 'hidden-row'
                            }`}
                            onClick={() => onSelect(item.id)}
                          >
                            <div className="tv-tree-row-left">
                              <span className="tv-dot" style={{ background: item.color }} />
                              <span className="tv-tree-row-name">{formatObjectRowTitle(item)}</span>
                            </div>

                            <div
                              className="tv-tree-row-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isUnconfirmed && (
                                <button
                                  type="button"
                                  className="tv-promote-btn"
                                  title="去掉 ? 并按符号类型转为海蓝/黑色/绿色正式波浪"
                                  onClick={() => onPromote(item)}
                                >
                                  <Check size={11} strokeWidth={2} />
                                  <span>转正</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="tv-row-icon-btn"
                                title={item.visible ? '隐藏' : '显示'}
                                aria-label={item.visible ? '隐藏' : '显示'}
                                onClick={() => onToggleVisible(item)}
                              >
                                {item.visible ? (
                                  <Eye size={13} strokeWidth={1.5} />
                                ) : (
                                  <EyeOff size={13} strokeWidth={1.5} />
                                )}
                              </button>
                              <button
                                type="button"
                                className="tv-row-icon-btn danger"
                                title="删除"
                                aria-label="删除"
                                onClick={() => onDelete(item.id)}
                              >
                                <Trash2 size={13} strokeWidth={1.5} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {drawings.length === 0 && (
              <div className="tv-quickstart">
                <div className="tv-quickstart-title">快速开始波浪标注</div>
                <div className="tv-quickstart-desc">
                  所有画线与波浪坐标自动持久化到本地 SQLite，切换周期不丢失。
                </div>
                <div className="tv-quickstart-grid">
                  <button
                    type="button"
                    className="tv-quickstart-btn"
                    onClick={() => onSelectTool('wave_primary')}
                  >
                    <span className="tv-dot" style={{ background: WAVE_COLORS.primary }} />
                    <span>海蓝主浪 I–V</span>
                  </button>
                  <button
                    type="button"
                    className="tv-quickstart-btn"
                    onClick={() => onSelectTool('trendline')}
                  >
                    <span className="tv-dot" style={{ background: WAVE_COLORS.intermediate }} />
                    <span>趋势辅助线</span>
                  </button>
                  <button
                    type="button"
                    className="tv-quickstart-btn"
                    onClick={() => onSelectTool('fib_retracement')}
                  >
                    <span className="tv-dot" style={{ background: '#787B86' }} />
                    <span>斐波那契回撤</span>
                  </button>
                  <button
                    type="button"
                    className="tv-quickstart-btn"
                    onClick={() => onSelectTool('invalidation')}
                  >
                    <span className="tv-dot" style={{ background: WAVE_COLORS.invalidation }} />
                    <span>砖红失效线</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Selected Object Inspector */}
          {selectedDrawing && (
            <div className="tv-inspector">
              <div className="tv-inspector-head">
                <span className="tv-inspector-title">{formatObjectRowTitle(selectedDrawing)}</span>
                <span className="tv-inspector-tf">{selectedDrawing.timeframe.toUpperCase()}</span>
              </div>

              {selectedDrawing.points[0] && (
                <div className="tv-inspector-row">
                  <span className="tv-dw-key">锚点价格</span>
                  <span className="tv-dw-val">
                    {formatPrice(selectedDrawing.points[0].price)}
                    {selectedDrawing.points[1]
                      ? ` → ${formatPrice(selectedDrawing.points[1].price)}`
                      : ''}
                  </span>
                </div>
              )}

              {selectedDrawing.tool_type !== 'wave_label' &&
                selectedDrawing.tool_type !== 'text_note' && (
                  <div className="tv-inspector-row">
                    <span className="tv-dw-key">线型</span>
                    <div className="tv-mini-chips">
                      {LINE_STYLE_LABELS.map((ls) => (
                        <button
                          key={ls.key}
                          type="button"
                          className={`tv-mini-chip ${
                            selectedDrawing.line_style === ls.key ? 'active' : ''
                          }`}
                          onClick={() => onUpdateLineStyle(selectedDrawing.id, ls.key)}
                        >
                          {ls.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              <div className="tv-inspector-actions">
                {isUnconfirmedDrawing(selectedDrawing) && (
                  <button
                    type="button"
                    className="tv-promote-btn"
                    onClick={() => onPromote(selectedDrawing)}
                  >
                    <Check size={11} strokeWidth={2} />
                    <span>一键转正</span>
                  </button>
                )}
                <button
                  type="button"
                  className="tv-inspector-btn"
                  onClick={() => onClone(selectedDrawing)}
                >
                  <Copy size={12} strokeWidth={1.5} />
                  <span>克隆</span>
                </button>
                <button
                  type="button"
                  className="tv-inspector-btn danger"
                  onClick={() => onDelete(selectedDrawing.id)}
                >
                  <Trash2 size={12} strokeWidth={1.5} />
                  <span>删除</span>
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="tv-data-window">
          <div className="tv-dw-header">
            <span>{symbol}</span>
            <span>{timeframe.toUpperCase()}</span>
          </div>
          {hoveredCandle ? (
            <div className="tv-dw-rows">
              <div className="tv-dw-row">
                <span className="tv-dw-key">时间</span>
                <span className="tv-dw-val">{formatFullDateTime(hoveredCandle.time)}</span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">开盘</span>
                <span className={`tv-dw-val ${isUp ? 'up' : 'down'}`}>
                  {formatPrice(hoveredCandle.open)}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">最高</span>
                <span className={`tv-dw-val ${isUp ? 'up' : 'down'}`}>
                  {formatPrice(hoveredCandle.high)}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">最低</span>
                <span className={`tv-dw-val ${isUp ? 'up' : 'down'}`}>
                  {formatPrice(hoveredCandle.low)}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">收盘</span>
                <span className={`tv-dw-val ${isUp ? 'up' : 'down'}`}>
                  {formatPrice(hoveredCandle.close)}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">涨跌额</span>
                <span
                  className={`tv-dw-val ${
                    changeAbs !== null && changeAbs >= 0 ? 'up' : 'down'
                  }`}
                >
                  {changeAbs !== null
                    ? `${changeAbs >= 0 ? '+' : ''}${formatPrice(changeAbs)}`
                    : '—'}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">涨跌幅</span>
                <span
                  className={`tv-dw-val ${
                    changePct !== null && changePct >= 0 ? 'up' : 'down'
                  }`}
                >
                  {changePct !== null
                    ? `${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`
                    : '—'}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">振幅</span>
                <span className="tv-dw-val">
                  {amplitudePct !== null ? `${amplitudePct.toFixed(2)}%` : '—'}
                </span>
              </div>
              <div className="tv-dw-row">
                <span className="tv-dw-key">成交量</span>
                <span className="tv-dw-val">{formatVolume(hoveredCandle.volume)}</span>
              </div>
            </div>
          ) : (
            <div className="tv-tree-empty">悬停任意 K 线查看 OHLC 与成交量明细。</div>
          )}
        </div>
      )}
    </aside>
  );
}
