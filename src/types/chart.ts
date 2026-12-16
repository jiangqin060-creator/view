/** BTCUSDT, GOLD, or a 6-digit A-share / ETF code. */
export type SymbolKey = string;

export type Timeframe =
  | '1m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '12h'
  | '1d'
  | '1w'
  | '1M';

export type BarStyle = 'candles' | 'hollow' | 'bars' | 'line';

export type CountScenario = 'main' | 'alt';

export type CursorMode = 'crosshair' | 'horizontal' | 'vertical' | 'dot' | 'arrow' | 'magic';

export type LayerLevel = 'primary' | 'intermediate' | 'minor' | 'unconfirmed' | 'auxiliary';

export type DrawingToolType =
  | 'wave_label'
  | 'trendline'
  | 'ray'
  | 'info_line'
  | 'extended_line'
  | 'trend_angle'
  | 'horizontal_line'
  | 'horizontal_ray'
  | 'vertical_line'
  | 'cross_line'
  | 'channel'
  | 'regression_trend'
  | 'flat_top_bottom'
  | 'disjoint_channel'
  | 'pitchfork'
  | 'schiff_pitchfork'
  | 'modified_schiff_pitchfork'
  | 'inside_pitchfork'
  | 'price_target'
  | 'fib_retracement'
  | 'fib_extension'
  | 'fib_channel'
  | 'fib_time_zone'
  | 'fib_speed_fan'
  | 'fib_trend_time'
  | 'fib_circles'
  | 'fib_spiral'
  | 'fib_speed_arcs'
  | 'fib_wedge'
  | 'pitchfan'
  | 'gann_box'
  | 'gann_square_fixed'
  | 'gann_square'
  | 'gann_fan'
  | 'pattern_xabcd'
  | 'pattern_cypher'
  | 'pattern_head_shoulders'
  | 'pattern_abcd'
  | 'pattern_triangle_abcd'
  | 'pattern_three_drives'
  | 'ew_impulse'
  | 'ew_correction'
  | 'ew_triangle'
  | 'ew_double_combo'
  | 'ew_triple_combo'
  | 'cycle_lines'
  | 'time_cycles'
  | 'sine_line'
  | 'long_position'
  | 'short_position'
  | 'forecast'
  | 'bars_pattern'
  | 'ghost_feed'
  | 'projection'
  | 'anchored_vwap'
  | 'fixed_range_vp'
  | 'anchored_vp'
  | 'price_range'
  | 'date_range'
  | 'date_price_range'
  | 'ai_range'
  | 'highlighter'
  | 'arrow_marker'
  | 'arrow_line'
  | 'arrow_up'
  | 'arrow_down'
  | 'rotated_rect'
  | 'path_arrow'
  | 'circle_shape'
  | 'ellipse_shape'
  | 'polyline_shape'
  | 'arc_shape'
  | 'curve_shape'
  | 'double_curve_shape'
  | 'invalidation'
  | 'time_window'
  | 'rect_zone'
  | 'triangle_pattern'
  | 'brush'
  | 'text_note'
  | 'price_note'
  | 'pin_anchor'
  | 'table_note'
  | 'callout'
  | 'comment'
  | 'price_label'
  | 'signpost'
  | 'flag_mark'
  | 'image_content'
  | 'tweet_post'
  | 'idea_content'
  | 'emoji_mark'
  | 'sticker_mark'
  | 'icon_mark';

export type ActiveTool =
  | 'select'
  | 'eraser'
  | 'wave_primary'
  | 'wave_intermediate'
  | 'wave_minor'
  | 'wave_unconfirmed'
  | 'trendline'
  | 'ray'
  | 'info_line'
  | 'extended_line'
  | 'trend_angle'
  | 'horizontal_line'
  | 'horizontal_ray'
  | 'vertical_line'
  | 'cross_line'
  | 'channel'
  | 'regression_trend'
  | 'flat_top_bottom'
  | 'disjoint_channel'
  | 'pitchfork'
  | 'schiff_pitchfork'
  | 'modified_schiff_pitchfork'
  | 'inside_pitchfork'
  | 'price_target'
  | 'fib_retracement'
  | 'fib_extension'
  | 'fib_channel'
  | 'fib_time_zone'
  | 'fib_speed_fan'
  | 'fib_trend_time'
  | 'fib_circles'
  | 'fib_spiral'
  | 'fib_speed_arcs'
  | 'fib_wedge'
  | 'pitchfan'
  | 'gann_box'
  | 'gann_square_fixed'
  | 'gann_square'
  | 'gann_fan'
  | 'pattern_xabcd'
  | 'pattern_cypher'
  | 'pattern_head_shoulders'
  | 'pattern_abcd'
  | 'pattern_triangle_abcd'
  | 'pattern_three_drives'
  | 'ew_impulse'
  | 'ew_correction'
  | 'ew_triangle'
  | 'ew_double_combo'
  | 'ew_triple_combo'
  | 'cycle_lines'
  | 'time_cycles'
  | 'sine_line'
  | 'long_position'
  | 'short_position'
  | 'forecast'
  | 'bars_pattern'
  | 'ghost_feed'
  | 'projection'
  | 'anchored_vwap'
  | 'fixed_range_vp'
  | 'anchored_vp'
  | 'price_range'
  | 'date_range'
  | 'date_price_range'
  | 'ai_range'
  | 'highlighter'
  | 'arrow_marker'
  | 'arrow_line'
  | 'arrow_up'
  | 'arrow_down'
  | 'rotated_rect'
  | 'path_arrow'
  | 'circle_shape'
  | 'ellipse_shape'
  | 'polyline_shape'
  | 'arc_shape'
  | 'curve_shape'
  | 'double_curve_shape'
  | 'invalidation'
  | 'time_window'
  | 'rect_zone'
  | 'triangle_pattern'
  | 'brush'
  | 'text_note'
  | 'price_note'
  | 'pin_anchor'
  | 'table_note'
  | 'callout'
  | 'comment'
  | 'price_label'
  | 'signpost'
  | 'flag_mark'
  | 'image_content'
  | 'tweet_post'
  | 'idea_content'
  | 'emoji_mark'
  | 'sticker_mark'
  | 'icon_mark'
  | 'measure'
  | 'zoom_box';

export type LineStyleType = 'solid' | 'dashed' | 'dotted';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface DrawingPoint {
  time: number;
  price: number;
  placement?: 'above' | 'below';
}

export interface ChartDrawing {
  id: string;
  symbol: string;
  timeframe: string;
  layer_level: LayerLevel;
  tool_type: DrawingToolType;
  color: string;
  line_style: LineStyleType;
  line_width?: number;
  font_size?: number;
  font_weight?: number;
  label_text: string;
  points_json: string;
  points: DrawingPoint[];
  visible: boolean;
  scenario: CountScenario;
  locked?: boolean;
  z_index?: number;
  created_at: string;
}

export interface KlinesResponse {
  symbol: SymbolKey;
  interval: Timeframe;
  source: string;
  proxyUsed: string | null;
  count: number;
  candles: Candle[];
  name?: string | null;
  venue?: string | null;
}

export type ObjectTreeGroupKey = 'primary' | 'intermediate' | 'minor' | 'auxiliary';
