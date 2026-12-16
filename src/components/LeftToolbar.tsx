import { useEffect, useRef, useState } from 'react';
import type { ActiveTool, CursorMode } from '../types/chart';
import type { MagnetMode } from '../utils/coordinates';

type IconName =
  | 'cross'
  | 'dot'
  | 'arrow'
  | 'eraser'
  | 'trend'
  | 'ray'
  | 'info'
  | 'extended'
  | 'angle'
  | 'hline'
  | 'hray'
  | 'vline'
  | 'crossline'
  | 'channel'
  | 'disjoint'
  | 'regression'
  | 'pitchfork'
  | 'schiff'
  | 'fib'
  | 'fibext'
  | 'fibchan'
  | 'fibtime'
  | 'fibfan'
  | 'fibarc'
  | 'gannbox'
  | 'gannfan'
  | 'pattern'
  | 'impulse'
  | 'abc'
  | 'cycle'
  | 'sine'
  | 'position'
  | 'forecast'
  | 'bars'
  | 'ghost'
  | 'projection'
  | 'range'
  | 'brush'
  | 'highlighter'
  | 'arrowmark'
  | 'rect'
  | 'rotated'
  | 'path'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'arc'
  | 'curve'
  | 'text'
  | 'note'
  | 'pin'
  | 'callout'
  | 'comment'
  | 'pricetag'
  | 'sign'
  | 'flag'
  | 'smiley'
  | 'measure'
  | 'zoom'
  | 'zoomout'
  | 'magnet'
  | 'stay'
  | 'lock'
  | 'unlock'
  | 'eye'
  | 'eyeoff'
  | 'chain'
  | 'trash';

type Entry =
  | { kind: 'cursor'; mode: CursorMode; label: string; icon: IconName }
  | { kind: 'tool'; tool: ActiveTool; label: string; icon: IconName; section?: string }
  | { kind: 'glyph'; glyph: string; label: string };

interface ToolGroup {
  key: string;
  layout?: 'grid';
  entries: Entry[];
}

const CURSOR: ToolGroup = {
  key: 'cursor',
  entries: [
    { kind: 'cursor', mode: 'crosshair', label: '十字线', icon: 'cross' },
    { kind: 'cursor', mode: 'dot', label: '圆点', icon: 'dot' },
    { kind: 'cursor', mode: 'arrow', label: '箭头', icon: 'arrow' },
    { kind: 'tool', tool: 'eraser', label: '橡皮擦', icon: 'eraser' },
  ],
};

const DRAW_GROUPS: ToolGroup[] = [
  {
    key: 'waves',
    entries: [
      { kind: 'tool', tool: 'wave_primary', label: '大级别海蓝 I–V / A–C', icon: 'impulse', section: '浪标' },
      { kind: 'tool', tool: 'wave_intermediate', label: '中级别纯黑 (1)–(5)', icon: 'abc', section: '浪标' },
      { kind: 'tool', tool: 'wave_minor', label: '小级别翠绿 1–5 / a–c', icon: 'abc', section: '浪标' },
      { kind: 'tool', tool: 'price_target', label: '价格目标短横线', icon: 'hline', section: '投射' },
      { kind: 'tool', tool: 'invalidation', label: '止损 / 结构失效位', icon: 'hline', section: '投射' },
    ],
  },
  {
    key: 'lines',
    entries: [
      { kind: 'tool', tool: 'trendline', label: '趋势线', icon: 'trend', section: '线条' },
      { kind: 'tool', tool: 'ray', label: '射线', icon: 'ray', section: '线条' },
      { kind: 'tool', tool: 'info_line', label: '信息线', icon: 'info', section: '线条' },
      { kind: 'tool', tool: 'extended_line', label: '延伸线', icon: 'extended', section: '线条' },
      { kind: 'tool', tool: 'trend_angle', label: '趋势角度', icon: 'angle', section: '线条' },
      { kind: 'tool', tool: 'horizontal_line', label: '水平线', icon: 'hline', section: '线条' },
      { kind: 'tool', tool: 'invalidation', label: '止损 / 结构失效位', icon: 'hline', section: '线条' },
      { kind: 'tool', tool: 'horizontal_ray', label: '水平射线', icon: 'hray', section: '线条' },
      { kind: 'tool', tool: 'vertical_line', label: '垂直线', icon: 'vline', section: '线条' },
      { kind: 'tool', tool: 'cross_line', label: '十字线', icon: 'crossline', section: '线条' },
      { kind: 'tool', tool: 'channel', label: '平行通道', icon: 'channel', section: '通道' },
      { kind: 'tool', tool: 'disjoint_channel', label: '不相交通道', icon: 'disjoint', section: '通道' },
      { kind: 'tool', tool: 'regression_trend', label: '回归趋势', icon: 'regression', section: '通道' },
      { kind: 'tool', tool: 'pitchfork', label: '标准干草叉', icon: 'pitchfork', section: '干草叉' },
      { kind: 'tool', tool: 'schiff_pitchfork', label: '希夫干草叉', icon: 'schiff', section: '干草叉' },
    ],
  },
  {
    key: 'fib',
    entries: [
      { kind: 'tool', tool: 'fib_retracement', label: '斐波那契回撤', icon: 'fib', section: '斐波那契' },
      { kind: 'tool', tool: 'fib_extension', label: '趋势扩展斐波那契', icon: 'fibext', section: '斐波那契' },
      { kind: 'tool', tool: 'fib_channel', label: '斐波那契通道', icon: 'fibchan', section: '斐波那契' },
      { kind: 'tool', tool: 'fib_time_zone', label: '斐波那契时间区', icon: 'fibtime', section: '斐波那契' },
      { kind: 'tool', tool: 'fib_trend_time', label: '趋势斐波那契时间', icon: 'fibtime', section: '斐波那契' },
      { kind: 'tool', tool: 'fib_speed_fan', label: '斐波那契扇形', icon: 'fibfan', section: '斐波那契' },
      { kind: 'tool', tool: 'fib_speed_arcs', label: '斐波那契圆弧', icon: 'fibarc', section: '斐波那契' },
      { kind: 'tool', tool: 'gann_box', label: '江恩箱', icon: 'gannbox', section: '江恩' },
      { kind: 'tool', tool: 'gann_fan', label: '江恩扇形', icon: 'gannfan', section: '江恩' },
    ],
  },
  {
    key: 'patterns',
    entries: [
      { kind: 'tool', tool: 'pattern_xabcd', label: 'XABCD 形态', icon: 'pattern', section: '形态' },
      { kind: 'tool', tool: 'pattern_cypher', label: 'Cypher 形态', icon: 'pattern', section: '形态' },
      { kind: 'tool', tool: 'pattern_abcd', label: 'ABCD 形态', icon: 'pattern', section: '形态' },
      { kind: 'tool', tool: 'pattern_triangle_abcd', label: '三角形形态', icon: 'triangle', section: '形态' },
      { kind: 'tool', tool: 'pattern_three_drives', label: '三驱形态', icon: 'pattern', section: '形态' },
      { kind: 'tool', tool: 'pattern_head_shoulders', label: '头肩形态', icon: 'pattern', section: '形态' },
      { kind: 'tool', tool: 'ew_impulse', label: '艾略特驱动浪 (12345)', icon: 'impulse', section: '艾略特波浪' },
      { kind: 'tool', tool: 'ew_correction', label: '艾略特调整浪 (ABC)', icon: 'abc', section: '艾略特波浪' },
      { kind: 'tool', tool: 'ew_triangle', label: '艾略特三角形浪 (ABCDE)', icon: 'pattern', section: '艾略特波浪' },
      { kind: 'tool', tool: 'ew_double_combo', label: '艾略特双重三浪 (WXY)', icon: 'abc', section: '艾略特波浪' },
      { kind: 'tool', tool: 'ew_triple_combo', label: '艾略特三重三浪 (WXYXZ)', icon: 'pattern', section: '艾略特波浪' },
      { kind: 'tool', tool: 'cycle_lines', label: '循环线', icon: 'cycle', section: '周期' },
      { kind: 'tool', tool: 'time_cycles', label: '时间周期', icon: 'cycle', section: '周期' },
      { kind: 'tool', tool: 'sine_line', label: '正弦线', icon: 'sine', section: '周期' },
    ],
  },
  {
    key: 'position',
    entries: [
      { kind: 'tool', tool: 'long_position', label: '多头头寸', icon: 'position', section: '头寸盈亏比' },
      { kind: 'tool', tool: 'short_position', label: '空头头寸', icon: 'position', section: '头寸盈亏比' },
      { kind: 'tool', tool: 'forecast', label: '预测', icon: 'forecast', section: '预测与投射' },
      { kind: 'tool', tool: 'bars_pattern', label: 'K线形态克隆', icon: 'bars', section: '预测与投射' },
      { kind: 'tool', tool: 'ghost_feed', label: '幽灵 Feed', icon: 'ghost', section: '预测与投射' },
      { kind: 'tool', tool: 'projection', label: '价格投射', icon: 'projection', section: '预测与投射' },
      { kind: 'tool', tool: 'price_range', label: '价格范围', icon: 'range', section: '范围测量' },
      { kind: 'tool', tool: 'date_range', label: '日期范围', icon: 'range', section: '范围测量' },
      { kind: 'tool', tool: 'date_price_range', label: '日期和价格范围', icon: 'range', section: '范围测量' },
    ],
  },
  {
    key: 'draw',
    entries: [
      { kind: 'tool', tool: 'brush', label: '画笔', icon: 'brush', section: '画笔' },
      { kind: 'tool', tool: 'highlighter', label: '高亮笔', icon: 'highlighter', section: '画笔' },
      { kind: 'tool', tool: 'arrow_marker', label: '箭头标记', icon: 'arrowmark', section: '箭头' },
      { kind: 'tool', tool: 'arrow_line', label: '箭头线', icon: 'ray', section: '箭头' },
      { kind: 'tool', tool: 'arrow_up', label: '向上箭头', icon: 'arrowmark', section: '箭头' },
      { kind: 'tool', tool: 'arrow_down', label: '向下箭头', icon: 'arrowmark', section: '箭头' },
      { kind: 'tool', tool: 'rect_zone', label: '矩形', icon: 'rect', section: '几何图形' },
      { kind: 'tool', tool: 'rotated_rect', label: '旋转矩形', icon: 'rotated', section: '几何图形' },
      { kind: 'tool', tool: 'polyline_shape', label: '路径', icon: 'path', section: '几何图形' },
      { kind: 'tool', tool: 'circle_shape', label: '圆形', icon: 'circle', section: '几何图形' },
      { kind: 'tool', tool: 'ellipse_shape', label: '椭圆', icon: 'ellipse', section: '几何图形' },
      { kind: 'tool', tool: 'path_arrow', label: '多边形', icon: 'path', section: '几何图形' },
      { kind: 'tool', tool: 'triangle_pattern', label: '三角形', icon: 'triangle', section: '几何图形' },
      { kind: 'tool', tool: 'arc_shape', label: '弧形', icon: 'arc', section: '几何图形' },
      { kind: 'tool', tool: 'curve_shape', label: '曲线', icon: 'curve', section: '几何图形' },
    ],
  },
  {
    key: 'text',
    entries: [
      { kind: 'tool', tool: 'text_note', label: '文字', icon: 'text' },
      { kind: 'tool', tool: 'text_note', label: '锚定文字', icon: 'text' },
      { kind: 'tool', tool: 'comment', label: '笔记', icon: 'note' },
      { kind: 'tool', tool: 'price_note', label: '价格笔记', icon: 'pricetag' },
      { kind: 'tool', tool: 'pin_anchor', label: '固定位置图钉', icon: 'pin' },
      { kind: 'tool', tool: 'callout', label: '标注框', icon: 'callout' },
      { kind: 'tool', tool: 'comment', label: '评论气泡', icon: 'comment' },
      { kind: 'tool', tool: 'price_label', label: '价格标签', icon: 'pricetag' },
      { kind: 'tool', tool: 'signpost', label: '路标', icon: 'sign' },
      { kind: 'tool', tool: 'flag_mark', label: '旗帜标记', icon: 'flag' },
    ],
  },
  {
    key: 'icons',
    layout: 'grid',
    entries: [
      { kind: 'glyph', glyph: '✓', label: '对勾' },
      { kind: 'glyph', glyph: '✕', label: '叉号' },
      { kind: 'glyph', glyph: '↑', label: '上箭头' },
      { kind: 'glyph', glyph: '↓', label: '下箭头' },
      { kind: 'glyph', glyph: '★', label: '星标' },
      { kind: 'glyph', glyph: '!', label: '感叹号' },
      { kind: 'glyph', glyph: '⚑', label: '旗帜' },
      { kind: 'glyph', glyph: 'B', label: '买' },
      { kind: 'glyph', glyph: 'S', label: '卖' },
    ],
  },
];

interface LeftToolbarProps {
  activeTool: ActiveTool;
  cursorMode: CursorMode;
  onSelectTool: (tool: ActiveTool) => void;
  onChangeCursorMode: (mode: CursorMode) => void;
  magnetMode: MagnetMode;
  onCycleMagnetMode: () => void;
  onSetMagnetMode: (mode: MagnetMode) => void;
  stayInDrawingMode: boolean;
  onToggleStayInDrawingMode: () => void;
  drawingsLocked: boolean;
  onToggleLockDrawings: () => void;
  hideAllDrawings: boolean;
  indicatorsHidden: boolean;
  onToggleHideAllDrawings: () => void;
  onToggleHideIndicators: () => void;
  onToggleHideBoth: () => void;
  syncDrawings: boolean;
  onToggleSyncDrawings: () => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
  onClearAll: () => void;
  onRemoveIndicators: () => void;
  onRemoveBoth: () => void;
  onPickIcon: (glyph: string) => void;
  activeGlyph: string;
  canUndoZoom: boolean;
  onUndoZoom: () => void;
}

const STROKE = {
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  fill: 'none' as const,
};

function ToolIcon({ name }: { name: IconName }) {
  const p = STROKE;
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      {name === 'cross' && (
        <>
          <path d="M12 3.2v5.2M12 15.6v5.2M3.2 12h5.2M15.6 12h5.2" {...p} />
        </>
      )}
      {name === 'dot' && <circle cx="12" cy="12" r="3" fill="currentColor" />}
      {name === 'arrow' && <path d="M6.2 4.2 18 11.2l-6.4.7 2.5 6.4-2.2.9-2.6-6.6L6.2 16z" {...p} />}
      {name === 'eraser' && <path d="M4.2 15.2 11.2 8a1.7 1.7 0 0 1 2.4 0l2.2 2.2a1.7 1.7 0 0 1 0 2.4L9.2 19.2H5.2zM8.5 19.2H20" {...p} />}
      {name === 'trend' && (
        <>
          <circle cx="6.2" cy="16.4" r="1.7" {...p} />
          <circle cx="17.8" cy="7.2" r="1.7" {...p} />
          <path d="M7.6 15.3 16.4 8.3" {...p} />
        </>
      )}
      {name === 'ray' && (
        <>
          <circle cx="6" cy="16.5" r="1.6" {...p} />
          <path d="M7.4 15.4 17.2 7.2" {...p} />
          <path d="M14.2 6.4h4.2V10.6" {...p} />
        </>
      )}
      {name === 'info' && (
        <>
          <circle cx="6" cy="16.5" r="1.6" {...p} />
          <circle cx="17" cy="8" r="1.6" {...p} />
          <path d="M7.3 15.4 15.6 9.2" {...p} />
          <path d="M14.2 14.2h5.2M14.2 16.6h5.2M14.2 19h3.4" {...p} />
        </>
      )}
      {name === 'extended' && (
        <>
          <path d="M3.5 18.5 20.5 5.5" {...p} />
          <circle cx="8" cy="15" r="1.45" {...p} />
          <circle cx="16" cy="9" r="1.45" {...p} />
        </>
      )}
      {name === 'angle' && (
        <>
          <path d="M5 18.5h13M5 18.5 17 7" {...p} />
          <path d="M9.2 18.5A6 6 0 0 1 12.2 13" {...p} />
        </>
      )}
      {name === 'hline' && <path d="M3.5 12h17" {...p} />}
      {name === 'hray' && (
        <>
          <circle cx="6" cy="12" r="1.55" {...p} />
          <path d="M7.6 12H15" {...p} />
          <rect x="15.2" y="8.7" width="5" height="6.6" {...p} />
        </>
      )}
      {name === 'vline' && <path d="M12 3.2v17.6" {...p} />}
      {name === 'crossline' && (
        <>
          <path d="M3.5 12h17M12 3.2v17.6" {...p} />
        </>
      )}
      {name === 'channel' && (
        <>
          <path d="M4 15.5 15.5 6.5M8 19.2 19.5 10.2" {...p} />
        </>
      )}
      {name === 'disjoint' && (
        <>
          <path d="M4 10.5 14 6M10 18.5 20 14" {...p} />
        </>
      )}
      {name === 'regression' && (
        <>
          <path d="M4 16.5 20 8" {...p} />
          <path d="M6 14.2 7.2 16.6M10 12.2 11.2 14.6M14 10.2 15.2 12.6" {...p} />
        </>
      )}
      {name === 'pitchfork' && (
        <>
          <path d="M12 19 V8M12 12 6 6M12 12l6-6" {...p} />
          <circle cx="12" cy="19" r="1.3" {...p} />
        </>
      )}
      {name === 'schiff' && (
        <>
          <path d="M7 18 V9M7 12l5-6M7 12l8-4" {...p} />
        </>
      )}
      {name === 'fib' && (
        <>
          <path d="M6 4.5v15M12 4.5v15M18 4.5v15" {...p} />
          <circle cx="6" cy="15" r="1.25" {...p} />
          <circle cx="12" cy="9" r="1.25" {...p} />
          <circle cx="18" cy="13" r="1.25" {...p} />
        </>
      )}
      {name === 'fibext' && <path d="M4 17.5 9 9l5 4 6-7M4 7h16M4 12h16M4 19h16" {...p} />}
      {name === 'fibchan' && <path d="M4 8h16M4 12h16M4 16h16M6 18.5 18 5.5" {...p} />}
      {name === 'fibtime' && <path d="M6 4.5v15M12 4.5v15M18 4.5v15M5 18.5h14" {...p} />}
      {name === 'fibfan' && (
        <>
          <path d="M5 18.5 19 6M5 18.5 19 10.5M5 18.5 19 15" {...p} />
          <circle cx="5" cy="18.5" r="1.3" {...p} />
        </>
      )}
      {name === 'fibarc' && (
        <>
          <path d="M6 18a8 8 0 0 1 13-6" {...p} />
          <path d="M6 18a5 5 0 0 1 8-4" {...p} />
          <circle cx="6" cy="18" r="1.3" {...p} />
        </>
      )}
      {name === 'gannbox' && <path d="M5 6h14v12H5zM5 10h14M5 14h14M9 6v12M15 6v12" {...p} />}
      {name === 'gannfan' && (
        <>
          <path d="M5 18.5 19 6.5M5 18.5h14M5 18.5V6.5M5 18.5 19 12" {...p} />
        </>
      )}
      {name === 'pattern' && (
        <>
          <path d="M3.5 16.5 8 8.5 12 13.2 16.2 6.2 20.5 11" {...p} />
          <circle cx="3.5" cy="16.5" r="1.15" {...p} />
          <circle cx="8" cy="8.5" r="1.15" {...p} />
          <circle cx="12" cy="13.2" r="1.15" {...p} />
          <circle cx="16.2" cy="6.2" r="1.15" {...p} />
          <circle cx="20.5" cy="11" r="1.15" {...p} />
          <text x="6.2" y="7.2" fill="currentColor" fontSize="5.2" fontFamily="sans-serif">A</text>
          <text x="17.4" y="5.2" fill="currentColor" fontSize="5.2" fontFamily="sans-serif">E</text>
        </>
      )}
      {name === 'impulse' && <path d="M3.2 18 7.2 9.2 11 13.6 15.2 5.2 18.4 10.6 21.2 4.2" {...p} />}
      {name === 'abc' && <path d="M4 17.2 9.2 8.2 14 13.6 20.2 6.2" {...p} />}
      {name === 'cycle' && (
        <>
          <path d="M5 5.5v13M10 5.5v13M15 5.5v13M20 5.5v13" {...p} />
        </>
      )}
      {name === 'sine' && <path d="M3 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0" {...p} />}
      {name === 'position' && (
        <>
          <circle cx="5.5" cy="7.5" r="1.25" {...p} />
          <circle cx="18.5" cy="7.5" r="1.25" {...p} />
          <path d="M6.8 7.5h10.4" {...p} />
          <circle cx="5.5" cy="16.5" r="1.25" {...p} />
          <circle cx="18.5" cy="16.5" r="1.25" {...p} />
          <path d="M6.8 16.5h10.4" {...p} />
          <text x="9.1" y="14.6" fill="currentColor" fontSize="7.5" fontFamily="sans-serif" fontWeight="700">L</text>
        </>
      )}
      {name === 'forecast' && <path d="M4 16.5c3-1 4-6 7-6s3 5 6 4 3-5 4-6" {...p} />}
      {name === 'bars' && (
        <>
          <path d="M6 15V8M6 9.2h2.2M6 13.2H4M10.5 16V6.5M10.5 8.2h2.2M10.5 13H8.4M15.2 14.5V7M15.2 8.6h2.2M15.2 12.4h-2" {...p} />
        </>
      )}
      {name === 'ghost' && (
        <>
          <path d="M7 18.5V9.5a5 5 0 0 1 10 0v9l-2.2-1.6L12.5 18.5 10.2 16.8z" {...p} />
          <circle cx="10.2" cy="12" r="0.7" fill="currentColor" />
          <circle cx="13.8" cy="12" r="0.7" fill="currentColor" />
        </>
      )}
      {name === 'projection' && <path d="M5 17.5 12 8l7 6" {...p} />}
      {name === 'range' && <path d="M5 7.5h14v9H5zM5 12h14" {...p} />}
      {name === 'brush' && <path d="M14.6 4.4 19.6 9.4 10.2 18.8H5.2v-5z" {...p} />}
      {name === 'highlighter' && (
        <path d="M5.2 16.2 13.2 8.2l3.2 3.2-8 8H5.2zM13.2 8.2l2.2-2.2 3.2 3.2-2.2 2.2" fill="currentColor" opacity="0.25" stroke="currentColor" strokeWidth="1.5" />
      )}
      {name === 'arrowmark' && <path d="M12 4.5v12M8.2 8.2 12 4.5l3.8 3.7" {...p} />}
      {name === 'rect' && <rect x="5" y="6.5" width="14" height="11" {...p} />}
      {name === 'rotated' && <path d="M8 5.5h9.5L19 9v9.5H8z" {...p} />}
      {name === 'path' && <path d="M5 17.5 9 8.5 14 13.5 19 6.5" {...p} />}
      {name === 'circle' && <circle cx="12" cy="12" r="6.2" {...p} />}
      {name === 'ellipse' && <ellipse cx="12" cy="12" rx="7.2" ry="4.6" {...p} />}
      {name === 'triangle' && <path d="M12 5.2 20 18.6H4z" {...p} />}
      {name === 'arc' && <path d="M5 16.5a8 8 0 0 1 14 0" {...p} />}
      {name === 'curve' && <path d="M4.5 16.5c4-8 7 2 11-6 1.2-2.4 2.4-3.2 4-3.2" {...p} />}
      {name === 'text' && (
        <>
          <path d="M6.2 6.2h11.6M7.4 6.2v1.6M16.6 6.2v1.6M12 6.2V18M9.4 18h5.2" {...p} />
        </>
      )}
      {name === 'note' && <path d="M7 5.5h8l3 3V19H7zM15 5.5V9h3" {...p} />}
      {name === 'pin' && (
        <>
          <path d="M12 14.5V20" {...p} />
          <path d="M8.5 8.5 12 4.8l3.5 3.7v3.2H8.5z" {...p} />
        </>
      )}
      {name === 'callout' && <path d="M5 6.5h12v8H9.5L6.5 18v-3.5H5z" {...p} />}
      {name === 'comment' && <path d="M5.5 6.5h13v8h-8L6.5 18v-3.5h-1z" {...p} />}
      {name === 'pricetag' && <path d="M5 8.2h9.2l4.2 3.8-4.2 3.8H5z" {...p} />}
      {name === 'sign' && <path d="M12 4.5v15M8 7.5h8l-1.4 2.4L16 12.3H8" {...p} />}
      {name === 'flag' && <path d="M7 20V4.8M7 5.2h9.2L14 8.6l2.2 3.4H7" {...p} />}
      {name === 'smiley' && (
        <>
          <circle cx="12" cy="12" r="7.2" {...p} />
          <circle cx="9.4" cy="10.6" r="0.8" fill="currentColor" />
          <circle cx="14.6" cy="10.6" r="0.8" fill="currentColor" />
          <path d="M9 14.2c.8 1.3 1.8 1.9 3 1.9s2.2-.6 3-1.9" {...p} />
        </>
      )}
      {name === 'measure' && (
        <>
          <path d="M5.2 18.2 18.4 5" {...p} />
          <path d="M7.4 16.2 9.2 14.4M10.2 13.4 12 11.6M13 10.6 14.8 8.8M15.6 8 17 6.6" {...p} />
        </>
      )}
      {name === 'zoom' && (
        <>
          <circle cx="10.4" cy="10.4" r="5.1" {...p} />
          <path d="M14.2 14.2 19 19M10.4 8.2v4.4M8.2 10.4h4.4" {...p} />
        </>
      )}
      {name === 'zoomout' && (
        <>
          <circle cx="10.4" cy="10.4" r="5.1" {...p} />
          <path d="M14.2 14.2 19 19M8.2 10.4h4.4" {...p} />
        </>
      )}
      {name === 'magnet' && (
        <>
          <path d="M8.2 10.2v4.2a3.8 3.8 0 0 0 7.6 0v-4.2" {...p} />
          <rect x="6.3" y="4.6" width="3.5" height="3.6" {...p} />
          <rect x="14.2" y="4.6" width="3.5" height="3.6" {...p} />
        </>
      )}
      {name === 'stay' && (
        <>
          <path d="M4.8 16.6 11 10.4l2.1 2.1-6.2 6.2H4.8z" {...p} />
          <rect x="13.4" y="4.8" width="5.6" height="4.6" {...p} />
          <path d="M14.8 4.8V3.8a1.5 1.5 0 0 1 3 0v1" {...p} />
        </>
      )}
      {name === 'lock' && (
        <>
          <rect x="6.2" y="10.6" width="11.6" height="8" fill="currentColor" />
          <path d="M8.6 10.6V8a3.4 3.4 0 0 1 6.8 0v2.6" {...p} />
        </>
      )}
      {name === 'unlock' && (
        <>
          <rect x="6.2" y="10.6" width="11.6" height="8" {...p} />
          <path d="M8.6 10.6V8a3.4 3.4 0 0 1 6.4-1.5" {...p} />
        </>
      )}
      {name === 'eye' && (
        <>
          <path d="M3.4 12S6.8 7.2 12 7.2 20.6 12 20.6 12 17.2 16.8 12 16.8 3.4 12 3.4 12z" {...p} />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
          <path d="M16.2 16.2 19.2 19.4" {...p} />
        </>
      )}
      {name === 'eyeoff' && (
        <>
          <path d="M4 5.2 20 18.8" {...p} />
          <path d="M9.2 8.4A8 8 0 0 1 12 7.4c5.2 0 8.6 4.6 8.6 4.6a16 16 0 0 1-2.8 2.8M6.4 9.6A16 16 0 0 0 3.4 12S6.8 16.6 12 16.6c.9 0 1.7-.2 2.4-.5" {...p} />
        </>
      )}
      {name === 'chain' && (
        <>
          <path d="M9 14.8 6.8 17a3 3 0 0 1-4.2-4.2L5 10.4" {...p} />
          <path d="M15 9.2 17.2 7a3 3 0 0 1 4.2 4.2L19 13.6" {...p} />
          <path d="M9.2 14.8 14.8 9.2" {...p} />
        </>
      )}
      {name === 'trash' && <path d="M5.2 7.4h13.6M9 7.4V5.6h6v1.8M7.6 7.4l.7 11.2h7.4l.7-11.2" {...p} />}
    </svg>
  );
}

function entryActive(entry: Entry, activeTool: ActiveTool, cursorMode: CursorMode, glyph: string): boolean {
  if (entry.kind === 'cursor') return activeTool === 'select' && cursorMode === entry.mode;
  if (entry.kind === 'tool') return activeTool === entry.tool;
  return activeTool === 'icon_mark' && glyph === entry.glyph;
}

interface LeftToolbarPropsExport extends LeftToolbarProps {}

export function LeftToolbar(props: LeftToolbarPropsExport) {
  const {
    activeTool,
    cursorMode,
    onSelectTool,
    onChangeCursorMode,
    magnetMode,
    onCycleMagnetMode,
    onSetMagnetMode,
    stayInDrawingMode,
    onToggleStayInDrawingMode,
    drawingsLocked,
    onToggleLockDrawings,
    hideAllDrawings,
    indicatorsHidden,
    onToggleHideAllDrawings,
    onToggleHideIndicators,
    onToggleHideBoth,
    syncDrawings,
    onToggleSyncDrawings,
    hasSelection,
    onDeleteSelected,
    onClearAll,
    onRemoveIndicators,
    onRemoveBoth,
    onPickIcon,
    activeGlyph,
    canUndoZoom,
    onUndoZoom,
  } = props;

  const [open, setOpen] = useState<string | null>(null);
  const [flyoutTop, setFlyoutTop] = useState(48);
  const [flyoutLeft, setFlyoutLeft] = useState(56);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);

  const clearTimers = () => {
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.tv-leftbar') || target?.closest('.tv-flyout')) return;
      setOpen(null);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  const positionFlyout = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setFlyoutTop(Math.max(8, Math.min(rect.top - 4, window.innerHeight - 320)));
    setFlyoutLeft(rect.right + 6);
  };

  const scheduleOpen = (key: string, el: HTMLElement) => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => {
      positionFlyout(el);
      setOpen(key);
    }, 300);
  };

  const scheduleClose = () => {
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(null), 220);
  };

  const activate = (groupKey: string, entry: Entry, index: number) => {
    setPicked((prev) => ({ ...prev, [groupKey]: index }));
    if (entry.kind === 'cursor') {
      onSelectTool('select');
      onChangeCursorMode(entry.mode);
    } else if (entry.kind === 'tool') {
      onSelectTool(entry.tool);
    } else {
      onPickIcon(entry.glyph);
    }
    setOpen(null);
  };

  const renderFlyout = (group: ToolGroup) => {
    if (open !== group.key) return null;
    if (group.layout === 'grid') {
      return (
        <div
          className="tv-flyout tv-flyout-grid"
          style={{ top: flyoutTop, left: flyoutLeft }}
          onMouseEnter={() => {
            if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
          }}
          onMouseLeave={scheduleClose}
        >
          {group.entries.map((entry) =>
            entry.kind === 'glyph' ? (
              <button
                key={entry.glyph}
                type="button"
                className={`tv-glyph-btn ${entryActive(entry, activeTool, cursorMode, activeGlyph) ? 'active' : ''}`}
                title={entry.label}
                onClick={() => activate(group.key, entry, 0)}
              >
                {entry.glyph}
              </button>
            ) : null
          )}
        </div>
      );
    }
    let lastSection = '';
    return (
      <div
        className="tv-flyout"
        style={{ top: flyoutTop, left: flyoutLeft }}
        onMouseEnter={() => {
          if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
        }}
        onMouseLeave={scheduleClose}
      >
        {group.entries.map((entry, index) => {
          const section = entry.kind === 'tool' ? entry.section : undefined;
          const showSection = section && section !== lastSection;
          if (section) lastSection = section;
          const label = entry.kind === 'glyph' ? entry.label : entry.label;
          return (
            <div key={`${label}-${index}`}>
              {showSection && <div className="tv-flyout-section">{section}</div>}
              <button
                type="button"
                className={`tv-flyout-item ${entryActive(entry, activeTool, cursorMode, activeGlyph) ? 'active' : ''}`}
                onClick={() => activate(group.key, entry, index)}
              >
                {entry.kind !== 'glyph' && <ToolIcon name={entry.icon} />}
                <span>{label}</span>
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  const renderGroup = (group: ToolGroup) => {
    const index = picked[group.key] ?? 0;
    const current = group.entries[index] ?? group.entries[0];
    const activeEntry = group.entries.find((entry) => entryActive(entry, activeTool, cursorMode, activeGlyph));
    const shown = activeEntry ?? current;
    const groupActive = Boolean(activeEntry);
    const iconName: IconName =
      shown.kind === 'glyph' ? 'smiley' : shown.icon;
    return (
      <div
        className="tv-tool-slot"
        key={group.key}
        onMouseEnter={(e) => scheduleOpen(group.key, e.currentTarget)}
        onMouseLeave={scheduleClose}
      >
        <button
          type="button"
          className={`tv-tool-btn ${groupActive ? 'active' : ''}`}
          title={shown.kind === 'glyph' ? '图标标记' : shown.label}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('.tv-tool-caret')) {
              positionFlyout(e.currentTarget);
              setOpen((cur) => (cur === group.key ? null : group.key));
              return;
            }
            const idx = group.entries.indexOf(shown);
            activate(group.key, shown, idx < 0 ? 0 : idx);
          }}
        >
          {shown.kind === 'glyph' && activeTool === 'icon_mark' ? (
            <span className="tv-glyph-main">{activeGlyph || shown.glyph}</span>
          ) : (
            <ToolIcon name={group.key === 'icons' ? 'smiley' : iconName} />
          )}
          <span className="tv-tool-caret" />
        </button>
        {renderFlyout(group)}
      </div>
    );
  };

  const renderBare = (tool: ActiveTool, label: string, icon: IconName) => (
    <button
      key={tool}
      type="button"
      className={`tv-tool-btn ${activeTool === tool ? 'active' : ''}`}
      title={label}
      onClick={() => onSelectTool(tool)}
    >
      <ToolIcon name={icon} />
    </button>
  );

  const magnetTitle = magnetMode === 'strong' ? '强磁' : magnetMode === 'weak' ? '弱磁' : '磁铁关闭';

  return (
    <aside className="tv-leftbar" aria-label="绘图工具">
      <div className="tv-leftbar-tools">
        {renderGroup(CURSOR)}
        <div className="tv-tool-sep" />
        {DRAW_GROUPS.map(renderGroup)}
        <div className="tv-tool-sep" />
        {renderBare('measure', '测量尺', 'measure')}
        {renderBare('zoom_box', '放大镜', 'zoom')}
        {canUndoZoom && (
          <button type="button" className="tv-tool-btn" title="撤回框选放大" onClick={onUndoZoom}>
            <ToolIcon name="zoomout" />
          </button>
        )}
      </div>

      <div className="tv-leftbar-bottom">
        <div className="tv-tool-sep" />
        <div
          className="tv-tool-slot"
          onMouseEnter={(e) => scheduleOpen('magnet', e.currentTarget)}
          onMouseLeave={scheduleClose}
        >
          <button
            type="button"
            className={`tv-tool-btn ${magnetMode === 'off' ? '' : 'active'} ${
              magnetMode === 'strong' ? 'magnet-strong' : magnetMode === 'weak' ? 'magnet-weak' : ''
            }`}
            title={magnetTitle}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.tv-tool-caret')) {
                positionFlyout(e.currentTarget);
                setOpen((cur) => (cur === 'magnet' ? null : 'magnet'));
                return;
              }
              onCycleMagnetMode();
            }}
          >
            <ToolIcon name="magnet" />
            <span className="tv-tool-caret" />
          </button>
          {open === 'magnet' && (
            <div
              className="tv-flyout"
              style={{ top: flyoutTop, left: flyoutLeft }}
              onMouseEnter={() => {
                if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
              }}
              onMouseLeave={scheduleClose}
            >
              {(
                [
                  ['weak', '弱磁'],
                  ['strong', '强磁'],
                  ['off', '关闭'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={`tv-flyout-item ${magnetMode === mode ? 'active' : ''}`}
                  onClick={() => {
                    onSetMagnetMode(mode);
                    setOpen(null);
                  }}
                >
                  <ToolIcon name="magnet" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`tv-tool-btn ${stayInDrawingMode ? 'active' : ''}`}
          title="保持绘图模式"
          onClick={onToggleStayInDrawingMode}
        >
          <ToolIcon name="stay" />
        </button>
        <button
          type="button"
          className={`tv-tool-btn ${drawingsLocked ? 'active' : ''}`}
          title={drawingsLocked ? '解锁所有绘图' : '锁定所有绘图'}
          onClick={onToggleLockDrawings}
        >
          <ToolIcon name={drawingsLocked ? 'lock' : 'unlock'} />
        </button>

        <div
          className="tv-tool-slot"
          onMouseEnter={(e) => scheduleOpen('eye', e.currentTarget)}
          onMouseLeave={scheduleClose}
        >
          <button
            type="button"
            className={`tv-tool-btn ${hideAllDrawings || indicatorsHidden ? 'active' : ''}`}
            title="隐藏"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.tv-tool-caret')) {
                positionFlyout(e.currentTarget);
                setOpen((cur) => (cur === 'eye' ? null : 'eye'));
                return;
              }
              onToggleHideAllDrawings();
            }}
          >
            <ToolIcon name={hideAllDrawings ? 'eyeoff' : 'eye'} />
            <span className="tv-tool-caret" />
          </button>
          {open === 'eye' && (
            <div className="tv-flyout" style={{ top: flyoutTop, left: flyoutLeft }} onMouseLeave={scheduleClose}>
              <button type="button" className="tv-flyout-item" onClick={() => { onToggleHideAllDrawings(); setOpen(null); }}>
                <span>{hideAllDrawings ? '显示所有绘图' : '隐藏所有绘图'}</span>
              </button>
              <button type="button" className="tv-flyout-item" onClick={() => { onToggleHideIndicators(); setOpen(null); }}>
                <span>{indicatorsHidden ? '显示所有指标' : '隐藏所有指标'}</span>
              </button>
              <button type="button" className="tv-flyout-item" onClick={() => { onToggleHideBoth(); setOpen(null); }}>
                <span>隐藏所有绘图和指标</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className={`tv-tool-btn ${syncDrawings ? 'sync-on' : ''}`}
          title={syncDrawings ? '绘图跨周期显示' : '仅显示当前周期绘图'}
          onClick={onToggleSyncDrawings}
        >
          <ToolIcon name="chain" />
        </button>

        <div
          className="tv-tool-slot"
          onMouseEnter={(e) => scheduleOpen('trash', e.currentTarget)}
          onMouseLeave={scheduleClose}
        >
          <button
            type="button"
            className="tv-tool-btn"
            title="删除"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.tv-tool-caret')) {
                positionFlyout(e.currentTarget);
                setOpen((cur) => (cur === 'trash' ? null : 'trash'));
                return;
              }
              if (hasSelection) onDeleteSelected();
              else {
                positionFlyout(e.currentTarget);
                setOpen('trash');
              }
            }}
          >
            <ToolIcon name="trash" />
            <span className="tv-tool-caret" />
          </button>
          {open === 'trash' && (
            <div className="tv-flyout" style={{ top: flyoutTop, left: flyoutLeft }} onMouseLeave={scheduleClose}>
              <button
                type="button"
                className="tv-flyout-item"
                disabled={!hasSelection}
                onClick={() => {
                  onDeleteSelected();
                  setOpen(null);
                }}
              >
                <span>删除选中对象</span>
              </button>
              <button type="button" className="tv-flyout-item" onClick={() => { onClearAll(); setOpen(null); }}>
                <span>移除绘图</span>
              </button>
              <button type="button" className="tv-flyout-item" onClick={() => { onRemoveIndicators(); setOpen(null); }}>
                <span>移除指标</span>
              </button>
              <button type="button" className="tv-flyout-item" onClick={() => { onRemoveBoth(); setOpen(null); }}>
                <span>移除绘图和指标</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
