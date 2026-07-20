import { localComponents, type LocalComponentRegistry } from '@hermes-flux/sdk-react';
import { MetricCard } from './metric-card.js';
import { OrderList } from './order-list.js';
import { TrendChart } from './trend-chart.js';

export const SALES_COMPONENTS = {
  'sales.metric-card': MetricCard,
  'sales.order-list': OrderList,
  'sales.trend-chart': TrendChart,
} as const;

/**
 * Register all sales components into a given registry (defaults to the
 * module-global one). Call this once at app boot.
 */
export function registerSalesComponents(target: LocalComponentRegistry = localComponents): void {
  for (const [name, impl] of Object.entries(SALES_COMPONENTS)) {
    target.register(name, impl as unknown as import('@hermes-flux/sdk-react').FluxReactComponent);
  }
}
