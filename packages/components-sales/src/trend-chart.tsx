import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface TrendPoint {
  x: string;
  y: number;
}
export interface TrendChartProps extends Record<string, unknown> {
  title: string;
  points: TrendPoint[];
  height?: number;
  loading?: boolean;
}

/**
 * Minimalist SVG line chart. No d3 dep. Enough for tests + preview.
 */
export const TrendChart: FluxReactComponent<TrendChartProps> = ({ props, context }) => {
  const { title, points = [], height = 120, loading } = props;

  if (loading) {
    return (
      <div className="flux-trend-chart flux-trend-chart--loading" data-testid="trend-loading">
        Loading chart…
      </div>
    );
  }

  if (points.length === 0) {
    return (
      <div className="flux-trend-chart flux-trend-chart--empty" data-testid="trend-empty">
        暂无趋势数据
      </div>
    );
  }

  const width = Math.max(160, points.length * 32);
  const values = points.map((p) => p.y);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = points.length === 1 ? width : width / (points.length - 1);

  const path = points
    .map((p, i) => {
      const x = i * step;
      const y = height - ((p.y - min) / range) * height;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
  const areaPath = `${path} L${width.toFixed(2)},${height} L0,${height} Z`;

  return (
    <div className="flux-trend-chart" data-testid={`trend-${title}`}>
      <div className="flux-trend-chart__title">{title}</div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        preserveAspectRatio="none"
        onClick={() => context.emit('trend.select', { title })}
        role="img"
        aria-label={title}
      >
        <path d={areaPath} className="flux-trend-chart__area" fill="var(--jd-red-ghost, rgba(231,0,18,.1))" />
        <path
          d={path}
          className="flux-trend-chart__line"
          fill="none"
          stroke="var(--jd-red, #e70012)"
          strokeWidth={2}
        />
      </svg>
    </div>
  );
};

TrendChart.displayName = 'TrendChart';
