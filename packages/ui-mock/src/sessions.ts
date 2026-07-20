/** A single pre-seeded exchange line for a named conversation. */
export type ConversationSeedMessage = { role: "user" | "agent"; text: string };

export type ConversationItem = {
  id: string;
  icon: string;
  title: string;
  /**
   * Pre-seeded transcript so a named conversation opens with content that
   * matches its title instead of the empty-state placeholder. Used as the
   * last-resort fallback when neither a local snapshot nor gateway-persisted
   * history exists for the conversation id.
   */
  seed?: ConversationSeedMessage[];
};

export type ConversationGroup = {
  title: string;
  items: ConversationItem[];
};

export const conversationGroups: ConversationGroup[] = [
  {
    title: "今天",
    items: [
      {
        id: "c1",
        icon: "📊",
        title: "本月销售复盘 · 华东大区",
        seed: [
          { role: "user", text: "帮我复盘一下本月华东大区的销售情况" },
          {
            role: "agent",
            text: "华东大区本月 GMV ¥2,480 万，环比 +12.4%，达成月度目标的 103%。上海、杭州两地贡献了 61% 的增量，苏州仓储时效下滑拖累了退货率。要看城市明细还是品类拆分？",
          },
        ],
      },
      {
        id: "c2",
        icon: "🌤",
        title: "明天上海出差穿什么",
        seed: [
          { role: "user", text: "明天去上海出差，穿什么合适？" },
          {
            role: "agent",
            text: "上海明天多云转小雨，12–18°C，东北风 3 级。建议薄毛衣 + 风衣，带把折叠伞；早晚偏凉，加一条围巾更稳妥。",
          },
        ],
      },
      {
        id: "c3",
        icon: "✅",
        title: "我的待审批 (3)",
        seed: [
          { role: "user", text: "我现在有哪些待审批事项？" },
          {
            role: "agent",
            text: "你有 3 项待审批：1) 华东大区 Q3 营销预算 ¥180 万；2) sales.metric-card@1.0.3 组件上线申请；3) 供应商「顺捷物流」续约。按截止时间最近的排在最前，需要我展开哪一项？",
          },
        ],
      },
    ],
  },
  {
    title: "昨天",
    items: [
      {
        id: "c4",
        icon: "📈",
        title: "GMV 大盘看板",
        seed: [
          { role: "user", text: "拉一下今天的 GMV 大盘" },
          {
            role: "agent",
            text: "今日实时 GMV ¥5,120 万，同比 +18.6%，订单量 12.4 万单，客单价 ¥413。华东、华南双区领跑；直播渠道占比升至 27%。要不要看分钟级趋势曲线？",
          },
        ],
      },
      {
        id: "c5",
        icon: "🧾",
        title: "Q2 财务日报",
        seed: [
          { role: "user", text: "生成 Q2 财务日报摘要" },
          {
            role: "agent",
            text: "Q2 累计营收 ¥3.82 亿，毛利率 41.2%（环比 +0.8pp），经营性现金流 ¥6,700 万。应收账款周转天数从 52 天降到 47 天。异常项：市场费用超预算 6%，已标注待复核。",
          },
        ],
      },
      {
        id: "c6",
        icon: "🚚",
        title: "物流异常订单排查",
        seed: [
          { role: "user", text: "最近有哪些物流异常订单？" },
          {
            role: "agent",
            text: "过去 24 小时共 37 单物流异常，集中在苏州仓（19 单，多为超时未揽收）。其中 4 单已超 48 小时，建议优先介入。要按仓库还是按异常类型下钻？",
          },
        ],
      },
    ],
  },
  {
    title: "上周",
    items: [
      {
        id: "c7",
        icon: "📋",
        title: "组件审核清单",
        seed: [
          { role: "user", text: "还有哪些组件在等审核？" },
          {
            role: "agent",
            text: "当前审核队列 3 个：fin.recon-card@0.9.1（待审 4h）、logi.tracking-card@1.1.0（灰度中，错误率 0.34% 触发告警）、crm.customer-card@1.0.0（复审）。建议先处理灰度告警的那个。",
          },
        ],
      },
      {
        id: "c8",
        icon: "🧪",
        title: "灰度发布回滚方案",
        seed: [
          { role: "user", text: "logi.tracking-card 灰度出问题了，回滚方案是什么？" },
          {
            role: "agent",
            text: "建议三步：1) 将 logi.tracking-card 流量从 20% 降到 0，回落到 1.0.0 稳定版；2) 保留 1.1.0 的 canary 环境用于复现；3) 通知订阅该组件的 6 个模板方灰度暂停。要我生成回滚工单吗？",
          },
        ],
      },
    ],
  },
];

export type SessionMetric = {
  sessionId: string;
  turnId: number;
  traceId: string;
  events: number;
  errors: number;
  p95RenderMs: number;
};

export const sessions: SessionMetric[] = [
  {
    sessionId: "sess-a1b2",
    turnId: 12,
    traceId: "tr-7f3e2a",
    events: 48,
    errors: 0,
    p95RenderMs: 98,
  },
];
