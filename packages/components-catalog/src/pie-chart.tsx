import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface PieSlice extends Record<string, unknown> {
  label: string;
  value: number;
  color?: string;
}

export interface PieChartProps extends Record<string, unknown> {
  title?: string;
  slices: PieSlice[];
  variant?: 'pie' | 'donut';
  loading?: boolean;
}

const DEFAULT_COLORS = [
  'var(--flux-color-brand, #E1251B)',
  'var(--flux-color-accent, #FFA69E)',
  'var(--flux-color-warn, #FFD1CC)',
  'var(--flux-color-info, #7FB2FF)',
  'var(--flux-color-success, #63C08B)',
];

/**
 * chart.pie · a bare donut/pie chart. Emits `slice.select` when a slice is
 * clicked so the agent can drill into the selected category.
 */
export const PieChart: FluxReactComponent<PieChartProps> = ({ props, context }) => {
  const { title, slices = [], variant = 'donut', loading } = props;
  if (loading) {
    return (
      <div className="flux-pie-chart flux-pie-chart--loading" data-testid="pie-loading">
        Loading…
      </div>
    );
  }
  if (slices.length === 0) {
    return (
      <div className="flux-pie-chart flux-pie-chart--empty" data-testid="pie-empty">
        暂无分类数据
      </div>
    );
  }
  const total = slices.reduce((s, x) => s + Math.max(0, Number(x.value) || 0), 0) || 1;
  const R = 16;
  const CIRC = 2 * Math.PI * R;
  let offset = 0;
  const inner = variant === 'donut' ? 32 : 0;
  return (
    <div className="flux-pie-chart" data-testid="flux-pie-chart" data-variant={variant}>
      {title ? <div className="flux-pie-chart__title">{title}</div> : null}
      <svg viewBox="0 0 100 100" role="img" aria-label={title ?? 'pie chart'}>
        <g transform="rotate(-90 50 50)">
          {slices.map((s, i) => {
            const frac = Math.max(0, Number(s.value) || 0) / total;
            const len = frac * CIRC;
            const color = s.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length];
            const arc = (
              <circle
                key={s.label}
                r={R}
                cx={50}
                cy={50}
                fill="transparent"
                stroke={color}
                strokeWidth={inner || 32}
                strokeDasharray={`${len.toFixed(3)} ${(CIRC - len).toFixed(3)}`}
                strokeDashoffset={(-offset).toFixed(3)}
                data-testid={`pie-slice-${s.label}`}
                onClick={() => context.emit('slice.select', { label: s.label, value: s.value })}
                style={{ cursor: 'pointer' }}
              />
            );
            offset += len;
            return arc;
          })}
        </g>
      </svg>
      <ul className="flux-pie-chart__legend">
        {slices.map((s, i) => (
          <li key={s.label} data-testid={`pie-legend-${s.label}`}>
            <i
              aria-hidden
              style={{ background: s.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length] }}
            />
            <span>{s.label}</span>
            <b>{((Math.max(0, Number(s.value) || 0) / total) * 100).toFixed(1)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
};

PieChart.displayName = 'PieChart';
