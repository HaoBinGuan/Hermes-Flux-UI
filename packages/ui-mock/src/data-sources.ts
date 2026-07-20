/**
 * Mock data-source catalog used by the low-code Studio (studio-biz).
 *
 * A real deployment would resolve these from the Component Registry or a
 * per-tenant data-source service; the shape here is intentionally close to
 * what the eventual API is going to return so callers do not need to change
 * when we swap the source.
 */

export interface MockDataSource {
  id: string;
  name: string;
  system: string;
  query: string;
  refresh: string;
  scope: string;
  status: 'authorized' | 'pending' | 'restricted';
}

export const dataSources: MockDataSource[] = [
  {
    id: 'ds_sales_east',
    name: '华东大区 · 销售月报',
    system: '京东零售',
    query: 'sales_query.fetchRegionMetrics',
    refresh: '每 15 分钟',
    scope: 'region=east',
    status: 'authorized',
  },
  {
    id: 'ds_sales_south',
    name: '华南大区 · 销售月报',
    system: '京东零售',
    query: 'sales_query.fetchRegionMetrics',
    refresh: '每 30 分钟',
    scope: 'region=south',
    status: 'authorized',
  },
  {
    id: 'ds_orders_realtime',
    name: '订单明细 · 实时流',
    system: '订单中台',
    query: 'orders.stream',
    refresh: '实时',
    scope: 'store=all',
    status: 'authorized',
  },
  {
    id: 'ds_trend_daily',
    name: '销售趋势 · 每日',
    system: 'BI 数据平台',
    query: 'sales_query.dailyTrend',
    refresh: '每 6 小时',
    scope: 'window=30d',
    status: 'authorized',
  },
  {
    id: 'ds_marketing_campaign',
    name: '营销活动 · A/B 分组',
    system: '营销中台',
    query: 'marketing.campaignSplit',
    refresh: '每小时',
    scope: 'campaign=618',
    status: 'pending',
  },
];

export function findDataSource(id: string): MockDataSource | undefined {
  return dataSources.find((d) => d.id === id);
}
