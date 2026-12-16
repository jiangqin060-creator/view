import {
  FIB_EXTENSION_LEVELS,
  FIB_RETRACEMENT_LEVELS,
  fibExtensionColor,
  fibRetracementColor,
  formatDuration,
  waveLabelFontSize,
  formatPrice,
  formatShortDate,
  TV_COLORS,
} from '../constants/waveSpec';
import type { Candle, ChartDrawing, DrawingPoint, DrawingToolType, LayerLevel } from '../types/chart';
import { computeChannelGeometry, type CoordMapper } from './coordinates';
import { drawInlineText, isInlineTextTool, layoutInlineText } from './textLayout';

export interface PreviewDrawing {
  tool_type: DrawingToolType;
  layer_level: LayerLevel;
  color: string;
  line_style: 'solid' | 'dashed' | 'dotted';
  line_width?: number;
  font_size?: number;
  font_weight?: number;
  label_text: string;
  points: DrawingPoint[];
  snapReticle?: { x: number; y: number; snapped: boolean };
}

export interface MeasureOverlay {
  p1: DrawingPoint;
  p2: DrawingPoint;
  barCount: number;
}

export interface ZoomBoxOverlay {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RenderOptions {
  plotWidth: number;
  plotHeight: number;
  selectedId: string | null;
  hoveredId: string | null;
  hideAllDrawings?: boolean;
  preview?: PreviewDrawing | null;
  measure?: MeasureOverlay | null;
  zoomBox?: ZoomBoxOverlay | null;
  watermark?: { title: string; subtitle: string };
  isExport?: boolean;
  exportCaption?: string;
  candles?: Candle[];
  editingTextId?: string | null;
}

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, "Inter", "SF Pro Text", sans-serif';
const MONO_STACK =
  '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function crisp(v: number): number {
  return Math.round(v) + 0.5;
}

/** TradingView native #2962FF blue anchor circle */
function drawBlueAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, emphasized = false) {
  ctx.save();
  ctx.globalAlpha *= emphasized ? 1 : 0.42;
  ctx.beginPath();
  ctx.arc(x, y, emphasized ? 4.75 : 4, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = TV_COLORS.accent;
  ctx.stroke();
  ctx.restore();
}

const LEGACY_WAVE_COLORS = new Set(['#0284c7', '#15803d', '#787b86', '#dc2626']);

/** Old degree colors fall back to one default ink so stored wave labels still render. */
function waveLabelInk(color: string | undefined): string {
  if (!color) return TV_COLORS.textPrimary;
  if (LEGACY_WAVE_COLORS.has(color.toLowerCase())) return TV_COLORS.textPrimary;
  return color;
}

function renderSingleDrawing(
  ctx: CanvasRenderingContext2D,
  drawing: {
    id?: string;
    tool_type: DrawingToolType;
    layer_level: LayerLevel;
    color: string;
    line_style: 'solid' | 'dashed' | 'dotted';
    line_width?: number;
    font_size?: number;
    font_weight?: number;
    label_text: string;
    points: DrawingPoint[];
  },
  mapper: CoordMapper,
  plotWidth: number,
  plotHeight: number,
  isSelected: boolean,
  isHovered: boolean,
  isPreview: boolean,
  candles?: Candle[]
) {
  const pts = drawing.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  if (isPreview) {
    ctx.globalAlpha = 0.82;
  }
  const userStroke = drawing.line_width === 2 || drawing.line_width === 3 ? drawing.line_width : 0;
  if (userStroke) {
    const nativeStroke = ctx.stroke.bind(ctx);
    ctx.stroke = () => {
      if (ctx.lineWidth !== 1.75) ctx.lineWidth = userStroke;
      nativeStroke();
    };
  }

  // 1. PURE UNBOXED WAVE LABEL (Zero background box, zero border, zero stroke!)
  if (drawing.tool_type === 'wave_label') {
    const p = pts[0];
    const x = mapper.timeToX(p.time);
    const y = mapper.priceToY(p.price);
    if (x === null || y === null) {
      ctx.restore();
      return;
    }

    const text = drawing.label_text || '';
    const fontSize = waveLabelFontSize(drawing.layer_level);
    const placement = p.placement ?? 'above';
    const clearance = Math.round(fontSize * 0.72) + 8;
    const textY = placement === 'below' ? y + clearance : y - clearance;

    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = waveLabelInk(drawing.color);
    ctx.fillText(text, x, textY);

    // Only show TradingView #2962FF blue anchor dot on exact candle extremum when selected/hovered
    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x, y, isSelected || isPreview);
    }

    ctx.restore();
    return;
  }

  // 2. Text / Notes / Content Annotations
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
    const p = pts[0];
    const x = mapper.timeToX(p.time);
    const y = mapper.priceToY(p.price);
    if (x === null || y === null) {
      ctx.restore();
      return;
    }
    const text = drawing.label_text || '';
    const col = drawing.color || '#131722';
    const t = drawing.tool_type;

    if (isInlineTextTool(t)) {
      const layout = layoutInlineText({
        tool: t,
        text,
        anchorX: x,
        anchorY: y,
        fontSize: drawing.font_size,
        fontWeight: drawing.font_weight,
        ctx,
      });
      drawInlineText(ctx, layout, col);
      if (isSelected || isHovered) {
        drawBlueAnchor(ctx, x, y, isSelected || isPreview);
      }
      ctx.restore();
      return;
    }

    const fallbackText = text || '备注';

    if (t === 'table_note') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      const rows = fallbackText.split('|').filter(Boolean);
      const cells = rows.length > 0 ? rows : [fallbackText];
      const cellH = 20;
      const boxW = 110;
      const boxH = Math.max(40, cells.length * cellH);
      ctx.fillRect(x, y - boxH, boxW, boxH);
      ctx.strokeRect(x, y - boxH, boxW, boxH);
      ctx.beginPath();
      ctx.moveTo(x + boxW / 2, y - boxH);
      ctx.lineTo(x + boxW / 2, y);
      ctx.stroke();
      ctx.font = `500 11px ${FONT_STACK}`;
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      cells.forEach((cell, i) => {
        const cy = y - boxH + cellH * i + cellH / 2;
        ctx.fillText(cell.trim(), x + 6, cy);
        if (i > 0) {
          ctx.beginPath();
          ctx.moveTo(x, y - boxH + cellH * i);
          ctx.lineTo(x + boxW, y - boxH + cellH * i);
          ctx.stroke();
        }
      });
    } else if (t === 'price_label') {
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.font = `600 11px ${MONO_STACK}`;
      const label = text || formatPrice(p.price);
      const tw = ctx.measureText(label).width;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 10, y - 8);
      ctx.lineTo(x + 14 + tw, y - 8);
      ctx.lineTo(x + 14 + tw, y + 8);
      ctx.lineTo(x + 10, y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + 12, y);
    } else if (t === 'pin_anchor') {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x - 10, y - 12, x - 10, y - 24, x, y - 28);
      ctx.bezierCurveTo(x + 10, y - 24, x + 10, y - 12, x, y);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y - 18, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (t === 'signpost') {
      ctx.strokeStyle = col;
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y - 14, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x, y + 8);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = `700 12px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text || '★', x, y - 14);
    } else if (t === 'flag_mark') {
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x, y - 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 16);
      ctx.lineTo(x + 14, y - 10);
      ctx.lineTo(x, y - 4);
      ctx.closePath();
      ctx.fill();
    } else if (t === 'image_content') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.3;
      ctx.fillRect(x - 22, y - 18, 44, 32);
      ctx.strokeRect(x - 22, y - 18, 44, 32);
      ctx.beginPath();
      ctx.moveTo(x - 16, y + 8);
      ctx.lineTo(x - 4, y - 4);
      ctx.lineTo(x + 4, y + 2);
      ctx.lineTo(x + 16, y - 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - 10, y - 8, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    } else if (t === 'tweet_post') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(x - 18, y - 16, 36, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x - 7, y - 7);
      ctx.lineTo(x + 7, y + 7);
      ctx.moveTo(x + 7, y - 7);
      ctx.lineTo(x - 7, y + 7);
      ctx.stroke();
    } else if (t === 'idea_content') {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.arc(x, y - 8, 10, Math.PI * 0.15, Math.PI * 0.85, true);
      ctx.lineTo(x + 4, y + 4);
      ctx.lineTo(x - 4, y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 3, y + 7);
      ctx.lineTo(x + 3, y + 7);
      ctx.moveTo(x - 2, y + 10);
      ctx.lineTo(x + 2, y + 10);
      ctx.stroke();
    } else if (t === 'emoji_mark' || t === 'sticker_mark' || t === 'icon_mark') {
      const glyph = text || '😀';
      const size = t === 'sticker_mark' ? 36 : t === 'icon_mark' ? 20 : 24;
      ctx.font = `${t === 'icon_mark' ? '600' : '400'} ${size}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = t === 'icon_mark' ? col || '#131722' : '#131722';
      ctx.fillText(glyph, x, y);
    }

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x, y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3. Trendline / Structure Line (1px-1.5px pure black #131722)
  if (drawing.tool_type === 'trendline' && pts.length >= 2) {
    const x1 = mapper.timeToX(pts[0].time);
    const y1 = mapper.priceToY(pts[0].price);
    const x2 = mapper.timeToX(pts[1].time);
    const y2 = mapper.priceToY(pts[1].price);
    if (x1 === null || y1 === null || x2 === null || y2 === null) {
      ctx.restore();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(crisp(x1), crisp(y1));
    ctx.lineTo(crisp(x2), crisp(y2));
    ctx.strokeStyle = drawing.color || '#131722';
    ctx.lineWidth = isSelected ? 1.5 : 1.15;
    if (drawing.line_style === 'dashed') ctx.setLineDash([6, 4]);
    else if (drawing.line_style === 'dotted') ctx.setLineDash([2, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (drawing.label_text) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 - 11;
      ctx.font = `500 11.5px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = drawing.color || '#131722';
      ctx.fillText(drawing.label_text, mx, my);
    }

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x1, y1, isSelected || isPreview);
      drawBlueAnchor(ctx, x2, y2, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3b. Extended Line / Ray / Info Line / Trend Angle / Regression Trend (2-point)
  if (
    drawing.tool_type === 'ray' ||
    drawing.tool_type === 'info_line' ||
    drawing.tool_type === 'extended_line' ||
    drawing.tool_type === 'trend_angle' ||
    drawing.tool_type === 'regression_trend'
  ) {
    if (pts.length < 2) {
      ctx.restore();
      return;
    }
    const x1 = mapper.timeToX(pts[0].time);
    const y1 = mapper.priceToY(pts[0].price);
    const x2 = mapper.timeToX(pts[1].time);
    const y2 = mapper.priceToY(pts[1].price);
    if (x1 === null || y1 === null || x2 === null || y2 === null) {
      ctx.restore();
      return;
    }

    const col = drawing.color || '#2962FF';
    ctx.strokeStyle = col;
    ctx.lineWidth = isSelected ? 1.8 : 1.4;
    if (drawing.line_style === 'dashed') ctx.setLineDash([6, 4]);
    else if (drawing.line_style === 'dotted') ctx.setLineDash([2, 3]);

    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);

    if (drawing.tool_type === 'ray' && len > 0.5) {
      const ext = Math.max(plotWidth, plotHeight) * 2;
      ctx.beginPath();
      ctx.moveTo(crisp(x1), crisp(y1));
      ctx.lineTo(x1 + (dx / len) * ext, y1 + (dy / len) * ext);
      ctx.stroke();
    } else if (drawing.tool_type === 'extended_line' && len > 0.5) {
      const ext = Math.max(plotWidth, plotHeight) * 2;
      ctx.beginPath();
      ctx.moveTo(x1 - (dx / len) * ext, y1 - (dy / len) * ext);
      ctx.lineTo(x1 + (dx / len) * ext, y1 + (dy / len) * ext);
      ctx.stroke();
    } else if (drawing.tool_type === 'regression_trend') {
      const band = Math.max(24, Math.abs(y2 - y1) * 0.35);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y1 - band);
      ctx.lineTo(x2, y2 - band);
      ctx.lineTo(x2, y2 + band);
      ctx.lineTo(x1, y1 + band);
      ctx.closePath();
      ctx.fillStyle = 'rgba(41, 98, 255, 0.08)';
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(crisp(x1), crisp(y1 - band));
      ctx.lineTo(crisp(x2), crisp(y2 - band));
      ctx.moveTo(crisp(x1), crisp(y1 + band));
      ctx.lineTo(crisp(x2), crisp(y2 + band));
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(crisp(x1), crisp(y1));
      ctx.lineTo(crisp(x2), crisp(y2));
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(crisp(x1), crisp(y1));
      ctx.lineTo(crisp(x2), crisp(y2));
      ctx.stroke();
    }

    if (drawing.tool_type === 'trend_angle') {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(41, 98, 255, 0.55)';
      ctx.beginPath();
      ctx.moveTo(crisp(x1), crisp(y1));
      ctx.lineTo(crisp(x1 + Math.max(48, Math.abs(dx))), crisp(y1));
      ctx.stroke();
      const angleRad = Math.atan2(-(y2 - y1), x2 - x1);
      const deg = (angleRad * 180) / Math.PI;
      ctx.setLineDash([]);
      ctx.font = `600 11px ${MONO_STACK}`;
      ctx.fillStyle = col;
      ctx.fillText(`${deg.toFixed(1)}°`, x1 + 32, y1 - 8);
      ctx.restore();
    }

    if (drawing.tool_type === 'info_line') {
      const diff = pts[1].price - pts[0].price;
      const pct = pts[0].price !== 0 ? (diff / pts[0].price) * 100 : 0;
      const deg = (Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI;
      const label = `${diff >= 0 ? '+' : ''}${formatPrice(diff)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${deg.toFixed(1)}°`;
      ctx.save();
      ctx.setLineDash([]);
      ctx.font = `500 11px ${MONO_STACK}`;
      const tw = ctx.measureText(label).width;
      const bx = Math.min(plotWidth - tw - 18, Math.max(6, (x1 + x2) / 2 - tw / 2 - 6));
      const by = Math.max(6, (y1 + y2) / 2 - 26);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E0E3EB';
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, tw + 12, 20);
      ctx.strokeRect(bx, by, tw + 12, 20);
      ctx.fillStyle = '#131722';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + 6, by + 10);
      ctx.restore();
    }

    if (isSelected || isHovered || isPreview) {
      drawBlueAnchor(ctx, x1, y1, isSelected || isPreview);
      drawBlueAnchor(ctx, x2, y2, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3c. Horizontal Line / Horizontal Ray / Vertical Line / Cross Line (1-point)
  if (
    drawing.tool_type === 'horizontal_line' ||
    drawing.tool_type === 'horizontal_ray' ||
    drawing.tool_type === 'vertical_line' ||
    drawing.tool_type === 'cross_line'
  ) {
    const p = pts[0];
    const x = mapper.timeToX(p.time);
    const y = mapper.priceToY(p.price);
    if (x === null || y === null) {
      ctx.restore();
      return;
    }
    const col = drawing.color || '#2962FF';
    ctx.strokeStyle = col;
    ctx.lineWidth = isSelected ? 1.8 : 1.3;
    if (drawing.line_style === 'dashed') ctx.setLineDash([6, 4]);
    else if (drawing.line_style === 'dotted') ctx.setLineDash([2, 3]);

    if (drawing.tool_type === 'horizontal_line' || drawing.tool_type === 'cross_line') {
      ctx.beginPath();
      ctx.moveTo(0, crisp(y));
      ctx.lineTo(plotWidth, crisp(y));
      ctx.stroke();
    }
    if (drawing.tool_type === 'horizontal_ray') {
      ctx.beginPath();
      ctx.moveTo(crisp(x), crisp(y));
      ctx.lineTo(plotWidth, crisp(y));
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([]);
      ctx.font = `500 11px ${MONO_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = col;
      ctx.fillText(formatPrice(p.price), plotWidth - 6, y - 3);
      ctx.restore();
    }
    if (drawing.tool_type === 'vertical_line' || drawing.tool_type === 'cross_line') {
      ctx.beginPath();
      ctx.moveTo(crisp(x), 0);
      ctx.lineTo(crisp(x), plotHeight);
      ctx.stroke();
    }

    if (isSelected || isHovered || isPreview) {
      drawBlueAnchor(ctx, x, y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3d. Flat Top/Bottom, Disjoint Channel, Pitchforks (3-point)
  if (
    drawing.tool_type === 'flat_top_bottom' ||
    drawing.tool_type === 'disjoint_channel' ||
    drawing.tool_type === 'pitchfork' ||
    drawing.tool_type === 'schiff_pitchfork' ||
    drawing.tool_type === 'modified_schiff_pitchfork' ||
    drawing.tool_type === 'inside_pitchfork'
  ) {
    const coords = pts.map((p) => ({ x: mapper.timeToX(p.time), y: mapper.priceToY(p.price) }));
    if (coords.some((c) => c.x === null || c.y === null)) {
      ctx.restore();
      return;
    }
    const cs = coords as Array<{ x: number; y: number }>;
    const col = drawing.color || '#2962FF';
    ctx.strokeStyle = col;
    ctx.lineWidth = isSelected ? 1.7 : 1.3;
    if (drawing.line_style === 'dashed') ctx.setLineDash([6, 4]);
    else if (drawing.line_style === 'dotted') ctx.setLineDash([2, 3]);

    if (cs.length === 2) {
      ctx.beginPath();
      ctx.moveTo(crisp(cs[0].x), crisp(cs[0].y));
      ctx.lineTo(crisp(cs[1].x), crisp(cs[1].y));
      ctx.stroke();
      drawBlueAnchor(ctx, cs[0].x, cs[0].y);
      drawBlueAnchor(ctx, cs[1].x, cs[1].y);
      ctx.restore();
      return;
    }

    if (cs.length >= 3) {
      const [c0, c1, c2] = cs;
      if (drawing.tool_type === 'flat_top_bottom') {
        ctx.beginPath();
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c1.x, c1.y);
        ctx.lineTo(c1.x, c2.y);
        ctx.lineTo(c0.x, c2.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(41, 98, 255, 0.06)';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(crisp(c0.x), crisp(c0.y));
        ctx.lineTo(crisp(c1.x), crisp(c1.y));
        ctx.moveTo(crisp(c0.x), crisp(c2.y));
        ctx.lineTo(crisp(c1.x), crisp(c2.y));
        ctx.stroke();
      } else if (drawing.tool_type === 'disjoint_channel') {
        const dy = c1.y - c0.y;
        const y2End = c2.y - dy;
        ctx.beginPath();
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c1.x, c1.y);
        ctx.lineTo(c1.x, y2End);
        ctx.lineTo(c0.x, c2.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(41, 98, 255, 0.06)';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(crisp(c0.x), crisp(c0.y));
        ctx.lineTo(crisp(c1.x), crisp(c1.y));
        ctx.moveTo(crisp(c0.x), crisp(c2.y));
        ctx.lineTo(crisp(c1.x), crisp(y2End));
        ctx.stroke();
      } else {
        // Pitchfork variants
        let originX = c0.x;
        let originY = c0.y;
        if (drawing.tool_type === 'schiff_pitchfork') {
          originY = (c0.y + c1.y) / 2;
        } else if (
          drawing.tool_type === 'modified_schiff_pitchfork' ||
          drawing.tool_type === 'inside_pitchfork'
        ) {
          originX = (c0.x + c1.x) / 2;
          originY = (c0.y + c1.y) / 2;
        }
        const midX = (c1.x + c2.x) / 2;
        const midY = (c1.y + c2.y) / 2;
        const dx = midX - originX;
        const dy = midY - originY;
        const len = Math.hypot(dx, dy) || 1;
        const ext = Math.max(plotWidth, plotHeight) * 1.5;
        const ux = dx / len;
        const uy = dy / len;

        ctx.beginPath();
        ctx.moveTo(crisp(c1.x), crisp(c1.y));
        ctx.lineTo(crisp(c2.x), crisp(c2.y));
        ctx.moveTo(crisp(originX), crisp(originY));
        ctx.lineTo(originX + ux * ext, originY + uy * ext);
        ctx.moveTo(crisp(c1.x), crisp(c1.y));
        ctx.lineTo(c1.x + ux * ext, c1.y + uy * ext);
        ctx.moveTo(crisp(c2.x), crisp(c2.y));
        ctx.lineTo(c2.x + ux * ext, c2.y + uy * ext);
        ctx.stroke();
      }

      if (isSelected || isHovered || isPreview) {
        drawBlueAnchor(ctx, c0.x, c0.y, isSelected || isPreview);
        drawBlueAnchor(ctx, c1.x, c1.y, isSelected || isPreview);
        drawBlueAnchor(ctx, c2.x, c2.y, isSelected || isPreview);
      }
    }
    ctx.restore();
    return;
  }

  // 3e. Extended Fibonacci & Gann Tools (2-point & 3-point)
  if (
    drawing.tool_type === 'fib_channel' ||
    drawing.tool_type === 'fib_time_zone' ||
    drawing.tool_type === 'fib_speed_fan' ||
    drawing.tool_type === 'fib_trend_time' ||
    drawing.tool_type === 'fib_circles' ||
    drawing.tool_type === 'fib_spiral' ||
    drawing.tool_type === 'fib_speed_arcs' ||
    drawing.tool_type === 'fib_wedge' ||
    drawing.tool_type === 'pitchfan' ||
    drawing.tool_type === 'gann_box' ||
    drawing.tool_type === 'gann_square_fixed' ||
    drawing.tool_type === 'gann_square' ||
    drawing.tool_type === 'gann_fan'
  ) {
    const coords = pts.map((p) => ({ x: mapper.timeToX(p.time), y: mapper.priceToY(p.price) }));
    if (coords.length < 2 || coords.some((c) => c.x === null || c.y === null)) {
      ctx.restore();
      return;
    }
    const cs = coords as Array<{ x: number; y: number }>;
    const [c0, c1, c2] = cs;
    const col = drawing.color || '#2962FF';
    ctx.strokeStyle = col;
    ctx.lineWidth = isSelected ? 1.5 : 1.15;
    if (drawing.line_style === 'dashed') ctx.setLineDash([5, 4]);
    else if (drawing.line_style === 'dotted') ctx.setLineDash([2, 3]);

    const t = drawing.tool_type;

    if (t === 'fib_time_zone') {
      const dt = c1.x - c0.x;
      const fibs = [0, 1, 2, 3, 5, 8, 13, 21, 34];
      ctx.font = `500 10px ${MONO_STACK}`;
      ctx.fillStyle = col;
      for (const f of fibs) {
        const fx = c0.x + dt * f;
        if (fx < -20 || fx > plotWidth + 20) continue;
        ctx.beginPath();
        ctx.moveTo(crisp(fx), 0);
        ctx.lineTo(crisp(fx), plotHeight);
        ctx.stroke();
        ctx.fillText(String(f), fx + 3, plotHeight - 10);
      }
    } else if (t === 'fib_trend_time' && c2) {
      const dt = c1.x - c0.x;
      const ratios = [0.382, 0.5, 0.618, 1, 1.618, 2.618];
      ctx.font = `500 10px ${MONO_STACK}`;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(crisp(c0.x), crisp(c0.y));
      ctx.lineTo(crisp(c1.x), crisp(c1.y));
      ctx.lineTo(crisp(c2.x), crisp(c2.y));
      ctx.stroke();
      for (const r of ratios) {
        const fx = c2.x + dt * r;
        if (fx < -20 || fx > plotWidth + 20) continue;
        ctx.beginPath();
        ctx.moveTo(crisp(fx), 0);
        ctx.lineTo(crisp(fx), plotHeight);
        ctx.stroke();
        ctx.fillText(String(r), fx + 3, plotHeight - 10);
      }
    } else if (t === 'fib_circles') {
      const r0 = Math.hypot(c1.x - c0.x, c1.y - c0.y);
      for (const ratio of [0.236, 0.382, 0.5, 0.618, 1, 1.618]) {
        ctx.beginPath();
        ctx.arc(c0.x, c0.y, r0 * ratio, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (t === 'fib_speed_arcs') {
      const r0 = Math.hypot(c1.x - c0.x, c1.y - c0.y);
      ctx.beginPath();
      ctx.moveTo(crisp(c0.x), crisp(c0.y));
      ctx.lineTo(crisp(c1.x), crisp(c1.y));
      ctx.stroke();
      for (const ratio of [0.236, 0.382, 0.5, 0.618, 1]) {
        ctx.beginPath();
        ctx.arc(c1.x, c1.y, r0 * ratio, 0, Math.PI);
        ctx.stroke();
      }
    } else if (t === 'fib_spiral') {
      const r0 = Math.max(8, Math.hypot(c1.x - c0.x, c1.y - c0.y));
      const a0 = Math.atan2(c1.y - c0.y, c1.x - c0.x);
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const theta = (i / 30) * Math.PI;
        const r = r0 * 0.12 * Math.exp(0.30635 * theta);
        if (r > Math.max(plotWidth, plotHeight) * 1.5) break;
        const px = c0.x + r * Math.cos(a0 + theta);
        const py = c0.y + r * Math.sin(a0 + theta);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (t === 'fib_speed_fan') {
      const dx = c1.x - c0.x;
      const dy = c1.y - c0.y;
      ctx.strokeRect(Math.min(c0.x, c1.x), Math.min(c0.y, c1.y), Math.abs(dx), Math.abs(dy));
      for (const ratio of [0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
        ctx.beginPath();
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c0.x + dx * 2, c0.y + dy * ratio * 2);
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c0.x + dx * ratio * 2, c0.y + dy * 2);
        ctx.stroke();
      }
    } else if (t === 'fib_channel' && c2) {
      const dx = c2.x - c0.x;
      const dy = c2.y - c0.y;
      for (const ratio of [0, 0.236, 0.382, 0.5, 0.618, 1, 1.618]) {
        ctx.beginPath();
        ctx.moveTo(c0.x + dx * ratio, c0.y + dy * ratio);
        ctx.lineTo(c1.x + dx * ratio, c1.y + dy * ratio);
        ctx.stroke();
      }
    } else if (t === 'fib_wedge' && c2) {
      const r1 = Math.hypot(c1.x - c0.x, c1.y - c0.y);
      const a1 = Math.atan2(c1.y - c0.y, c1.x - c0.x);
      const a2 = Math.atan2(c2.y - c0.y, c2.x - c0.x);
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.stroke();
      for (const ratio of [0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
        ctx.beginPath();
        ctx.arc(c0.x, c0.y, r1 * ratio, Math.min(a1, a2), Math.max(a1, a2));
        ctx.stroke();
      }
    } else if (t === 'pitchfan' && c2) {
      for (const ratio of [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1]) {
        const tx = c1.x + (c2.x - c1.x) * ratio;
        const ty = c1.y + (c2.y - c1.y) * ratio;
        const dx = tx - c0.x;
        const dy = ty - c0.y;
        const len = Math.hypot(dx, dy) || 1;
        ctx.beginPath();
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c0.x + (dx / len) * plotWidth, c0.y + (dy / len) * plotWidth);
        ctx.stroke();
      }
    } else if (t === 'gann_box' || t === 'gann_square' || t === 'gann_square_fixed') {
      const minX = Math.min(c0.x, c1.x);
      const minY = Math.min(c0.y, c1.y);
      const w = Math.abs(c1.x - c0.x);
      const h = Math.abs(c1.y - c0.y);
      ctx.fillStyle = 'rgba(41, 98, 255, 0.04)';
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeRect(minX, minY, w, h);
      const ratios = t === 'gann_box' ? [0.25, 0.382, 0.5, 0.618, 0.75] : [0.25, 0.5, 0.75];
      for (const r of ratios) {
        ctx.beginPath();
        ctx.moveTo(minX + w * r, minY);
        ctx.lineTo(minX + w * r, minY + h);
        ctx.moveTo(minX, minY + h * r);
        ctx.lineTo(minX + w, minY + h * r);
        ctx.stroke();
      }
      if (t !== 'gann_box') {
        ctx.beginPath();
        ctx.moveTo(minX, minY);
        ctx.lineTo(minX + w, minY + h);
        ctx.moveTo(minX, minY + h);
        ctx.lineTo(minX + w, minY);
        ctx.stroke();
      }
    } else if (t === 'gann_fan') {
      const dx = c1.x - c0.x || 1;
      const dy = c1.y - c0.y;
      for (const mult of [0.125, 0.25, 0.333, 0.5, 1, 2, 3, 4, 8]) {
        const vx = dx;
        const vy = dy * mult;
        const len = Math.hypot(vx, vy) || 1;
        ctx.beginPath();
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c0.x + (vx / len) * plotWidth, c0.y + (vy / len) * plotWidth);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.stroke();
    }

    if (isSelected || isHovered || isPreview) {
      for (const c of cs) drawBlueAnchor(ctx, c.x, c.y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3f. Chart Patterns, Elliott Wave Polylines & Cycles
  if (
    drawing.tool_type === 'pattern_xabcd' ||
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
    drawing.tool_type === 'cycle_lines' ||
    drawing.tool_type === 'time_cycles' ||
    drawing.tool_type === 'sine_line'
  ) {
    const coords = pts.map((p) => ({ x: mapper.timeToX(p.time), y: mapper.priceToY(p.price) }));
    if (coords.length < 2 || coords.some((c) => c.x === null || c.y === null)) {
      ctx.restore();
      return;
    }
    const cs = coords as Array<{ x: number; y: number }>;
    const col = drawing.color || '#2962FF';
    ctx.strokeStyle = col;
    ctx.lineWidth = isSelected ? 1.8 : 1.4;
    if (drawing.line_style === 'dashed') ctx.setLineDash([5, 4]);
    else if (drawing.line_style === 'dotted') ctx.setLineDash([2, 3]);

    const t = drawing.tool_type;

    if (t === 'cycle_lines') {
      const period = cs[1].x - cs[0].x;
      if (Math.abs(period) > 4) {
        const startK = Math.floor(-cs[0].x / period) - 1;
        const endK = Math.ceil((plotWidth - cs[0].x) / period) + 1;
        for (let k = Math.min(startK, endK); k <= Math.max(startK, endK); k++) {
          const lx = cs[0].x + k * period;
          if (lx < -10 || lx > plotWidth + 10) continue;
          ctx.beginPath();
          ctx.moveTo(crisp(lx), 0);
          ctx.lineTo(crisp(lx), plotHeight);
          ctx.stroke();
        }
      }
    } else if (t === 'time_cycles') {
      const period = Math.abs(cs[1].x - cs[0].x);
      if (period > 6) {
        const r = period / 2;
        const baseY = plotHeight - 4;
        const startX = Math.min(cs[0].x, cs[1].x);
        const startK = Math.floor(-startX / period) - 1;
        const endK = Math.ceil((plotWidth - startX) / period) + 1;
        for (let k = startK; k <= endK; k++) {
          const cx = startX + k * period + r;
          if (cx + r < 0 || cx - r > plotWidth) continue;
          ctx.beginPath();
          ctx.arc(cx, baseY, r, Math.PI, 0);
          ctx.stroke();
        }
      }
    } else if (t === 'sine_line') {
      const halfPeriod = Math.max(8, Math.abs(cs[1].x - cs[0].x));
      const amp = Math.max(10, Math.abs(cs[1].y - cs[0].y) / 2);
      const midY = (cs[0].y + cs[1].y) / 2;
      ctx.beginPath();
      for (let x = 0; x <= plotWidth; x += 3) {
        const phase = ((x - cs[0].x) / halfPeriod) * Math.PI - Math.PI / 2;
        const y = midY + Math.sin(phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else {
      // Shaded pattern triangles
      if ((t === 'pattern_xabcd' || t === 'pattern_cypher') && cs.length >= 3) {
        ctx.fillStyle = 'rgba(41, 98, 255, 0.12)';
        ctx.beginPath();
        ctx.moveTo(cs[0].x, cs[0].y);
        ctx.lineTo(cs[1].x, cs[1].y);
        ctx.lineTo(cs[2].x, cs[2].y);
        ctx.closePath();
        ctx.fill();
        if (cs.length >= 5) {
          ctx.beginPath();
          ctx.moveTo(cs[2].x, cs[2].y);
          ctx.lineTo(cs[3].x, cs[3].y);
          ctx.lineTo(cs[4].x, cs[4].y);
          ctx.closePath();
          ctx.fill();
        }
      } else if (t === 'pattern_triangle_abcd' && cs.length >= 4) {
        ctx.fillStyle = 'rgba(41, 98, 255, 0.1)';
        ctx.beginPath();
        ctx.moveTo(cs[0].x, cs[0].y);
        ctx.lineTo(cs[2].x, cs[2].y);
        ctx.lineTo(cs[3].x, cs[3].y);
        ctx.lineTo(cs[1].x, cs[1].y);
        ctx.closePath();
        ctx.fill();
      }

      // Main polyline
      ctx.beginPath();
      ctx.moveTo(crisp(cs[0].x), crisp(cs[0].y));
      for (let i = 1; i < cs.length; i++) {
        ctx.lineTo(crisp(cs[i].x), crisp(cs[i].y));
      }
      ctx.stroke();

      // Vertex labels
      const labelMap: Record<string, string[]> = {
        pattern_xabcd: ['X', 'A', 'B', 'C', 'D'],
        pattern_cypher: ['X', 'A', 'B', 'C', 'D'],
        pattern_abcd: ['A', 'B', 'C', 'D'],
        pattern_triangle_abcd: ['A', 'B', 'C', 'D'],
        pattern_head_shoulders: ['', 'LS', '', 'H', '', 'RS', ''],
        pattern_three_drives: ['1', 'A', '2', 'B', '3', 'C', ''],
        ew_impulse: ['', '1', '2', '3', '4', '5'],
        ew_correction: ['', 'A', 'B', 'C'],
        ew_triangle: ['', 'A', 'B', 'C', 'D', 'E'],
        ew_double_combo: ['', 'W', 'X', 'Y'],
        ew_triple_combo: ['', 'W', 'X', 'Y', 'X', 'Z'],
      };
      const labels = labelMap[t] ?? [];
      ctx.font = `600 12px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      for (let i = 0; i < cs.length; i++) {
        const lbl = labels[i];
        if (!lbl) continue;
        const prevY = i > 0 ? cs[i - 1].y : cs[i].y + 1;
        const above = cs[i].y <= prevY;
        ctx.fillText(lbl, cs[i].x, cs[i].y + (above ? -14 : 14));
      }
    }

    if (isSelected || isHovered || isPreview) {
      for (const c of cs) drawBlueAnchor(ctx, c.x, c.y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3g. Prediction, Volume Profile & Range Measurement Tools
  if (
    drawing.tool_type === 'long_position' ||
    drawing.tool_type === 'short_position' ||
    drawing.tool_type === 'forecast' ||
    drawing.tool_type === 'bars_pattern' ||
    drawing.tool_type === 'ghost_feed' ||
    drawing.tool_type === 'projection' ||
    drawing.tool_type === 'anchored_vwap' ||
    drawing.tool_type === 'fixed_range_vp' ||
    drawing.tool_type === 'anchored_vp' ||
    drawing.tool_type === 'price_range' ||
    drawing.tool_type === 'date_range' ||
    drawing.tool_type === 'date_price_range' ||
    drawing.tool_type === 'ai_range'
  ) {
    const coords = pts.map((p) => ({ x: mapper.timeToX(p.time), y: mapper.priceToY(p.price) }));
    if (coords.length < 1 || coords.some((c) => c.x === null || c.y === null)) {
      ctx.restore();
      return;
    }
    const cs = coords as Array<{ x: number; y: number }>;
    const t = drawing.tool_type;

    if (t === 'bars_pattern' && pts.length >= 2) {
      const t0 = Math.min(pts[0].time, pts[1].time);
      const t1 = Math.max(pts[0].time, pts[1].time);
      const anchor = pts[0].time <= pts[1].time ? pts[0] : pts[1];
      const src = (candles ?? []).filter((bar) => bar.time >= t0 && bar.time <= t1);
      if (src.length > 0) {
        const shift = anchor.price - src[0].open;
        const placed = src
          .map((bar) => {
            const nt = t1 + (bar.time - src[0].time);
            const x = mapper.timeToX(nt);
            const high = mapper.priceToY(bar.high + shift);
            const low = mapper.priceToY(bar.low + shift);
            const open = mapper.priceToY(bar.open + shift);
            const close = mapper.priceToY(bar.close + shift);
            return x === null || high === null || low === null || open === null || close === null
              ? null
              : { x, high, low, open, close, up: bar.close >= bar.open };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);
        const bodyW =
          placed.length > 1 ? Math.max(2.5, Math.min(10, Math.abs(placed[1].x - placed[0].x) * 0.62)) : 6;
        ctx.save();
        ctx.globalAlpha = 0.5;
        for (const row of placed) {
          const color = row.up ? '#089981' : '#F23645';
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(crisp(row.x), crisp(row.high));
          ctx.lineTo(crisp(row.x), crisp(row.low));
          ctx.stroke();
          const top = Math.min(row.open, row.close);
          const height = Math.max(1, Math.abs(row.close - row.open));
          ctx.globalAlpha = 0.38;
          ctx.fillRect(row.x - bodyW / 2, top, bodyW, height);
          ctx.globalAlpha = 0.72;
          ctx.strokeRect(row.x - bodyW / 2, top, bodyW, height);
        }
        ctx.restore();
      } else if (cs.length >= 2) {
        ctx.strokeStyle = '#2962FF';
        ctx.globalAlpha = 0.45;
        ctx.strokeRect(Math.min(cs[0].x, cs[1].x), Math.min(cs[0].y, cs[1].y), Math.abs(cs[1].x - cs[0].x), Math.abs(cs[1].y - cs[0].y));
        ctx.globalAlpha = 1;
      }
      if (isSelected || isHovered || isPreview) {
        for (const c of cs) drawBlueAnchor(ctx, c.x, c.y, isSelected || isPreview);
      }
      ctx.restore();
      return;
    }

    if ((t === 'long_position' || t === 'short_position') && cs.length >= 3) {
      const [c0, c1, c2] = cs;
      const rightX = Math.max(c1.x, c2.x, c0.x + 60);
      const w = rightX - c0.x;
      // Profit zone (green)
      ctx.fillStyle = 'rgba(8, 153, 129, 0.16)';
      ctx.fillRect(c0.x, Math.min(c0.y, c1.y), w, Math.abs(c1.y - c0.y));
      // Stop zone (red)
      ctx.fillStyle = 'rgba(242, 54, 69, 0.16)';
      ctx.fillRect(c0.x, Math.min(c0.y, c2.y), w, Math.abs(c2.y - c0.y));
      // Entry line
      ctx.strokeStyle = '#787B86';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(c0.x, crisp(c0.y));
      ctx.lineTo(rightX, crisp(c0.y));
      ctx.stroke();

      const reward = Math.abs(pts[1].price - pts[0].price);
      const risk = Math.max(1e-6, Math.abs(pts[0].price - pts[2].price));
      const rr = reward / risk;
      const rewardPct = pts[0].price > 0 ? (reward / pts[0].price) * 100 : 0;
      const riskPct = pts[0].price > 0 ? (risk / pts[0].price) * 100 : 0;

      ctx.font = `600 11px ${MONO_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#089981';
      ctx.fillText(`目标 ${formatPrice(pts[1].price)} (+${rewardPct.toFixed(2)}%)`, c0.x + w / 2, (c0.y + c1.y) / 2);
      ctx.fillStyle = '#F23645';
      ctx.fillText(`止损 ${formatPrice(pts[2].price)} (-${riskPct.toFixed(2)}%)`, c0.x + w / 2, (c0.y + c2.y) / 2);
      ctx.fillStyle = '#131722';
      ctx.fillText(`盈亏比 ${rr.toFixed(2)}`, c0.x + w / 2, c0.y - 10);
    } else if (t === 'anchored_vwap') {
      ctx.strokeStyle = '#2962FF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(crisp(cs[0].x), crisp(cs[0].y));
      ctx.lineTo(plotWidth, crisp(cs[0].y));
      ctx.stroke();
      ctx.font = `600 10px ${MONO_STACK}`;
      ctx.fillStyle = '#2962FF';
      ctx.fillText('AVWAP', cs[0].x + 6, cs[0].y - 8);
    } else if (t === 'fixed_range_vp' || t === 'anchored_vp') {
      const leftX = cs[0].x;
      const rightX = cs[1] ? Math.max(cs[1].x, leftX + 40) : plotWidth - 10;
      const topY = Math.max(20, (cs[1] ? Math.min(cs[0].y, cs[1].y) : cs[0].y) - 80);
      const botY = Math.min(plotHeight - 20, (cs[1] ? Math.max(cs[0].y, cs[1].y) : cs[0].y) + 80);
      const rows = 14;
      const rowH = Math.max(4, (botY - topY) / rows);
      const maxBarW = Math.min(110, (rightX - leftX) * 0.45);
      for (let i = 0; i < rows; i++) {
        const dist = Math.abs(i - rows / 2) / (rows / 2);
        const weight = Math.max(0.15, 1 - dist * dist * 0.85);
        const bw = maxBarW * weight;
        ctx.fillStyle = i === Math.floor(rows / 2) ? 'rgba(242, 54, 69, 0.45)' : 'rgba(41, 98, 255, 0.25)';
        ctx.fillRect(leftX, topY + i * rowH + 1, bw, Math.max(2, rowH - 2));
      }
      // POC line
      const pocY = topY + Math.floor(rows / 2) * rowH + rowH / 2;
      ctx.strokeStyle = '#F23645';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(leftX, crisp(pocY));
      ctx.lineTo(rightX, crisp(pocY));
      ctx.stroke();
    } else if (t === 'ai_range' && cs.length >= 2) {
      const [c0, c1] = cs;
      const leftX = Math.min(c0.x, c1.x);
      const rightX = Math.max(c0.x, c1.x);
      const midX = (leftX + rightX) / 2;
      const midY = (c0.y + c1.y) / 2;
      const dur = formatDuration(pts[1].time - pts[0].time);

      ctx.fillStyle = 'rgba(41, 98, 255, 0.08)';
      ctx.fillRect(leftX, 0, Math.max(2, rightX - leftX), plotHeight);

      ctx.strokeStyle = '#2962FF';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(crisp(leftX), 0);
      ctx.lineTo(crisp(leftX), plotHeight);
      ctx.moveTo(crisp(rightX), 0);
      ctx.lineTo(crisp(rightX), plotHeight);
      ctx.stroke();

      // Sparkle mark in the middle of the range
      const s = 7;
      ctx.fillStyle = '#2962FF';
      ctx.beginPath();
      ctx.moveTo(midX, midY - s);
      ctx.lineTo(midX + s * 0.35, midY - s * 0.35);
      ctx.lineTo(midX + s, midY);
      ctx.lineTo(midX + s * 0.35, midY + s * 0.35);
      ctx.lineTo(midX, midY + s);
      ctx.lineTo(midX - s * 0.35, midY + s * 0.35);
      ctx.lineTo(midX - s, midY);
      ctx.lineTo(midX - s * 0.35, midY - s * 0.35);
      ctx.closePath();
      ctx.fill();

      ctx.font = `600 11px ${MONO_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#2962FF';
      ctx.fillText(`AI范围 · ${dur}`, midX, midY + 12);
    } else if (
      (t === 'price_range' || t === 'date_range' || t === 'date_price_range' || t === 'forecast' || t === 'ghost_feed') &&
      cs.length >= 2
    ) {
      const [c0, c1] = cs;
      const minX = Math.min(c0.x, c1.x);
      const minY = Math.min(c0.y, c1.y);
      const w = Math.abs(c1.x - c0.x);
      const h = Math.abs(c1.y - c0.y);
      const up = pts[1].price >= pts[0].price;
      const col = t === 'forecast' ? (up ? '#089981' : '#F23645') : '#2962FF';

      ctx.fillStyle = up ? 'rgba(41, 98, 255, 0.1)' : 'rgba(242, 54, 69, 0.1)';
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(minX, minY, w, h);
      ctx.setLineDash([]);

      if (t === 'ghost_feed') {
        const steps = 8;
        for (let i = 1; i < steps; i++) {
          const r = i / steps;
          const bx = c0.x + (c1.x - c0.x) * r;
          const by = c0.y + (c1.y - c0.y) * r + Math.sin(i * 1.8) * 10;
          ctx.strokeStyle = i % 2 === 0 ? '#089981' : '#F23645';
          ctx.beginPath();
          ctx.moveTo(bx, by - 12);
          ctx.lineTo(bx, by + 12);
          ctx.stroke();
          ctx.fillStyle = i % 2 === 0 ? 'rgba(8, 153, 129, 0.5)' : 'rgba(242, 54, 69, 0.5)';
          ctx.fillRect(bx - 3, by - 6, 6, 12);
        }
      } else {
        const diff = pts[1].price - pts[0].price;
        const pct = pts[0].price !== 0 ? (diff / pts[0].price) * 100 : 0;
        const dur = formatDuration(pts[1].time - pts[0].time);
        const label =
          t === 'date_range'
            ? dur
            : t === 'price_range' || t === 'forecast'
              ? `${diff >= 0 ? '+' : ''}${formatPrice(diff)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`
              : `${diff >= 0 ? '+' : ''}${formatPrice(diff)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${dur}`;
        ctx.font = `600 11px ${MONO_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = col;
        ctx.fillText(label, minX + w / 2, minY + h / 2);
      }
    } else if (t === 'projection' && cs.length >= 3) {
      const [c0, c1, c2] = cs;
      const r = Math.hypot(c1.x - c0.x, c1.y - c0.y);
      const a1 = Math.atan2(c1.y - c0.y, c1.x - c0.x);
      const a2 = Math.atan2(c2.y - c0.y, c2.x - c0.x);
      ctx.fillStyle = 'rgba(41, 98, 255, 0.1)';
      ctx.strokeStyle = '#2962FF';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.arc(c0.x, c0.y, r, Math.min(a1, a2), Math.max(a1, a2));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (isSelected || isHovered || isPreview) {
      for (const c of cs) drawBlueAnchor(ctx, c.x, c.y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 3h. Highlighter, Arrows & Geometric Shapes
  if (
    drawing.tool_type === 'highlighter' ||
    drawing.tool_type === 'arrow_marker' ||
    drawing.tool_type === 'arrow_line' ||
    drawing.tool_type === 'arrow_up' ||
    drawing.tool_type === 'arrow_down' ||
    drawing.tool_type === 'rotated_rect' ||
    drawing.tool_type === 'path_arrow' ||
    drawing.tool_type === 'circle_shape' ||
    drawing.tool_type === 'ellipse_shape' ||
    drawing.tool_type === 'polyline_shape' ||
    drawing.tool_type === 'arc_shape' ||
    drawing.tool_type === 'curve_shape' ||
    drawing.tool_type === 'double_curve_shape'
  ) {
    const coords = pts.map((p) => ({ x: mapper.timeToX(p.time), y: mapper.priceToY(p.price) }));
    if (coords.length < 1 || coords.some((c) => c.x === null || c.y === null)) {
      ctx.restore();
      return;
    }
    const cs = coords as Array<{ x: number; y: number }>;
    const t = drawing.tool_type;
    const col = drawing.color || '#2962FF';

    if (t === 'highlighter' && cs.length >= 2) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = col;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cs[0].x, cs[0].y);
      for (let i = 1; i < cs.length; i++) ctx.lineTo(cs[i].x, cs[i].y);
      ctx.stroke();
      ctx.restore();
    } else if (t === 'arrow_up' || t === 'arrow_down') {
      const { x, y } = cs[0];
      const dir = t === 'arrow_up' ? -1 : 1;
      ctx.fillStyle = t === 'arrow_up' ? '#089981' : '#F23645';
      ctx.beginPath();
      ctx.moveTo(x, y + dir * 12);
      ctx.lineTo(x - 8, y - dir * 2);
      ctx.lineTo(x - 3, y - dir * 2);
      ctx.lineTo(x - 3, y - dir * 12);
      ctx.lineTo(x + 3, y - dir * 12);
      ctx.lineTo(x + 3, y - dir * 2);
      ctx.lineTo(x + 8, y - dir * 2);
      ctx.closePath();
      ctx.fill();
    } else if ((t === 'arrow_line' || t === 'arrow_marker') && cs.length >= 2) {
      const [c0, c1] = cs;
      const angle = Math.atan2(c1.y - c0.y, c1.x - c0.x);
      const headLen = t === 'arrow_marker' ? 14 : 10;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = t === 'arrow_marker' ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c1.x - headLen * Math.cos(angle - Math.PI / 6), c1.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(c1.x - headLen * Math.cos(angle + Math.PI / 6), c1.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (t === 'circle_shape' && cs.length >= 2) {
      const r = Math.hypot(cs[1].x - cs[0].x, cs[1].y - cs[0].y);
      ctx.fillStyle = 'rgba(41, 98, 255, 0.1)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cs[0].x, cs[0].y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (t === 'ellipse_shape' && cs.length >= 3) {
      const cx = (cs[0].x + cs[1].x) / 2;
      const cy = (cs[0].y + cs[1].y) / 2;
      const rx = Math.max(4, Math.hypot(cs[1].x - cs[0].x, cs[1].y - cs[0].y) / 2);
      const ry = Math.max(4, Math.hypot(cs[2].x - cx, cs[2].y - cy));
      const rot = Math.atan2(cs[1].y - cs[0].y, cs[1].x - cs[0].x);
      ctx.fillStyle = 'rgba(41, 98, 255, 0.1)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (t === 'rotated_rect' && cs.length >= 3) {
      const [c0, c1, c2] = cs;
      const dx = c1.x - c0.x;
      const dy = c1.y - c0.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const h = (c2.x - c0.x) * nx + (c2.y - c0.y) * ny;
      ctx.fillStyle = 'rgba(41, 98, 255, 0.1)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.lineTo(c1.x + nx * h, c1.y + ny * h);
      ctx.lineTo(c0.x + nx * h, c0.y + ny * h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if ((t === 'path_arrow' || t === 'polyline_shape') && cs.length >= 2) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs[0].x, cs[0].y);
      for (let i = 1; i < cs.length; i++) ctx.lineTo(cs[i].x, cs[i].y);
      ctx.stroke();
      if (t === 'path_arrow') {
        const a = cs[cs.length - 2];
        const b = cs[cs.length - 1];
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - 10 * Math.cos(angle - Math.PI / 6), b.y - 10 * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(b.x - 10 * Math.cos(angle + Math.PI / 6), b.y - 10 * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      }
    } else if (t === 'arc_shape' && cs.length >= 3) {
      ctx.fillStyle = 'rgba(41, 98, 255, 0.08)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cs[0].x, cs[0].y);
      ctx.quadraticCurveTo(cs[2].x, cs[2].y, cs[1].x, cs[1].y);
      ctx.stroke();
    } else if (t === 'curve_shape' && cs.length >= 2) {
      const mx = (cs[0].x + cs[1].x) / 2;
      const my = Math.min(cs[0].y, cs[1].y) - 40;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs[0].x, cs[0].y);
      ctx.quadraticCurveTo(mx, my, cs[1].x, cs[1].y);
      ctx.stroke();
    } else if (t === 'double_curve_shape' && cs.length >= 2) {
      const dx = cs[1].x - cs[0].x;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cs[0].x, cs[0].y);
      ctx.bezierCurveTo(cs[0].x + dx * 0.5, cs[0].y, cs[1].x - dx * 0.5, cs[1].y, cs[1].x, cs[1].y);
      ctx.stroke();
    }

    if (isSelected || isHovered || isPreview) {
      if (t !== 'highlighter') {
        for (const c of cs) drawBlueAnchor(ctx, c.x, c.y, isSelected || isPreview);
      }
    }
    ctx.restore();
    return;
  }

  // 4. Parallel Channel
  if (drawing.tool_type === 'channel') {
    if (pts.length === 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        ctx.beginPath();
        ctx.moveTo(crisp(x1), crisp(y1));
        ctx.lineTo(crisp(x2), crisp(y2));
        ctx.strokeStyle = drawing.color || '#131722';
        ctx.lineWidth = 1.15;
        ctx.stroke();
        drawBlueAnchor(ctx, x1, y1);
        drawBlueAnchor(ctx, x2, y2);
      }
      ctx.restore();
      return;
    }

    if (pts.length >= 3) {
      const geom = computeChannelGeometry(mapper, pts[0], pts[1], pts[2]);
      if (!geom) {
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(geom.x1, geom.y1);
      ctx.lineTo(geom.x2, geom.y2);
      ctx.lineTo(geom.p2bX, geom.p2bY);
      ctx.lineTo(geom.p1bX, geom.p1bY);
      ctx.closePath();
      ctx.fillStyle = isSelected ? 'rgba(41, 98, 255, 0.04)' : 'rgba(19, 23, 34, 0.02)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(crisp((geom.x1 + geom.p1bX) / 2), crisp((geom.y1 + geom.p1bY) / 2));
      ctx.lineTo(crisp((geom.x2 + geom.p2bX) / 2), crisp((geom.y2 + geom.p2bY) / 2));
      ctx.strokeStyle = 'rgba(19, 23, 34, 0.2)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(crisp(geom.x1), crisp(geom.y1));
      ctx.lineTo(crisp(geom.x2), crisp(geom.y2));
      ctx.moveTo(crisp(geom.p1bX), crisp(geom.p1bY));
      ctx.lineTo(crisp(geom.p2bX), crisp(geom.p2bY));
      ctx.strokeStyle = drawing.color || '#131722';
      ctx.lineWidth = isSelected ? 1.5 : 1.15;
      ctx.stroke();

      if (isSelected || isHovered) {
        drawBlueAnchor(ctx, geom.x1, geom.y1, isSelected || isPreview);
        drawBlueAnchor(ctx, geom.x2, geom.y2, isSelected || isPreview);
        drawBlueAnchor(ctx, geom.x3, geom.y3, isSelected || isPreview);
      }
      ctx.restore();
      return;
    }
  }

  // 5. Fibonacci Retracement (0, 0.236, 0.382, 0.5, 0.618, 0.786, 1)
  if (drawing.tool_type === 'fib_retracement' && pts.length >= 2) {
    const x1 = mapper.timeToX(pts[0].time);
    const y1 = mapper.priceToY(pts[0].price);
    const x2 = mapper.timeToX(pts[1].time);
    const y2 = mapper.priceToY(pts[1].price);
    if (x1 === null || y1 === null || x2 === null || y2 === null) {
      ctx.restore();
      return;
    }

    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    const spanRight = Math.max(rightX, leftX + 60);
    const diff = pts[0].price - pts[1].price;

    ctx.beginPath();
    ctx.moveTo(crisp(x1), crisp(y1));
    ctx.lineTo(crisp(x2), crisp(y2));
    ctx.strokeStyle = 'rgba(120, 123, 134, 0.42)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const y382 = mapper.priceToY(pts[1].price + diff * 0.382);
    const y618 = mapper.priceToY(pts[1].price + diff * 0.618);
    if (y382 !== null && y618 !== null) {
      ctx.fillStyle = 'rgba(41, 98, 255, 0.03)';
      ctx.fillRect(leftX, Math.min(y382, y618), spanRight - leftX, Math.abs(y618 - y382));
    }

    for (const lvl of FIB_RETRACEMENT_LEVELS) {
      const levelPrice = pts[1].price + diff * lvl;
      const ly = mapper.priceToY(levelPrice);
      if (ly === null) continue;

      const levelColor = fibRetracementColor(lvl);
      ctx.beginPath();
      ctx.moveTo(crisp(leftX), crisp(ly));
      ctx.lineTo(crisp(spanRight), crisp(ly));
      ctx.strokeStyle = levelColor;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `500 10.5px ${MONO_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = levelColor;
      ctx.fillText(
        `${lvl} (${formatPrice(levelPrice)})`,
        Math.min(plotWidth - 115, spanRight + 6),
        ly
      );
    }

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x1, y1, isSelected || isPreview);
      drawBlueAnchor(ctx, x2, y2, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 6. Fibonacci Trend-Based Extension (3 points: p1->p2 impulse, p3 base, levels 0.618..2.618)
  if (drawing.tool_type === 'fib_extension') {
    if (pts.length === 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        ctx.beginPath();
        ctx.moveTo(crisp(x1), crisp(y1));
        ctx.lineTo(crisp(x2), crisp(y2));
        ctx.strokeStyle = 'rgba(120, 123, 134, 0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        drawBlueAnchor(ctx, x1, y1);
        drawBlueAnchor(ctx, x2, y2);
      }
      ctx.restore();
      return;
    }

    if (pts.length >= 3) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      const x3 = mapper.timeToX(pts[2].time);
      const y3 = mapper.priceToY(pts[2].price);
      if (x1 === null || y1 === null || x2 === null || y2 === null || x3 === null || y3 === null) {
        ctx.restore();
        return;
      }

      // Faint A-B-C guide polyline
      ctx.beginPath();
      ctx.moveTo(crisp(x1), crisp(y1));
      ctx.lineTo(crisp(x2), crisp(y2));
      ctx.lineTo(crisp(x3), crisp(y3));
      ctx.strokeStyle = 'rgba(120, 123, 134, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      const impulse = pts[1].price - pts[0].price;
      const rightEdge = Math.min(plotWidth - 115, Math.max(x3 + 150, Math.max(x1, x2, x3) + 80));

      for (const lvl of FIB_EXTENSION_LEVELS) {
        const targetPrice = pts[2].price + impulse * lvl;
        const ly = mapper.priceToY(targetPrice);
        if (ly === null) continue;

        const levelColor = fibExtensionColor(lvl);
        ctx.beginPath();
        ctx.moveTo(crisp(x3), crisp(ly));
        ctx.lineTo(crisp(rightEdge), crisp(ly));
        ctx.strokeStyle = levelColor;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = `500 10.5px ${MONO_STACK}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = levelColor;
        ctx.fillText(`${lvl} (${formatPrice(targetPrice)})`, rightEdge + 6, ly);
      }

      if (isSelected || isHovered) {
        drawBlueAnchor(ctx, x1, y1, isSelected || isPreview);
        drawBlueAnchor(ctx, x2, y2, isSelected || isPreview);
        drawBlueAnchor(ctx, x3, y3, isSelected || isPreview);
      }
      ctx.restore();
      return;
    }
  }

  // 7. Rectangle Zone
  if (drawing.tool_type === 'rect_zone' && pts.length >= 2) {
    const x1 = mapper.timeToX(pts[0].time);
    const y1 = mapper.priceToY(pts[0].price);
    const x2 = mapper.timeToX(pts[1].time);
    const y2 = mapper.priceToY(pts[1].price);
    if (x1 === null || y1 === null || x2 === null || y2 === null) {
      ctx.restore();
      return;
    }

    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);

    ctx.fillStyle = isSelected ? 'rgba(41, 98, 255, 0.07)' : 'rgba(41, 98, 255, 0.045)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = drawing.color || '#2962FF';
    ctx.lineWidth = 1;
    ctx.strokeRect(crisp(rx), crisp(ry), Math.round(rw), Math.round(rh));

    if (drawing.label_text) {
      ctx.font = `500 11.5px ${FONT_STACK}`;
      ctx.fillStyle = drawing.color || '#131722';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(drawing.label_text, rx + 6, ry + 5);
    }

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x1, y1, isSelected || isPreview);
      drawBlueAnchor(ctx, x2, y2, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 8. Triangle Pattern Frame
  if (drawing.tool_type === 'triangle_pattern') {
    if (pts.length === 2) {
      const x1 = mapper.timeToX(pts[0].time);
      const y1 = mapper.priceToY(pts[0].price);
      const x2 = mapper.timeToX(pts[1].time);
      const y2 = mapper.priceToY(pts[1].price);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        ctx.beginPath();
        ctx.moveTo(crisp(x1), crisp(y1));
        ctx.lineTo(crisp(x2), crisp(y2));
        ctx.strokeStyle = drawing.color || '#131722';
        ctx.lineWidth = 1;
        ctx.stroke();
        drawBlueAnchor(ctx, x1, y1);
        drawBlueAnchor(ctx, x2, y2);
      }
      ctx.restore();
      return;
    }

    if (pts.length >= 3) {
      const coords = pts.slice(0, 3).map((p) => ({
        x: mapper.timeToX(p.time),
        y: mapper.priceToY(p.price),
      }));
      if (coords.some((c) => c.x === null || c.y === null)) {
        ctx.restore();
        return;
      }
      const [c0, c1, c2] = coords as Array<{ x: number; y: number }>;

      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.closePath();
      ctx.fillStyle = isSelected ? 'rgba(41, 98, 255, 0.06)' : 'rgba(19, 23, 34, 0.03)';
      ctx.fill();
      ctx.strokeStyle = drawing.color || '#131722';
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.stroke();

      if (isSelected || isHovered) {
        drawBlueAnchor(ctx, c0.x, c0.y, isSelected || isPreview);
        drawBlueAnchor(ctx, c1.x, c1.y, isSelected || isPreview);
        drawBlueAnchor(ctx, c2.x, c2.y, isSelected || isPreview);
      }
      ctx.restore();
      return;
    }
  }

  // 9. Brush Freehand Curve
  if (drawing.tool_type === 'brush' && pts.length >= 2) {
    ctx.beginPath();
    let started = false;
    for (const p of pts) {
      const cx = mapper.timeToX(p.time);
      const cy = mapper.priceToY(p.price);
      if (cx === null || cy === null) continue;
      if (!started) {
        ctx.moveTo(cx, cy);
        started = true;
      } else {
        ctx.lineTo(cx, cy);
      }
    }
    ctx.strokeStyle = drawing.color || '#2962FF';
    ctx.lineWidth = isSelected ? 2.5 : 1.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    if (isSelected || isHovered) {
      const firstX = mapper.timeToX(pts[0].time);
      const firstY = mapper.priceToY(pts[0].price);
      const last = pts[pts.length - 1];
      const lastX = mapper.timeToX(last.time);
      const lastY = mapper.priceToY(last.price);
      if (firstX !== null && firstY !== null) drawBlueAnchor(ctx, firstX, firstY, isSelected || isPreview);
      if (lastX !== null && lastY !== null) drawBlueAnchor(ctx, lastX, lastY, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 10. Price Target Short Horizontal Line
  if (drawing.tool_type === 'price_target' && pts.length >= 2) {
    const x1 = mapper.timeToX(pts[0].time);
    const x2 = mapper.timeToX(pts[1].time);
    const y = mapper.priceToY(pts[0].price);
    if (x1 === null || x2 === null || y === null) {
      ctx.restore();
      return;
    }

    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    const lineColor = drawing.color || '#131722';

    ctx.beginPath();
    ctx.moveTo(crisp(leftX), crisp(y));
    ctx.lineTo(crisp(rightX), crisp(y));
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = isSelected ? 1.5 : 1.15;
    if (drawing.line_style === 'dashed') ctx.setLineDash([5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.moveTo(crisp(leftX), crisp(y - 3));
    ctx.lineTo(crisp(leftX), crisp(y + 3));
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    if (drawing.label_text) {
      ctx.font = `700 12px ${FONT_STACK}`;
      ctx.fillStyle = lineColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(drawing.label_text, crisp(leftX), crisp(y) - 4);
    }

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x1, y, isSelected || isPreview);
      drawBlueAnchor(ctx, x2, y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 11. Stop-Loss / Invalidation Red Dashed Line (#DC2626)
  if (drawing.tool_type === 'invalidation' && pts.length >= 1) {
    const x1 = mapper.timeToX(pts[0].time);
    const y = mapper.priceToY(pts[0].price);
    if (x1 === null || y === null) {
      ctx.restore();
      return;
    }

    const color = '#DC2626';

    ctx.beginPath();
    ctx.moveTo(crisp(0), crisp(y));
    ctx.lineTo(crisp(plotWidth), crisp(y));
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 2 : 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    const badgeText = formatPrice(pts[0].price);
    ctx.font = `600 12px ${MONO_STACK}`;
    const textW = ctx.measureText(badgeText).width;
    const boxW = textW + 12;
    const boxH = 18;
    const boxX = Math.max(4, plotWidth - boxW);
    const boxY = y - boxH / 2;

    ctx.fillStyle = color;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, boxX + 6, boxY + boxH / 2 + 0.5);

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x1, y, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  // 12. Time Window Vertical Dashed Line
  if (drawing.tool_type === 'time_window' && pts.length >= 1) {
    const x = mapper.timeToX(pts[0].time);
    if (x === null) {
      ctx.restore();
      return;
    }

    const color = drawing.color || '#0284C7';
    ctx.beginPath();
    ctx.moveTo(crisp(x), 0);
    ctx.lineTo(crisp(x), plotHeight);
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 1.5 : 1.1;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    const dateStr = formatShortDate(pts[0].time, false);
    const tag = drawing.label_text ? `${dateStr} ${drawing.label_text}` : `${dateStr} 时间窗`;
    ctx.font = `600 10.5px ${FONT_STACK}`;
    const textW = ctx.measureText(tag).width;
    const boxW = textW + 12;
    const boxH = 19;
    const boxX = Math.max(4, Math.min(plotWidth - boxW - 4, x - boxW / 2));
    const boxY = 34;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.lineWidth = 1;
    ctx.strokeStyle = isSelected ? TV_COLORS.accent : color;
    ctx.strokeRect(crisp(boxX), crisp(boxY), Math.round(boxW), boxH);

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, boxX + boxW / 2, boxY + boxH / 2 + 0.5);

    if (isSelected || isHovered) {
      drawBlueAnchor(ctx, x, plotHeight / 2, isSelected || isPreview);
    }
    ctx.restore();
    return;
  }

  ctx.restore();
}

export function renderDrawingsToCanvas(
  ctx: CanvasRenderingContext2D,
  drawings: ChartDrawing[],
  mapper: CoordMapper,
  options: RenderOptions
) {
  const {
    plotWidth,
    plotHeight,
    selectedId,
    hoveredId,
    hideAllDrawings,
    preview,
    measure,
    zoomBox,
    watermark,
    isExport,
    exportCaption,
    candles,
    editingTextId,
  } = options;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotWidth, plotHeight);
  ctx.clip();

  // Subtle TradingView center watermark
  if (watermark && plotWidth > 320 && plotHeight > 220) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(19, 23, 34, 0.036)';
    ctx.font = `700 ${Math.min(54, Math.max(28, Math.round(plotWidth * 0.055)))}px ${FONT_STACK}`;
    ctx.fillText(watermark.title, plotWidth / 2, plotHeight / 2 - 12);
    ctx.font = `600 ${Math.min(18, Math.max(12, Math.round(plotWidth * 0.017)))}px ${FONT_STACK}`;
    ctx.fillText(watermark.subtitle, plotWidth / 2, plotHeight / 2 + 24);
    ctx.restore();
  }

  if (!hideAllDrawings) {
    const paintOrder = [...drawings].sort((a, b) => {
      const dz = (a.z_index ?? 0) - (b.z_index ?? 0);
      if (dz !== 0) return dz;
      if (a.created_at === b.created_at) return 0;
      return a.created_at < b.created_at ? -1 : 1;
    });
    for (const drawing of paintOrder) {
      if (!drawing.visible) continue;
      if (editingTextId && drawing.id === editingTextId) continue;
      renderSingleDrawing(
        ctx,
        drawing,
        mapper,
        plotWidth,
        plotHeight,
        !isExport && drawing.id === selectedId,
        !isExport && drawing.id === hoveredId,
        false,
        candles
      );
    }
  }

  if (preview && !isExport) {
    renderSingleDrawing(ctx, preview, mapper, plotWidth, plotHeight, false, false, true, candles);

    if (preview.snapReticle) {
      const { x, y, snapped } = preview.snapReticle;
      if (snapped) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = TV_COLORS.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Price / Time Ruler Measurement Overlay
  if (measure && !isExport) {
    const x1 = mapper.timeToX(measure.p1.time);
    const y1 = mapper.priceToY(measure.p1.price);
    const x2 = mapper.timeToX(measure.p2.time);
    const y2 = mapper.priceToY(measure.p2.price);
    if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
      const diff = measure.p2.price - measure.p1.price;
      const pct = measure.p1.price !== 0 ? (diff / measure.p1.price) * 100 : 0;
      const isUp = diff >= 0;
      const tone = isUp ? '#2962FF' : '#F23645';
      const fill = isUp ? 'rgba(41, 98, 255, 0.10)' : 'rgba(242, 54, 69, 0.10)';

      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);

      ctx.fillStyle = fill;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = tone;
      ctx.lineWidth = 1;
      ctx.strokeRect(crisp(rx), crisp(ry), Math.round(rw), Math.round(rh));

      // Center crosshair arrows inside measure box
      const mx = rx + rw / 2;
      const my = ry + rh / 2;
      ctx.beginPath();
      ctx.moveTo(crisp(rx), crisp(my));
      ctx.lineTo(crisp(rx + rw), crisp(my));
      ctx.moveTo(crisp(mx), crisp(ry));
      ctx.lineTo(crisp(mx), crisp(ry + rh));
      ctx.strokeStyle = tone;
      ctx.lineWidth = 1;
      ctx.stroke();

      const line1 = `${diff >= 0 ? '+' : ''}${formatPrice(diff)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
      const line2 = `${measure.barCount} 根 K 线 · ${formatDuration(measure.p2.time - measure.p1.time)}`;

      ctx.font = `600 11px ${MONO_STACK}`;
      const w = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 18;
      const h = 38;
      const bx = Math.max(6, Math.min(plotWidth - w - 6, mx - w / 2));
      const by = isUp ? Math.max(6, ry - h - 6) : Math.min(plotHeight - h - 6, ry + rh + 6);

      ctx.fillStyle = tone;
      ctx.fillRect(bx, by, w, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(line1, bx + w / 2, by + 13);
      ctx.font = `500 10.5px ${FONT_STACK}`;
      ctx.fillText(line2, bx + w / 2, by + 27);
    }
  }

  // Box Zoom Selection Overlay
  if (zoomBox && !isExport) {
    const rx = Math.min(zoomBox.x1, zoomBox.x2);
    const ry = Math.min(zoomBox.y1, zoomBox.y2);
    const rw = Math.abs(zoomBox.x2 - zoomBox.x1);
    const rh = Math.abs(zoomBox.y2 - zoomBox.y1);
    ctx.fillStyle = 'rgba(41, 98, 255, 0.08)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = TV_COLORS.accent;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(crisp(rx), crisp(ry), Math.round(rw), Math.round(rh));
    ctx.setLineDash([]);
  }

  if (isExport && exportCaption) {
    ctx.save();
    ctx.font = `600 12px ${FONT_STACK}`;
    const w = ctx.measureText(exportCaption).width + 16;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(10, 10, w, 24);
    ctx.strokeStyle = '#E0E3EB';
    ctx.lineWidth = 1;
    ctx.strokeRect(10.5, 10.5, Math.round(w), 24);
    ctx.fillStyle = '#131722';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(exportCaption, 18, 22.5);
    ctx.restore();
  }

  ctx.restore();
}
