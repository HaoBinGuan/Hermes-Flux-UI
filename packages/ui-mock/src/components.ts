export type ComponentManifest = {
  id: string;
  name: string;
  version: string;
  resolvedVersion: string;
  category: string;
  status: "published" | "reviewing" | "draft";
  description: string;
  propsSchema: Record<string, unknown>;
  builderConfig: Array<{
    key: string;
    label: string;
    control: "text" | "number" | "select" | "percent";
    options?: string[];
  }>;
  permissions: string[];
};

export const components: ComponentManifest[] = [
  {
    id: "sales.metric-card",
    name: "Metric Card",
    version: "^1.0.0",
    resolvedVersion: "1.0.3",
    category: "sales",
    status: "published",
    description: "三指标 + 趋势图复合卡片",
    propsSchema: {
      type: "object",
      required: ["title", "value"],
      properties: {
        title: { type: "string", title: "标题" },
        value: { type: "number", title: "数值" },
        unit: { type: "string", title: "单位" },
        delta: { type: "number", title: "变化率" },
        trend: { type: "string", enum: ["up", "down", "flat"] },
      },
    },
    builderConfig: [
      { key: "title", label: "标题", control: "text" },
      { key: "value", label: "数值", control: "number" },
      { key: "unit", label: "单位", control: "text" },
      { key: "trend", label: "趋势", control: "select", options: ["up", "down", "flat"] },
      { key: "delta", label: "变化率", control: "percent" },
    ],
    permissions: ["runtime.query:sales.summary", "action.emit:drilldown"],
  },
  {
    id: "sales.order-list",
    name: "Order List",
    version: "^1.0.0",
    resolvedVersion: "1.0.1",
    category: "sales",
    status: "published",
    description: "订单列表表格卡片",
    propsSchema: {
      type: "object",
      required: ["orders"],
      properties: {
        orders: { type: "array", title: "订单列表" },
        totalCount: { type: "number", title: "总数" },
      },
    },
    builderConfig: [
      { key: "totalCount", label: "总数", control: "number" },
    ],
    permissions: ["runtime.query:sales.orders"],
  },
  {
    id: "sales.trend-chart",
    name: "Trend Chart",
    version: "^1.0.0",
    resolvedVersion: "1.0.2",
    category: "sales",
    status: "reviewing",
    description: "销售趋势折线图",
    propsSchema: {
      type: "object",
      required: ["title", "points"],
      properties: {
        title: { type: "string", title: "标题" },
        points: { type: "array", title: "趋势点位" },
      },
    },
    builderConfig: [
      { key: "title", label: "标题", control: "text" },
    ],
    permissions: ["runtime.query:sales.trend"],
  },
];
