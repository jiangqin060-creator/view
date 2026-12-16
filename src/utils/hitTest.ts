import { FIB_EXTENSION_LEVELS, FIB_RETRACEMENT_LEVELS, waveLabelFontSize } from '../constants/waveSpec';
import type { ChartDrawing } from '../types/chart';
import { computeChannelGeometry, type CoordMapper } from './coordinates';
import { isInlineTextTool, layoutInlineText } from './textLayout';

export interface HitResult {
  drawing: ChartDrawing;
  handleIndex: number | null;
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestDrawings(
  drawings: ChartDrawing[],
  mapper: CoordMapper,
  px: number,
  py: number,
  plotWidth: number,
  plotHeight: number,
  selectedId: string | null
): HitResult | null {
  const HANDLE_RADIUS = 10;
  const LINE_TOLERANCE = 10;

  const visible = drawings.filter((d) => d.visible);
  const ordered = [...visible].sort((a, b) => {
    if (a.id === selectedId) return -1;
    if (b.id === selectedId) return 1;
    const dz = (b.z_index ?? 0) - (a.z_index ?? 0);
    if (dz !== 0) return dz;
    if (a.created_at === b.created_at) return 0;
    return a.created_at < b.created_at ? 1 : -1;
  });

  for (const drawing of ordered) {
    const pts = drawing.points;
    if (!pts || pts.length === 0) continue;

    if (drawing.tool_type === 'wave_label') {
      const p = pts[0];
      const x = mapper.timeToX(p.time);
      const y = mapper.priceToY(p.price);
      if (x === null || y === null) continue;
      const fontSize = waveLabelFontSize(drawing.layer_level);
      const clearance = Math.round(fontSize * 0.72) + 8;
      const labelY = p.placement === 'below' ? y + clearance : y - clearance;
      const halfW = Math.max(14, drawing.label_text.length * fontSize * 0.55) + 8;
      const halfH = fontSize * 0.55 + 8;
      if (Math.abs(px - x) <= halfW && Math.abs(py - labelY) <= halfH) {
        return { drawing, handleIndex: null };
      }
      if (Math.hypot(px - x, py - y) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 0 };
      }
    } else if (isInlineTextTool(drawing.tool_type)) {
      const p = pts[0];
      const x = mapper.timeToX(p.time);
      const y = mapper.priceToY(p.price);
      if (x === null || y === null) continue;
      const layout = layoutInlineText({
        tool: drawing.tool_type,
        text: drawing.label_text || '',
        anchorX: x,
        anchorY: y,
        fontSize: drawing.font_size,
        fontWeight: drawing.font_weight,
      });
      const pad = 4;
      if (
        px >= layout.x - pad &&
        px <= layout.x + layout.width + pad &&
        py >= layout.y - pad &&
        py <= layout.y + layout.height + pad
      ) {
        return { drawing, handleIndex: null };
      }
    } else if (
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
      const p = pts[0];
      const x = mapper.timeToX(p.time);
      const y = mapper.priceToY(p.price);
      if (x === null || y === null) continue;
      if (Math.hypot(px - x, py - y) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 0 };
      }
      if (
        drawing.tool_type === 'emoji_mark' ||
        drawing.tool_type === 'sticker_mark' ||
        drawing.tool_type === 'icon_mark'
      ) {
        const hitR = drawing.tool_type === 'sticker_mark' ? 22 : 16;
        if (Math.hypot(px - x, py - y) <= hitR) {
          return { drawing, handleIndex: null };
        }
        continue;
      }
      const w = Math.max(48, (drawing.label_text || '文字').length * 9 + 24);
      if (px >= x - 24 && px <= x + w && py >= y - 36 && py <= y + 16) {
        return { drawing, handleIndex: null };
      }
    } else if (
      (drawing.tool_type === 'trendline' ||
        drawing.tool_type === 'ray' ||
        drawing.tool_type === 'info_line' ||
        drawing.tool_type === 'extended_line' ||
        drawing.tool_type === 'trend_angle' ||
        drawing.tool_type === 'regression_trend' ||
        drawing.tool_type === 'fib_time_zone' ||
        drawing.tool_type === 'fib_speed_fan' ||
        drawing.tool_type === 'fib_circles' ||
        drawing.tool_type === 'fib_spiral' ||
        drawing.tool_type === 'fib_speed_arcs' ||
        drawing.tool_type === 'gann_box' ||
        drawing.tool_type === 'gann_square_fixed' ||
        drawing.tool_type === 'gann_square' ||
        drawing.tool_type === 'gann_fan' ||
        drawing.tool_type === 'cycle_lines' ||
        drawing.tool_type === 'time_cycles' ||
        drawing.tool_type === 'sine_line' ||
        drawing.tool_type === 'forecast' ||
        drawing.tool_type === 'bars_pattern' ||
        drawing.tool_type === 'ghost_feed' ||
        drawing.tool_type === 'fixed_range_vp' ||
        drawing.tool_type === 'price_range' ||
        drawing.tool_type === 'date_range' ||
        drawing.tool_type === 'date_price_range' ||
        drawing.tool_type === 'arrow_marker' ||
        drawing.tool_type === 'arrow_line' ||
        drawing.tool_type === 'circle_shape' ||
        drawing.tool_type === 'curve_shape' ||
        drawing.tool_type === 'double_curve_shape') &&
      pts.length >= 2
    ) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 === null || y1 === null || x2 === null || y2 === null) continue;

      if (Math.hypot(px - x1, py - y1) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 0 };
      }
      if (Math.hypot(px - x2, py - y2) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 1 };
      }
      if (distToSegment(px, py, x1, y1, x2, y2) <= LINE_TOLERANCE) {
        return { drawing, handleIndex: null };
      }
    } else if (drawing.tool_type === 'ai_range' && pts.length >= 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const x2 = mapper.timeToX(pts[1].time);
      const y1 = mapper.priceToY(pts[0].price);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
      if (Math.hypot(px - x1, py - y1) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 0 };
      }
      if (Math.hypot(px - x2, py - y2) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 1 };
      }
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2);
      if (
        (Math.abs(px - x1) <= LINE_TOLERANCE || Math.abs(px - x2) <= LINE_TOLERANCE) ||
        (px >= left && px <= right && Math.abs(py - (y1 + y2) / 2) <= 28)
      ) {
        return { drawing, handleIndex: null };
      }
    } else if (
      (drawing.tool_type === 'horizontal_line' ||
        drawing.tool_type === 'horizontal_ray' ||
        drawing.tool_type === 'vertical_line' ||
        drawing.tool_type === 'cross_line' ||
        drawing.tool_type === 'anchored_vwap' ||
        drawing.tool_type === 'anchored_vp' ||
        drawing.tool_type === 'arrow_up' ||
        drawing.tool_type === 'arrow_down') &&
      pts.length >= 1
    ) {
      const x = mapper.timeToX(pts[0].time);
      const y = mapper.priceToY(pts[0].price);
      if (x === null || y === null) continue;
      if (Math.hypot(px - x, py - y) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      const hitH =
        (drawing.tool_type === 'horizontal_line' || drawing.tool_type === 'cross_line') &&
        Math.abs(py - y) <= LINE_TOLERANCE;
      const hitHRay =
        drawing.tool_type === 'horizontal_ray' && px >= x - 6 && Math.abs(py - y) <= LINE_TOLERANCE;
      const hitV =
        (drawing.tool_type === 'vertical_line' || drawing.tool_type === 'cross_line') &&
        Math.abs(px - x) <= LINE_TOLERANCE;
      if (hitH || hitHRay || hitV) return { drawing, handleIndex: null };
    } else if (
      (drawing.tool_type === 'flat_top_bottom' ||
        drawing.tool_type === 'disjoint_channel' ||
        drawing.tool_type === 'pitchfork' ||
        drawing.tool_type === 'schiff_pitchfork' ||
        drawing.tool_type === 'modified_schiff_pitchfork' ||
        drawing.tool_type === 'inside_pitchfork' ||
        drawing.tool_type === 'fib_channel' ||
        drawing.tool_type === 'fib_trend_time' ||
        drawing.tool_type === 'fib_wedge' ||
        drawing.tool_type === 'pitchfan' ||
        drawing.tool_type === 'long_position' ||
        drawing.tool_type === 'short_position' ||
        drawing.tool_type === 'projection' ||
        drawing.tool_type === 'rotated_rect' ||
        drawing.tool_type === 'ellipse_shape' ||
        drawing.tool_type === 'arc_shape') &&
      pts.length >= 3
    ) {
      const coords = pts.slice(0, 3).map((p) => ({
        x: mapper.timeToX(p.time),
        y: mapper.priceToY(p.price),
      }));
      if (coords.some((c) => c.x === null || c.y === null)) continue;
      const [c0, c1, c2] = coords as Array<{ x: number; y: number }>;
      if (Math.hypot(px - c0.x, py - c0.y) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      if (Math.hypot(px - c1.x, py - c1.y) <= HANDLE_RADIUS) return { drawing, handleIndex: 1 };
      if (Math.hypot(px - c2.x, py - c2.y) <= HANDLE_RADIUS) return { drawing, handleIndex: 2 };
      const d = Math.min(
        distToSegment(px, py, c0.x, c0.y, c1.x, c1.y),
        distToSegment(px, py, c1.x, c1.y, c2.x, c2.y),
        distToSegment(px, py, c0.x, c0.y, c2.x, c2.y)
      );
      if (d <= LINE_TOLERANCE) return { drawing, handleIndex: null };
    } else if (drawing.tool_type === 'channel' && pts.length >= 3) {
      const geom = computeChannelGeometry(mapper, pts[0], pts[1], pts[2]);
      if (!geom) continue;
      if (Math.hypot(px - geom.x1, py - geom.y1) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 0 };
      }
      if (Math.hypot(px - geom.x2, py - geom.y2) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 1 };
      }
      if (Math.hypot(px - geom.x3, py - geom.y3) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 2 };
      }
      const d1 = distToSegment(px, py, geom.x1, geom.y1, geom.x2, geom.y2);
      const d2 = distToSegment(px, py, geom.p1bX, geom.p1bY, geom.p2bX, geom.p2bY);
      if (Math.min(d1, d2) <= LINE_TOLERANCE) {
        return { drawing, handleIndex: null };
      }
    } else if (drawing.tool_type === 'fib_retracement' && pts.length >= 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 === null || y1 === null || x2 === null || y2 === null) continue;

      if (Math.hypot(px - x1, py - y1) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 0 };
      }
      if (Math.hypot(px - x2, py - y2) <= HANDLE_RADIUS) {
        return { drawing, handleIndex: 1 };
      }
      if (distToSegment(px, py, x1, y1, x2, y2) <= LINE_TOLERANCE) {
        return { drawing, handleIndex: null };
      }
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      if (px >= minX - 6 && px <= maxX + 120) {
        const diff = pts[0].price - pts[1].price;
        for (const lvl of FIB_RETRACEMENT_LEVELS) {
          const ly = mapper.priceToY(pts[1].price + diff * lvl);
          if (ly !== null && Math.abs(py - ly) <= LINE_TOLERANCE) {
            return { drawing, handleIndex: null };
          }
        }
      }
    } else if (drawing.tool_type === 'fib_extension' && pts.length >= 3) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      const x3 = mapper.timeToX(pts[2].time);
      const y3 = mapper.priceToY(pts[2].price);
      if (x1 === null || y1 === null || x2 === null || y2 === null || x3 === null || y3 === null) {
        continue;
      }
      if (Math.hypot(px - x1, py - y1) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      if (Math.hypot(px - x2, py - y2) <= HANDLE_RADIUS) return { drawing, handleIndex: 1 };
      if (Math.hypot(px - x3, py - y3) <= HANDLE_RADIUS) return { drawing, handleIndex: 2 };
      if (
        distToSegment(px, py, x1, y1, x2, y2) <= LINE_TOLERANCE ||
        distToSegment(px, py, x2, y2, x3, y3) <= LINE_TOLERANCE
      ) {
        return { drawing, handleIndex: null };
      }
      const impulse = pts[1].price - pts[0].price;
      const rightEdge = Math.min(plotWidth - 10, x3 + 180);
      if (px >= x3 - 6 && px <= rightEdge + 90) {
        for (const lvl of FIB_EXTENSION_LEVELS) {
          const ly = mapper.priceToY(pts[2].price + impulse * lvl);
          if (ly !== null && Math.abs(py - ly) <= LINE_TOLERANCE) {
            return { drawing, handleIndex: null };
          }
        }
      }
    } else if (drawing.tool_type === 'rect_zone' && pts.length >= 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
      if (Math.hypot(px - x1, py - y1) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      if (Math.hypot(px - x2, py - y2) <= HANDLE_RADIUS) return { drawing, handleIndex: 1 };
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2);
      const maxY = Math.max(y1, y2);
      const nearBorder =
        (px >= minX - 6 && px <= maxX + 6 && (Math.abs(py - minY) <= LINE_TOLERANCE || Math.abs(py - maxY) <= LINE_TOLERANCE)) ||
        (py >= minY - 6 && py <= maxY + 6 && (Math.abs(px - minX) <= LINE_TOLERANCE || Math.abs(px - maxX) <= LINE_TOLERANCE));
      if (nearBorder) {
        return { drawing, handleIndex: null };
      }
    } else if (drawing.tool_type === 'triangle_pattern' && pts.length >= 3) {
      const coords = pts.slice(0, 3).map((p) => ({
        x: mapper.timeToX(p.time),
        y: mapper.priceToY(p.price),
      }));
      if (coords.some((c) => c.x === null || c.y === null)) continue;
      const [c0, c1, c2] = coords as Array<{ x: number; y: number }>;
      if (Math.hypot(px - c0.x, py - c0.y) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      if (Math.hypot(px - c1.x, py - c1.y) <= HANDLE_RADIUS) return { drawing, handleIndex: 1 };
      if (Math.hypot(px - c2.x, py - c2.y) <= HANDLE_RADIUS) return { drawing, handleIndex: 2 };
      const d = Math.min(
        distToSegment(px, py, c0.x, c0.y, c1.x, c1.y),
        distToSegment(px, py, c1.x, c1.y, c2.x, c2.y),
        distToSegment(px, py, c2.x, c2.y, c0.x, c0.y)
      );
      if (d <= LINE_TOLERANCE) return { drawing, handleIndex: null };
    } else if (
      (drawing.tool_type === 'pattern_xabcd' ||
        drawing.tool_type === 'pattern_cypher' ||
        drawing.tool_type === 'pattern_head_shoulders' ||
        drawing.tool_type === 'pattern_abcd' ||
        drawing.tool_type === 'pattern_triangle_abcd' ||
        drawing.tool_type === 'pattern_three_drives' ||
        drawing.tool_type === 'ew_impulse' ||
        drawing.tool_type === 'ew_correction' ||
        drawing.tool_type === 'ew_triangle' ||
        drawing.tool_type === 'ew_double_combo' ||
        drawing.tool_type === 'ew_triple_combo' ||
        drawing.tool_type === 'path_arrow' ||
        drawing.tool_type === 'polyline_shape') &&
      pts.length >= 2
    ) {
      const coords = pts.map((p) => ({
        x: mapper.timeToX(p.time),
        y: mapper.priceToY(p.price),
      }));
      if (coords.some((c) => c.x === null || c.y === null)) continue;
      const cs = coords as Array<{ x: number; y: number }>;
      for (let i = 0; i < cs.length; i++) {
        if (Math.hypot(px - cs[i].x, py - cs[i].y) <= HANDLE_RADIUS) {
          return { drawing, handleIndex: i };
        }
      }
      for (let i = 0; i < cs.length - 1; i++) {
        if (distToSegment(px, py, cs[i].x, cs[i].y, cs[i + 1].x, cs[i + 1].y) <= LINE_TOLERANCE) {
          return { drawing, handleIndex: null };
        }
      }
    } else if ((drawing.tool_type === 'brush' || drawing.tool_type === 'highlighter') && pts.length >= 2) {
      let prevX: number | null = null;
      let prevY: number | null = null;
      for (const p of pts) {
        const cx = mapper.timeToX(p.time);
        const cy = mapper.priceToY(p.price);
        if (cx !== null && cy !== null && prevX !== null && prevY !== null) {
          if (distToSegment(px, py, prevX, prevY, cx, cy) <= LINE_TOLERANCE) {
            return { drawing, handleIndex: null };
          }
        }
        prevX = cx;
        prevY = cy;
      }
    } else if (drawing.tool_type === 'price_target' && pts.length >= 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const x2 = mapper.timeToX(pts[1].time);
      const y = mapper.priceToY(pts[0].price);
      if (x1 === null || x2 === null || y === null) continue;

      if (Math.hypot(px - x1, py - y) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      if (Math.hypot(px - x2, py - y) <= HANDLE_RADIUS) return { drawing, handleIndex: 1 };
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      if (px >= minX - 6 && px <= maxX + 8 && py <= y + 8 && py >= y - 20) {
        return { drawing, handleIndex: null };
      }
    } else if (drawing.tool_type === 'invalidation' && pts.length >= 1) {
      const x1 = mapper.timeToX(pts[0].time);
      const y = mapper.priceToY(pts[0].price);
      if (x1 === null || y === null) continue;
      if (Math.hypot(px - x1, py - y) <= HANDLE_RADIUS) return { drawing, handleIndex: 0 };
      if (px >= -6 && px <= plotWidth + 6 && Math.abs(py - y) <= 10) {
        return { drawing, handleIndex: null };
      }
    } else if (drawing.tool_type === 'time_window' && pts.length >= 1) {
      const x = mapper.timeToX(pts[0].time);
      if (x === null) continue;
      if (py >= 0 && py <= plotHeight && Math.abs(px - x) <= LINE_TOLERANCE) {
        return { drawing, handleIndex: null };
      }
    }
  }

  return null;
}
