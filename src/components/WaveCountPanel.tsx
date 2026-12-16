import { formatPrice } from '../constants/waveSpec';
import type { ChartDrawing, CountScenario } from '../types/chart';
import { analyzeImpulseCounts, scenarioOf, type ImpulseCount } from '../utils/waveRules';

interface WaveCountPanelProps {
  drawings: ChartDrawing[];
  selectedDrawing: ChartDrawing | null;
  countView: 'main' | 'alt' | 'all';
  activeScenario: CountScenario;
  onChangeCountView: (view: 'main' | 'alt' | 'all') => void;
  onChangeActiveScenario: (scenario: CountScenario) => void;
  onSetWaveScenario: (id: string, scenario: CountScenario) => void;
  onPlaceInvalidation: (count: ImpulseCount) => void;
  onPlaceTargets: (count: ImpulseCount) => void;
}

export function WaveCountPanel(props: WaveCountPanelProps) {
  const {
    drawings,
    selectedDrawing,
    countView,
    activeScenario,
    onChangeCountView,
    onChangeActiveScenario,
    onSetWaveScenario,
    onPlaceInvalidation,
    onPlaceTargets,
  } = props;

  const counts = analyzeImpulseCounts(drawings);
  const selectedIsWave = selectedDrawing?.tool_type === 'wave_label';

  return (
    <section className="tv-wave-check">
      <div className="tv-wave-check-head">
        <span>数浪</span>
        <span className="tv-wave-check-hint">同一组浪在所有周期上共用</span>
      </div>

      <div className="tv-scenario-row">
        {(
          [
            ['all', '全部'],
            ['main', '主数'],
            ['alt', '备选'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`tv-scenario-btn ${countView === key ? 'active' : ''}`}
            onClick={() => onChangeCountView(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="tv-scenario-row">
        <button
          type="button"
          className={`tv-scenario-btn ${activeScenario === 'main' ? 'active' : ''}`}
          onClick={() => onChangeActiveScenario('main')}
        >
          新浪标写入主数
        </button>
        <button
          type="button"
          className={`tv-scenario-btn ${activeScenario === 'alt' ? 'active' : ''}`}
          onClick={() => onChangeActiveScenario('alt')}
        >
          新浪标写入备选
        </button>
      </div>

      {selectedIsWave && selectedDrawing && (
        <button
          type="button"
          className="tv-wave-action"
          onClick={() =>
            onSetWaveScenario(
              selectedDrawing.id,
              scenarioOf(selectedDrawing) === 'alt' ? 'main' : 'alt'
            )
          }
        >
          {scenarioOf(selectedDrawing) === 'alt' ? '把选中浪标改回主数' : '把选中浪标改到备选'}
        </button>
      )}

      {counts.length === 0 && (
        <p className="tv-wave-empty">
          标完同一级别的 I–V、 (1)–(5) 或 1–5 后，这里会检查 4 浪是否与 1 浪重叠，并给出失效位和 5 浪目标。
        </p>
      )}

      {counts.map((count) => {
        const hard = count.violations.filter((item) => item.severity === 'hard');
        return (
          <article key={count.id} className="tv-wave-card">
            <div className="tv-wave-card-title">
              {count.layerTitle}
              {count.direction === 'up' ? ' · 上升' : ' · 下降'}
              {hard.length === 0 ? ' · 铁律通过' : ` · ${hard.length} 条铁律未过`}
            </div>
            <div className="tv-wave-card-meta">
              失效 {formatPrice(count.invalidationPrice)} · {count.invalidationNote}
            </div>
            {count.violations.map((item) => (
              <p
                key={`${count.id}:${item.rule}`}
                className={item.severity === 'hard' ? 'tv-wave-bad' : 'tv-wave-warn'}
              >
                {item.rule}：{item.detail}
              </p>
            ))}
            <div className="tv-wave-targets">
              {count.targets.map((target) => (
                <span key={target.ratio}>
                  {target.label} {formatPrice(target.price)}
                </span>
              ))}
            </div>
            <div className="tv-scenario-row">
              <button type="button" className="tv-wave-action" onClick={() => onPlaceInvalidation(count)}>
                画出失效位
              </button>
              <button type="button" className="tv-wave-action" onClick={() => onPlaceTargets(count)}>
                画出 5 浪目标
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
