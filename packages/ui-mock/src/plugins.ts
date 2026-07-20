export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  status: "published" | "reviewing";
  cards: string[];
  tools: string[];
  permissions: string[];
};

export const plugins: PluginManifest[] = [
  {
    id: "sales-insight-plugin",
    name: "Sales Insight Plugin",
    version: "2.1.0",
    status: "published",
    cards: ["sales.metric-card", "sales.trend-chart"],
    tools: ["sales_query.fetchRegionMetrics", "sales_query.exportReport"],
    permissions: ["sales:read", "tenant:metrics"],
  },
];
