import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface MetricCardProps extends Record<string, unknown> {
  title: string;
  value: number | string;
  unit?: string;
  delta?: number;
  trend?: 'up' | 'down' | 'flat';
  loading?: boolean;
}

/**
 * MetricCard · single KPI tile.
 * Colors come from design tokens (--flux-color-*) - no hex literals here.
 */
export const MetricCard: FluxReactComponent<MetricCardProps> = ({ props, context }) => {
  const { title, value, unit, delta, trend, loading } = props;
  const dir = trend ?? (typeof delta === 'number' ? (delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat') : 'flat');
  const trendClass = `flux-trend-${dir}`;

  const onDrilldown = (): void => context.emit('drilldown', { metric: title });

  if (loading) {
    return (
      <div className="flux-metric-card flux-metric-card--loading" data-testid={`metric-${title}`}>
        <div className="flux-skeleton" style={{ height: 12, width: 96 }} />
        <div className="flux-skeleton" style={{ height: 28, width: 128, marginTop: 8 }} />
      </div>
    );
  }

  return (
    <button
      type="button"
      className="flux-metric-card"
      onClick={onDrilldown}
      data-testid={`metric-${title}`}
      data-trend={dir}
    >
      <div className="flux-metric-card__title">{title}</div>
      <div className="flux-metric-card__value">
        {value}
        {unit ? <span className="flux-metric-card__unit"> {unit}</span> : null}
      </div>
      {typeof delta === 'number' ? (
        <div className={`flux-metric-card__delta ${trendClass}`} data-testid={`delta-${title}`} data-trend={dir}>
          {delta > 0 ? '+' : ''}
          {delta}%
        </div>
      ) : null}
      <div className="flux-metric-card__bar" aria-hidden>
        <span />
      </div>
    </button>
  );
};

MetricCard.displayName = 'MetricCard';
