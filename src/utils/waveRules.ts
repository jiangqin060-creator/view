import type { ChartDrawing } from '../types/chart';
import { inferWaveLevelFromLabel } from '../constants/waveSpec';

export interface WavePivot {
  id: string;
  label: string;
  time: number;
  price: number;
}

export interface WaveViolation {
  severity: 'hard' | 'check';
  rule: string;
  detail: string;
}

export interface WaveTarget {
  ratio: number;
  price: number;
  label: string;
}

export interface ImpulseCount {
  id: string;
  layer: 'primary' | 'intermediate' | 'minor';
  layerTitle: string;
  direction: 'up' | 'down';
  pivots: WavePivot[];
  violations: WaveViolation[];
  invalidationPrice: number;
  invalidationNote: string;
  targets: WaveTarget[];
}

const IMPULSE_NAMES: Record<'primary' | 'intermediate' | 'minor', string[]> = {
  primary: ['I', 'II', 'III', 'IV', 'V'],
  intermediate: ['(1)', '(2)', '(3)', '(4)', '(5)'],
  minor: ['1', '2', '3', '4', '5'],
};

const LAYER_TITLE = {
  primary: '主浪',
  intermediate: '中浪',
  minor: '次浪',
} as const;

function cleanLabel(raw: string): string {
  return raw.replace(/\?+$/g, '').trim();
}

function layerOf(drawing: ChartDrawing, clean: string): 'primary' | 'intermediate' | 'minor' | null {
  if (drawing.layer_level === 'primary' || drawing.layer_level === 'intermediate' || drawing.layer_level === 'minor') {
    return drawing.layer_level;
  }
  if (drawing.layer_level === 'unconfirmed') {
    return inferWaveLevelFromLabel(clean);
  }
  return null;
}

function evaluateFive(
  seq: WavePivot[],
  layer: 'primary' | 'intermediate' | 'minor'
): ImpulseCount {
  const [w1, w2, w3, w4, w5] = seq;
  // Wave 2 sits below wave 1's end in an advance, and above it in a decline.
  // Wave 3 is not used here: a short third wave would otherwise flip the whole count.
  const up = w2.price === w1.price ? w3.price >= w1.price : w2.price < w1.price;
  const violations: WaveViolation[] = [];

  if (up) {
    if (!(w2.price < w1.price)) {
      violations.push({
        severity: 'hard',
        rule: '2浪没有回调',
        detail: '上升推动里，II 应低于 I。',
      });
    }
    if (!(w4.price < w3.price)) {
      violations.push({
        severity: 'hard',
        rule: '4浪方向',
        detail: '上升推动里，IV 应低于 III。',
      });
    }
    if (w4.price <= w1.price) {
      violations.push({
        severity: 'hard',
        rule: '4浪与1浪重叠',
        detail: `IV ${formatNum(w4.price)} 已进入 I 的终点 ${formatNum(w1.price)}。推动浪不允许这种重叠。`,
      });
    }
    if (w5.price <= w3.price) {
      violations.push({
        severity: 'check',
        rule: '5浪未过3浪',
        detail: 'V 没有超过 III。这可以是失败 5 浪，推动结构不完整。',
      });
    }
  } else {
    if (!(w2.price > w1.price)) {
      violations.push({
        severity: 'hard',
        rule: '2浪没有回调',
        detail: '下降推动里，II 应高于 I。',
      });
    }
    if (!(w4.price > w3.price)) {
      violations.push({
        severity: 'hard',
        rule: '4浪方向',
        detail: '下降推动里，IV 应高于 III。',
      });
    }
    if (w4.price >= w1.price) {
      violations.push({
        severity: 'hard',
        rule: '4浪与1浪重叠',
        detail: `IV ${formatNum(w4.price)} 已进入 I 的终点 ${formatNum(w1.price)}。推动浪不允许这种重叠。`,
      });
    }
    if (w5.price >= w3.price) {
      violations.push({
        severity: 'check',
        rule: '5浪未过3浪',
        detail: 'V 没有跌破 III。这可以是失败 5 浪，推动结构不完整。',
      });
    }
  }

  const len3 = Math.abs(w3.price - w2.price);
  const len5 = Math.abs(w5.price - w4.price);
  if (len3 + 1e-8 < len5) {
    violations.push({
      severity: 'check',
      rule: '3浪短于5浪',
      detail: `3浪长度 ${formatNum(len3)}，5浪长度 ${formatNum(len5)}。1浪起点还没标，若1浪也长于3浪，就违反「3浪不是最短」。`,
    });
  }

  const targets = [0.618, 1, 1.618].map((ratio) => ({
    ratio,
    price: up ? w4.price + len3 * ratio : w4.price - len3 * ratio,
    label: `5浪 ${ratio}×3浪`,
  }));

  return {
    id: `${layer}:${w1.time}:${w5.time}`,
    layer,
    layerTitle: LAYER_TITLE[layer],
    direction: up ? 'up' : 'down',
    pivots: seq,
    violations,
    invalidationPrice: w1.price,
    invalidationNote: up
      ? '4浪跌破 I 的终点，这组上升推动失效'
      : '4浪升破 I 的终点，这组下降推动失效',
    targets,
  };
}

function formatNum(value: number): string {
  if (Math.abs(value) >= 1000) return value.toFixed(1);
  if (Math.abs(value) >= 1) return value.toFixed(2);
  return value.toPrecision(4);
}

function collectLabelCounts(drawings: ChartDrawing[]): ImpulseCount[] {
  const buckets: Record<'primary' | 'intermediate' | 'minor', WavePivot[]> = {
    primary: [],
    intermediate: [],
    minor: [],
  };

  for (const drawing of drawings) {
    if (drawing.tool_type !== 'wave_label' || drawing.visible === false || drawing.points.length === 0) continue;
    const clean = cleanLabel(drawing.label_text);
    const layer = layerOf(drawing, clean);
    if (!layer) continue;
    if (!IMPULSE_NAMES[layer].includes(clean)) continue;
    buckets[layer].push({
      id: drawing.id,
      label: clean,
      time: drawing.points[0].time,
      price: drawing.points[0].price,
    });
  }

  const counts: ImpulseCount[] = [];
  (Object.keys(buckets) as Array<'primary' | 'intermediate' | 'minor'>).forEach((layer) => {
    const names = IMPULSE_NAMES[layer];
    const pivots = buckets[layer].slice().sort((a, b) => a.time - b.time);
    const slot: Array<WavePivot | null> = [null, null, null, null, null];
    for (const pivot of pivots) {
      const index = names.indexOf(pivot.label);
      if (index < 0) continue;
      slot[index] = pivot;
      for (let later = index + 1; later < slot.length; later += 1) slot[later] = null;
      if (index === 4 && slot.every((item): item is WavePivot => item !== null)) {
        const ordered = slot.every((item, i) => i === 0 || item.time > slot[i - 1]!.time);
        if (ordered) counts.push(evaluateFive(slot as WavePivot[], layer));
      }
    }
  });
  return counts;
}

function collectPolylineCounts(drawings: ChartDrawing[]): ImpulseCount[] {
  const counts: ImpulseCount[] = [];
  for (const drawing of drawings) {
    if (drawing.tool_type !== 'ew_impulse' || drawing.visible === false || drawing.points.length < 6) continue;
    const [origin, w1, w2, w3, w4, w5] = drawing.points;
    const up = w1.price >= origin.price;
    const pivots: WavePivot[] = [w1, w2, w3, w4, w5].map((point, index) => ({
      id: drawing.id,
      label: String(index + 1),
      time: point.time,
      price: point.price,
    }));
    const base = evaluateFive(pivots, 'minor');
    const violations = base.violations.filter((item) => item.rule !== '3浪短于5浪');
    const len1 = Math.abs(w1.price - origin.price);
    const len3 = Math.abs(w3.price - w2.price);
    const len5 = Math.abs(w5.price - w4.price);
    if (len3 + 1e-8 < len1 && len3 + 1e-8 < len5) {
      violations.unshift({
        severity: 'hard',
        rule: '3浪是最短的',
        detail: `1浪 ${formatNum(len1)}，3浪 ${formatNum(len3)}，5浪 ${formatNum(len5)}。3浪不能是三者里最短的。`,
      });
    }
    if (up && w2.price <= origin.price) {
      violations.unshift({
        severity: 'hard',
        rule: '2浪回撤超过100%',
        detail: `II ${formatNum(w2.price)} 跌破了推动起点 ${formatNum(origin.price)}。`,
      });
    }
    if (!up && w2.price >= origin.price) {
      violations.unshift({
        severity: 'hard',
        rule: '2浪回撤超过100%',
        detail: `II ${formatNum(w2.price)} 升破了推动起点 ${formatNum(origin.price)}。`,
      });
    }
    counts.push({
      ...base,
      id: `ew:${drawing.id}`,
      layerTitle: '脉冲工具',
      violations,
      invalidationPrice: origin.price,
      invalidationNote: '价格回到推动起点，这组脉冲失效',
    });
  }
  return counts;
}

export function analyzeImpulseCounts(drawings: ChartDrawing[]): ImpulseCount[] {
  const main = drawings.filter(
    (drawing) => drawing.tool_type !== 'wave_label' || scenarioOf(drawing) === 'main'
  );
  const alt = drawings.filter(
    (drawing) => drawing.tool_type === 'wave_label' && scenarioOf(drawing) === 'alt'
  );
  return [
    ...collectLabelCounts(main),
    ...collectPolylineCounts(main),
    ...collectLabelCounts(alt),
  ];
}

export function scenarioOf(drawing: ChartDrawing): 'main' | 'alt' {
  return drawing.scenario === 'alt' ? 'alt' : 'main';
}
