import { X } from 'lucide-react';

export interface ChartAppearanceSettings {
  showGrid: boolean;
  showWatermark: boolean;
  showBuySell: boolean;
  showCountdown: boolean;
  upColor: string;
  downColor: string;
}

export const DEFAULT_APPEARANCE: ChartAppearanceSettings = {
  showGrid: true,
  showWatermark: false,
  showBuySell: false,
  showCountdown: true,
  upColor: '#089981',
  downColor: '#F23645',
};

interface ChartSettingsModalProps {
  settings: ChartAppearanceSettings;
  onChange: (next: ChartAppearanceSettings) => void;
  onClose: () => void;
}

const COLOR_PRESETS = [
  { name: 'TradingView 原生青红', up: '#089981', down: '#F23645' },
  { name: '经典绿红', up: '#26A69A', down: '#EF5350' },
  { name: '高对比波浪配色', up: '#15803D', down: '#DC2626' },
];

export function ChartSettingsModal({ settings, onChange, onClose }: ChartSettingsModalProps) {
  return (
    <div className="tv-modal-backdrop" onMouseDown={onClose}>
      <div
        className="tv-modal"
        role="dialog"
        aria-label="图表设置"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="tv-modal-header">
          <span>图表设置</span>
          <button type="button" className="tv-modal-close" onClick={onClose} aria-label="关闭">
            <X size={16} strokeWidth={1.6} />
          </button>
        </div>

        <div className="tv-modal-body">
          <div className="tv-setting-group">
            <div className="tv-setting-group-title">画布与显示</div>

            <label className="tv-setting-row">
              <span>显示背景网格线</span>
              <input
                type="checkbox"
                checked={settings.showGrid}
                onChange={(e) => onChange({ ...settings, showGrid: e.target.checked })}
              />
            </label>

            <label className="tv-setting-row">
              <span>显示中央品种水印</span>
              <input
                type="checkbox"
                checked={settings.showWatermark}
                onChange={(e) => onChange({ ...settings, showWatermark: e.target.checked })}
              />
            </label>

            <label className="tv-setting-row">
              <span>显示左上角买卖报价按钮 (Sell / Buy)</span>
              <input
                type="checkbox"
                checked={settings.showBuySell}
                onChange={(e) => onChange({ ...settings, showBuySell: e.target.checked })}
              />
            </label>

            <label className="tv-setting-row">
              <span>显示 K 线收线倒计时</span>
              <input
                type="checkbox"
                checked={settings.showCountdown}
                onChange={(e) => onChange({ ...settings, showCountdown: e.target.checked })}
              />
            </label>
          </div>

          <div className="tv-setting-group">
            <div className="tv-setting-group-title">K 线涨跌配色</div>
            <div className="tv-preset-list">
              {COLOR_PRESETS.map((p) => {
                const active = settings.upColor === p.up && settings.downColor === p.down;
                return (
                  <button
                    key={p.name}
                    type="button"
                    className={`tv-preset-item ${active ? 'active' : ''}`}
                    onClick={() => onChange({ ...settings, upColor: p.up, downColor: p.down })}
                  >
                    <span className="tv-preset-swatches">
                      <span className="tv-swatch-box" style={{ background: p.up }} />
                      <span className="tv-swatch-box" style={{ background: p.down }} />
                    </span>
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="tv-modal-footer">
          <button
            type="button"
            className="tv-btn-secondary"
            onClick={() => onChange(DEFAULT_APPEARANCE)}
          >
            恢复默认
          </button>
          <button type="button" className="tv-btn-primary" onClick={onClose}>
            确认
          </button>
        </div>
      </div>
    </div>
  );
}
