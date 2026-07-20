export type BuilderControl = 'text' | 'number' | 'select' | 'percent';

export interface BuilderField {
  key: string;
  label: string;
  control: BuilderControl;
  options?: string[];
}

export interface SalesComponentManifest {
  id: string;
  title: string;
  icon: string;
  versionRange: string;
  source: 'PUBLISHED' | 'DEV OVERRIDE';
  builderConfig: BuilderField[];
  dataBindingSchema: {
    query: string;
    refresh: string;
  };
  permissions: string[];
  layoutConstraints: {
    minW: number;
    maxW: number;
    minH: number;
    maxH: number;
  };
}

export const SALES_COMPONENT_MANIFESTS: Record<string, SalesComponentManifest> = {
  'sales.metric-card': {
    id: 'sales.metric-card',
    title: '指标卡',
    icon: 'KPI',
    versionRange: '^1.0.0',
    source: 'PUBLISHED',
    builderConfig: [
      { key: 'title', label: '标题', control: 'text' },
      { key: 'value', label: '数值', control: 'number' },
      { key: 'unit', label: '单位', control: 'text' },
      { key: 'trend', label: '趋势', control: 'select', options: ['up', 'down', 'flat'] },
      { key: 'delta', label: '变化率', control: 'percent' },
    ],
    dataBindingSchema: {
      query: 'sales.summary',
      refresh: 'turn',
    },
    permissions: ['runtime.query:sales.summary', 'action.emit:drilldown'],
    layoutConstraints: { minW: 2, maxW: 6, minH: 2, maxH: 4 },
  },
  'sales.order-list': {
    id: 'sales.order-list',
    title: '订单列表',
    icon: '表',
    versionRange: '^1.0.0',
    source: 'PUBLISHED',
    builderConfig: [
      { key: 'totalCount', label: '总数', control: 'number' },
    ],
    dataBindingSchema: {
      query: 'sales.orders',
      refresh: 'manual',
    },
    permissions: ['runtime.query:sales.orders', 'action.emit:order.select'],
    layoutConstraints: { minW: 4, maxW: 12, minH: 3, maxH: 8 },
  },
  'sales.trend-chart': {
    id: 'sales.trend-chart',
    title: '趋势图',
    icon: '图',
    versionRange: '^1.0.0',
    source: 'DEV OVERRIDE',
    builderConfig: [
      { key: 'title', label: '图表标题', control: 'text' },
    ],
    dataBindingSchema: {
      query: 'sales.trend',
      refresh: 'turn',
    },
    permissions: ['runtime.query:sales.trend'],
    layoutConstraints: { minW: 4, maxW: 12, minH: 3, maxH: 6 },
  },
};
