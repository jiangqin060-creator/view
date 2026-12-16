export const TEXT_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, "Inter", "SF Pro Text", sans-serif';

export const TEXT_FONT_SIZES = [12, 14, 16, 20, 24] as const;

export const DEFAULT_TEXT_FONT_SIZE = 14;

export const INLINE_TEXT_TOOLS = new Set(['text_note', 'price_note', 'callout', 'comment']);

export const TEXT_BOX_FILL = 'rgba(255, 255, 255, 0.92)';

export const TEXT_EDIT_BORDER = '#2962FF';

export function isInlineTextTool(tool: string | undefined | null): boolean {
  return !!tool && INLINE_TEXT_TOOLS.has(tool);
}

export function textToolHasFill(tool: string | undefined | null): boolean {
  return tool === 'price_note' || tool === 'callout' || tool === 'comment';
}

export function normalizeFontSize(value: unknown): number {
  const n = Number(value);
  return (TEXT_FONT_SIZES as readonly number[]).includes(n) ? n : DEFAULT_TEXT_FONT_SIZE;
}

export function normalizeFontWeight(value: unknown): 400 | 700 {
  return Number(value) === 700 ? 700 : 400;
}

export function textFont(size: number, weight: number): string {
  return `${normalizeFontWeight(weight)} ${normalizeFontSize(size)}px ${TEXT_FONT_STACK}`;
}

export interface TextLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[];
  fontSize: number;
  fontWeight: 400 | 700;
  lineHeight: number;
  padX: number;
  padY: number;
  hasFill: boolean;
}

let measureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx !== undefined) return measureCtx;
  if (typeof document === 'undefined') {
    measureCtx = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  measureCtx = canvas.getContext('2d');
  return measureCtx;
}

export function layoutInlineText(opts: {
  tool: string;
  text: string;
  anchorX: number;
  anchorY: number;
  fontSize?: number;
  fontWeight?: number;
  ctx?: CanvasRenderingContext2D | null;
}): TextLayout {
  const fontSize = normalizeFontSize(opts.fontSize);
  const fontWeight = normalizeFontWeight(opts.fontWeight);
  const hasFill = textToolHasFill(opts.tool);
  const padX = hasFill ? 8 : 0;
  const padY = hasFill ? 4 : 0;
  const lineHeight = Math.round(fontSize * 1.35);
  const lines = opts.text.length > 0 ? opts.text.split('\n') : [''];
  const ctx = opts.ctx ?? getMeasureCtx();
  let maxW = Math.round(fontSize * 0.6);
  if (ctx) {
    ctx.save();
    ctx.font = textFont(fontSize, fontWeight);
    for (const line of lines) {
      const metrics = ctx.measureText(line || ' ');
      const ink =
        (metrics.actualBoundingBoxLeft || 0) + (metrics.actualBoundingBoxRight || 0);
      maxW = Math.max(maxW, metrics.width, ink);
    }
    maxW += 4;
    ctx.restore();
  }
  const minW = Math.max(hasFill ? 28 : 16, fontSize);
  const width = Math.ceil(Math.max(maxW, minW) + padX * 2);
  const height = Math.ceil(lines.length * lineHeight + padY * 2);
  return {
    x: opts.anchorX,
    y: opts.anchorY,
    width,
    height,
    lines,
    fontSize,
    fontWeight,
    lineHeight,
    padX,
    padY,
    hasFill,
  };
}

export function drawInlineText(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  color: string
) {
  if (layout.hasFill) {
    ctx.fillStyle = TEXT_BOX_FILL;
    ctx.fillRect(layout.x, layout.y, layout.width, layout.height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(layout.x + 0.5, layout.y + 0.5, Math.max(0, layout.width - 1), Math.max(0, layout.height - 1));
  }
  ctx.font = textFont(layout.fontSize, layout.fontWeight);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  layout.lines.forEach((line, index) => {
    if (!line) return;
    ctx.fillText(line, layout.x + layout.padX, layout.y + layout.padY + index * layout.lineHeight);
  });
}
