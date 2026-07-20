const MONTHLY_KPIS: Array<Record<string, unknown>> = [
  { title: '本月销售额', value: '¥ 1.28M', unit: '', delta: 18.2, trend: 'up' },
  { title: '订单数', value: '24,180', unit: '', delta: 12.4, trend: 'up' },
  { title: '客单价', value: '¥ 528', unit: '', delta: 5.2, trend: 'up' },
  { title: '复购率', value: '32.6%', unit: '', delta: 1.8, trend: 'up' },
];

/** Sensible default props per component ref (used when dragging onto the canvas). */
export function defaultsFor(ref: string, variant = 0): Record<string, unknown> {
  switch (ref) {
    case 'sales.metric-card':
      return { ...(MONTHLY_KPIS[variant % MONTHLY_KPIS.length] ?? MONTHLY_KPIS[0]) };
    case 'sales.order-list':
      {
        const orders = [
          { id: 'ORD-A01', customer: '王五', amount: 299, status: 'paid', createdAt: '2026-07-17T09:00:00.000Z' },
          { id: 'ORD-A02', customer: '赵六', amount: 899, status: 'pending', createdAt: '2026-07-17T10:30:00.000Z' },
        ];
        return {
          rows: orders,
          orders,
          totalCount: 2,
        };
      }
    case 'sales.trend-chart':
      return {
        title: '近 30 日销售趋势',
        points: [
          { x: '6/1', y: 31 },
          { x: '6/3', y: 38 },
          { x: '6/5', y: 36 },
          { x: '6/7', y: 52 },
          { x: '6/9', y: 50 },
          { x: '6/11', y: 66 },
          { x: '6/13', y: 61 },
          { x: '6/15', y: 75 },
          { x: '6/17', y: 72 },
          { x: '6/19', y: 82 },
          { x: '6/22', y: 79 },
          { x: '6/25', y: 88 },
          { x: '6/30', y: 94 },
        ],
      };
    case 'chart.pie':
      return {
        title: '品类占比',
        variant: 'donut',
        slices: [
          { label: '生鲜', value: 42 },
          { label: '日用', value: 26 },
          { label: '数码', value: 18 },
          { label: '服饰', value: 14 },
        ],
      };
    case 'chart.heatmap':
      return {
        title: '门店 × 品类 · 销售热度',
        rows: ['徐汇', '西湖', '鼓楼'],
        cols: ['生鲜', '日用', '数码', '服饰'],
        cells: [
          { row: '徐汇', col: '生鲜', value: 82 },
          { row: '徐汇', col: '日用', value: 61 },
          { row: '徐汇', col: '数码', value: 44 },
          { row: '徐汇', col: '服饰', value: 30 },
          { row: '西湖', col: '生鲜', value: 74 },
          { row: '西湖', col: '日用', value: 55 },
          { row: '西湖', col: '数码', value: 66 },
          { row: '西湖', col: '服饰', value: 22 },
          { row: '鼓楼', col: '生鲜', value: 51 },
          { row: '鼓楼', col: '日用', value: 39 },
          { row: '鼓楼', col: '数码', value: 28 },
          { row: '鼓楼', col: '服饰', value: 47 },
        ],
      };
    case 'flow.approval-form':
      return {
        title: '差旅报销审批',
        applicant: '张三 · 华东大区',
        amount: 4820,
        status: 'pending',
        allowComment: true,
        fields: [
          { key: 'trip', label: '出差事由', value: '客户拜访 · 上海徐汇' },
          { key: 'date', label: '出差时间', value: '2026-07-14 ~ 2026-07-16' },
        ],
      };
    case 'fin.expense-form':
      return {
        title: '差旅报销',
        currency: '¥',
        submitLabel: '提交报销',
        lines: [
          { id: 'exp-1', category: '交通', amount: 820, note: '高铁往返' },
          { id: 'exp-2', category: '住宿', amount: 1680, note: '2 晚' },
          { id: 'exp-3', category: '餐饮', amount: 320 },
        ],
      };
    case 'flow.task-card':
      return {
        title: '完成 Q3 客户走访',
        assignee: '李四',
        dueDate: '2026-07-28',
        priority: 'high',
        status: 'doing',
        progress: 40,
      };
    case 'flow.release-card':
      return {
        title: 'Web 前端 v2.4.0',
        version: 'v2.4.0',
        env: 'canary',
        status: 'in-progress',
        progress: 35,
        changelog: ['新增审批表单卡片', '订单列表下钻优化', '热力图组件登记'],
      };
    case 'crm.customer-card':
      return {
        name: '王五 · 上海徐汇店',
        region: '华东 · 上海',
        tier: 'gold',
        lifetime: 268400,
        lastOrderAt: '2026-07-17',
        tags: ['高价值', 'VIP', '本周活跃'],
      };
    default:
      return {};
  }
}
