export type MarketplaceItem = {
  id: string;
  name: string;
  type: "component" | "plugin" | "template" | "tool";
  author: string;
  installs: number;
  rating: number;
  featured?: boolean;
  tags?: string[];
  description?: string;
  /** ISO string · used by Marketplace "最新" sort */
  publishedAt?: string;
};

export const marketplaceItems: MarketplaceItem[] = [
  {
    id: "sales.metric-card",
    name: "Metric Card",
    type: "component",
    author: "京东零售 · 销售域",
    installs: 8420,
    rating: 4.9,
    featured: true,
    tags: ["销售", "看板", "指标"],
    description: "三指标 + 趋势复合卡，支持 delta / trend / drilldown。",
    publishedAt: "2026-07-14",
  },
  {
    id: "sales-insight-plugin",
    name: "Sales Insight Plugin",
    type: "plugin",
    author: "Hermes-Flux Team",
    installs: 2100,
    rating: 4.8,
    featured: true,
    tags: ["销售复盘", "GMV看板", "日报"],
    description: "销售洞察插件，覆盖看板 / 明细 / 趋势的端到端场景。",
    publishedAt: "2026-07-16",
  },
  {
    id: "sales.trend-chart",
    name: "Trend Chart",
    type: "component",
    author: "京东零售 · 销售域",
    installs: 5240,
    rating: 4.7,
    tags: ["销售", "趋势", "图表"],
    description: "自适应折线图，支持多序列对比与阈值高亮。",
    publishedAt: "2026-07-02",
  },
  {
    id: "sales.order-list",
    name: "Order List",
    type: "component",
    author: "京东零售 · 销售域",
    installs: 3910,
    rating: 4.6,
    tags: ["订单", "明细", "表格"],
    description: "分页订单表格，支持批量导出与状态筛选。",
    publishedAt: "2026-06-25",
  },
  {
    id: "finance.approval-card",
    name: "Approval Card",
    type: "component",
    author: "财务域",
    installs: 2680,
    rating: 4.5,
    tags: ["审批卡", "日报"],
    description: "审批操作卡片，串联签核与流水查看。",
    publishedAt: "2026-07-10",
  },
  {
    id: "ops.weekly-report",
    name: "Weekly Report Template",
    type: "template",
    author: "Platform Ops",
    installs: 1420,
    rating: 4.4,
    tags: ["日报", "周报"],
    description: "周报模板：预置指标 + 趋势 + 明细三段式布局。",
    publishedAt: "2026-06-18",
  },
  {
    id: "tools.query-runner",
    name: "Query Runner",
    type: "tool",
    author: "Hermes-Flux Team",
    installs: 890,
    rating: 4.3,
    tags: ["工具", "查询"],
    description: "运行时数据查询工具，供 Agent 调用取数。",
    publishedAt: "2026-05-30",
  },
];

export const marketplaceCategories = [
  { id: "all", label: "全部资源" },
  { id: "component", label: "组件" },
  { id: "plugin", label: "插件" },
  { id: "template", label: "模板" },
  { id: "tool", label: "工具" },
];
