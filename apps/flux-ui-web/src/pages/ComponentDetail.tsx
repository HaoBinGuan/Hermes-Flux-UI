import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FluxUIProvider, FluxUIRenderer, LocalComponentRegistry } from '@hermes-flux/sdk-react';
import { CardTree, EventDispatcher } from '@hermes-flux/sdk-runtime';
import { registerSalesComponents } from '@hermes-flux/components-sales';
import type { StreamEvent } from '@hermes-flux/protocol';
import './v07.css';

const AVAILABLE_VERSIONS = ['1.0.3', '1.0.2', '1.0.1', '1.0.0'] as const;
const INSTALLED_STORAGE_KEY = 'flux-studio-installed';
const COMMENTS_STORAGE_KEY = 'flux-component-comments';

type InstalledEntry = { id: string; version: string; ts: string };
type CommentEntry = { u: string; t: string; c: string };

const SEED_COMMENTS: CommentEntry[] = [
  { u: '王芳 · 华东销售', t: '2026-06-19', c: '希望能在 props 里加一个 target，直接对比目标线。' },
  { u: '李强 · 华南销售', t: '2026-06-25', c: '导出 CSV 太长；能否加 filter。' },
  { u: '赵敏 · 支持', t: '2026-07-02', c: '状态颜色已经和最新 accent-warn 对齐了，感谢。' },
];

function readComments(componentId: string): CommentEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(COMMENTS_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, CommentEntry[]>) : {};
    return all[componentId] ?? [];
  } catch {
    return [];
  }
}

function writeComments(componentId: string, list: CommentEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(COMMENTS_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, CommentEntry[]>) : {};
    all[componentId] = list;
    window.localStorage.setItem(COMMENTS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* ignore quota errors */
  }
}

function readInstalled(): InstalledEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INSTALLED_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as InstalledEntry[]) : [];
  } catch {
    return [];
  }
}

function writeInstalled(list: InstalledEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* ignore quota errors */
  }
}

const EXAMPLE_PROPS: Record<string, string> = {
  '示例 1': JSON.stringify(
    { title: '本周销售额', value: '¥ 820K', delta: 8.4, trend: 'up' },
    null,
    2,
  ),
  '示例 2': JSON.stringify(
    { title: '本月销售额 · 华东', value: '¥ 1.28M', delta: 18.2, trend: 'up' },
    null,
    2,
  ),
  '示例 3': JSON.stringify(
    { title: '客单价', value: '¥ 297.6', delta: -3.1, trend: 'down' },
    null,
    2,
  ),
};

/**
 * Per-version prop overrides. Newer versions add fields (target, notes),
 * older versions keep the minimal contract. This lets the version dropdown
 * meaningfully re-drive the Playground.
 */
const VERSION_EXAMPLES: Record<string, Record<string, string>> = {
  '1.0.3': {
    '示例 1': JSON.stringify(
      { title: '本周销售额', value: '¥ 820K', delta: 8.4, trend: 'up', target: '¥ 1M' },
      null,
      2,
    ),
    '示例 2': JSON.stringify(
      { title: '本月销售额 · 华东', value: '¥ 1.28M', delta: 18.2, trend: 'up', target: '¥ 1.5M' },
      null,
      2,
    ),
    '示例 3': JSON.stringify(
      { title: '客单价', value: '¥ 297.6', delta: -3.1, trend: 'down', target: '¥ 310' },
      null,
      2,
    ),
  },
  '1.0.2': {
    '示例 1': JSON.stringify({ title: '本周销售额', value: '¥ 820K', delta: 8.4, trend: 'up' }, null, 2),
    '示例 2': JSON.stringify({ title: '本月销售额 · 华东', value: '¥ 1.28M', delta: 18.2, trend: 'up' }, null, 2),
    '示例 3': JSON.stringify({ title: '客单价', value: '¥ 297.6', delta: -3.1, trend: 'down' }, null, 2),
  },
  '1.0.1': {
    '示例 1': JSON.stringify({ title: '本周销售额', value: '¥ 820K', delta: 8.4 }, null, 2),
    '示例 2': JSON.stringify({ title: '本月销售额', value: '¥ 1.28M', delta: 18.2 }, null, 2),
    '示例 3': JSON.stringify({ title: '客单价', value: '¥ 297.6', delta: -3.1 }, null, 2),
  },
  '1.0.0': {
    '示例 1': JSON.stringify({ title: '本周销售额', value: '¥ 820K' }, null, 2),
    '示例 2': JSON.stringify({ title: '本月销售额', value: '¥ 1.28M' }, null, 2),
    '示例 3': JSON.stringify({ title: '客单价', value: '¥ 297.6' }, null, 2),
  },
};

function examplesForVersion(version: string): Record<string, string> {
  return VERSION_EXAMPLES[version] ?? EXAMPLE_PROPS;
}

function usePlaygroundRuntime(): {
  tree: CardTree;
  dispatcher: EventDispatcher;
  components: LocalComponentRegistry;
  render: (props: Record<string, unknown>) => void;
} {
  const registryRef = useRef<LocalComponentRegistry>();
  const treeRef = useRef<CardTree>();
  const dispatcherRef = useRef<EventDispatcher>();
  const seqRef = useRef(0);

  if (!registryRef.current) {
    registryRef.current = new LocalComponentRegistry();
    registerSalesComponents(registryRef.current);
  }
  if (!treeRef.current) treeRef.current = new CardTree();
  if (!dispatcherRef.current) {
    dispatcherRef.current = new EventDispatcher(treeRef.current);
  }

  const render = (props: Record<string, unknown>): void => {
    treeRef.current!.clear();
    const now = new Date().toISOString();
    dispatcherRef.current!.dispatch({
      kind: 'ui.start',
      seq: seqRef.current++,
      ts: now,
      id: 'playground_card',
      component: 'sales.metric-card@^1.0.0',
      props,
    } as unknown as StreamEvent);
    dispatcherRef.current!.dispatch({
      kind: 'ui.done',
      seq: seqRef.current++,
      ts: now,
      id: 'playground_card',
    } as unknown as StreamEvent);
  };

  return {
    tree: treeRef.current!,
    dispatcher: dispatcherRef.current!,
    components: registryRef.current!,
    render,
  };
}

export function ComponentDetail(): JSX.Element {
  const { componentId: routeId } = useParams<{ componentId: string }>();
  const componentId = routeId ?? 'sales.metric-card';
  const [propsJson, setPropsJson] = useState<string>(EXAMPLE_PROPS['示例 2']!);
  const [example, setExample] = useState<string>('示例 2');
  // Preview viewport controls (桌面 / 平板 / 移动 / 暗色).
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewDark, setPreviewDark] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [version, setVersion] = useState<string>(AVAILABLE_VERSIONS[0]);
  const [installed, setInstalled] = useState<InstalledEntry[]>(() => readInstalled());
  // User-submitted comments (persisted per component). Seed comments are the
  // three hard-coded reviews; user posts prepend on top.
  const [userComments, setUserComments] = useState<CommentEntry[]>(() => readComments(componentId));
  const [commentDraft, setCommentDraft] = useState('');
  // Which of the 8 ComponentDetail tabs is currently open. Playground is the
  // rich interactive default; the remaining seven tabs render manifest /
  // schema / example content so those labels aren't purely decorative.
  const [activeTab, setActiveTab] = useState<
    'playground' | 'props' | 'events' | 'binding' | 'versions' | 'examples' | 'comments' | 'deps'
  >('playground');
  const runtime = usePlaygroundRuntime();

  const versionExamples = useMemo(() => examplesForVersion(version), [version]);

  const handleVersionChange = (next: string): void => {
    setVersion(next);
    // Rebase the playground to the equivalent example under the new version.
    const rebased = examplesForVersion(next);
    const nextValue = rebased[example] ?? Object.values(rebased)[0]!;
    setPropsJson(nextValue);
    flashToast(`已切换到 v${next}`);
  };

  const parsedProps = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(propsJson) as Record<string, unknown> };
    } catch (err) {
      return { ok: false as const, message: (err as Error).message };
    }
  }, [propsJson]);

  useEffect(() => {
    if (parsedProps.ok) runtime.render(parsedProps.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsJson]);

  useEffect(() => {
    setUserComments(readComments(componentId));
  }, [componentId]);

  const flashToast = (msg: string): void => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const handleSubmitComment = (): void => {
    const text = commentDraft.trim();
    if (!text) {
      flashToast('评论内容不能为空');
      return;
    }
    const entry: CommentEntry = {
      u: '我 · 当前工作区',
      t: new Date().toISOString().slice(0, 10),
      c: text,
    };
    const next = [entry, ...userComments];
    writeComments(componentId, next);
    setUserComments(next);
    setCommentDraft('');
    flashToast('评论已发布');
  };

  const handleCopyDsl = (): void => {
    if (!parsedProps.ok) {
      flashToast('DSL JSON 尚未通过校验');
      return;
    }
    const dsl = {
      id: 'card_playground_1',
      type: 'component',
      component: componentId,
      versionRange: `^${version}`,
      props: parsedProps.value,
    };
    const text = JSON.stringify(dsl, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    flashToast('已复制 DSL 引用到剪贴板');
  };

  const isInstalled = installed.some((e) => e.id === componentId && e.version === version);
  const handleInstall = (): void => {
    const next = installed.filter((e) => e.id !== componentId);
    next.push({ id: componentId, version, ts: new Date().toISOString() });
    writeInstalled(next);
    setInstalled(next);
    flashToast(`已安装 ${componentId}@${version} 到 Studio 组件库`);
  };
  const handleUninstall = (): void => {
    const next = installed.filter((e) => !(e.id === componentId && e.version === version));
    writeInstalled(next);
    setInstalled(next);
    flashToast(`已从 Studio 组件库移除 ${componentId}`);
  };
  const handleAddToChat = (): void => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('flux-chat-suggested');
        const list = raw ? (JSON.parse(raw) as string[]) : [];
        if (!list.includes(componentId)) list.push(componentId);
        window.localStorage.setItem('flux-chat-suggested', JSON.stringify(list));
      } catch {
        /* ignore */
      }
    }
    flashToast(`已加入 Chat 会话推荐 · ${componentId}`);
  };

  return (
    <>
      <nav className="cd-nav">
        <div className="cd-brand"><div className="cd-brand-mark">HF</div>Hermes-Flux UI</div>
        <div className="cd-nav-crumbs"><span>组件市场</span> / <span>销售 / 电商</span> / <b>Metric Card</b></div>
        <div className="cd-nav-right">
          <button type="button" className="btn btn-ghost" onClick={handleCopyDsl}>复制 SDK 引用</button>
          <select
            className="btn btn-ghost"
            data-testid="cd-version-select"
            value={version}
            onChange={(e) => handleVersionChange(e.target.value)}
            aria-label="选择版本"
          >
            {AVAILABLE_VERSIONS.map((v) => (
              <option key={v} value={v}>{`v${v}`}</option>
            ))}
          </select>
          {isInstalled ? (
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="cd-uninstall"
              onClick={handleUninstall}
            >
              已安装 · 移除
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="cd-install"
              onClick={handleInstall}
            >
              安装到 Studio
            </button>
          )}
        </div>
      </nav>

      <div className="cd-wrap">
        <section className="cd-header">
          <div className="title-block">
            <div className="title-thumb">📊</div>
            <div>
              <h1>Metric Card<span className="ver" data-testid="cd-header-version">v{version}{version === AVAILABLE_VERSIONS[0] ? ' · latest' : ''}</span></h1>
              <small>sales.metric-card · @hermes-flux/sales-suite</small>
              <p>通用业务指标卡片。支持数值、同比、趋势迷你线、达成率进度条、点击下钻。京东零售、京喜、京东超市在用。</p>
              <div className="badges">
                <span className="tag tag-red">销售</span>
                <span className="tag tag-red">✓ 官方</span>
                <span className="tag tag-gray">React 18</span>
                <span className="tag tag-gray">Module Federation</span>
                <span className="tag tag-ok">Studio 可用</span>
              </div>
            </div>
          </div>
          <div className="actions-block">
            <div className="action-row">
              {isInstalled ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  data-testid="cd-uninstall-main"
                  onClick={handleUninstall}
                >已安装 · 移除</button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="cd-install-main"
                  onClick={handleInstall}
                >安装到 Studio</button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                data-testid="cd-add-to-chat"
                onClick={handleAddToChat}
              >加入 Chat</button>
            </div>
            <div className="action-row">
              <button type="button" className="btn btn-ghost" onClick={handleCopyDsl}>复制 DSL 引用</button>
            </div>
            <div className="stats-grid">
              <div><div className="lbl">30 日调用</div><div className="val">128K</div></div>
              <div><div className="lbl">评分</div><div className="val cd-red">★ 4.9</div></div>
              <div><div className="lbl">评论数</div><div className="val">168</div></div>
              <div><div className="lbl">依赖模板</div><div className="val">42</div></div>
            </div>
          </div>
        </section>

        <div className="cd-tabs" role="tablist">
          {[
            { id: 'playground', label: '🎮 Playground' },
            { id: 'props', label: 'Props' },
            { id: 'events', label: 'Events' },
            { id: 'binding', label: 'Data Binding' },
            { id: 'versions', label: '版本 & Changelog' },
            { id: 'examples', label: '使用示例' },
            { id: 'comments', label: '评论 (168)' },
            { id: 'deps', label: '依赖与许可' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={activeTab === t.id ? 'on' : ''}
              data-testid={`cd-tab-${t.id}`}
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'playground' ? (
        <section className="cd-play-proto" data-flux-stream data-testid="cd-tabpanel-playground">
          <div className="play-panel">
            <div className="play-head">
              <span>Props Editor · JSON</span>
              <div className="btns">
                {Object.keys(versionExamples).map((label) => (
                  <button
                    key={label}
                    type="button"
                    className={example === label ? 'on' : ''}
                    onClick={() => {
                      setExample(label);
                      setPropsJson(versionExamples[label]!);
                    }}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setExample('示例 2');
                    setPropsJson(versionExamples['示例 2'] ?? Object.values(versionExamples)[0]!);
                  }}
                >
                  重置
                </button>
              </div>
            </div>
            <div className="play-body">
              <textarea
                className="props-editor cd-code"
                data-testid="cd-props-editor"
                value={propsJson}
                onChange={(e) => setPropsJson(e.target.value)}
                rows={14}
                spellCheck={false}
              />
              {!parsedProps.ok ? (
                <div className="cd-json-error" data-testid="cd-json-error">
                  JSON 无法解析：{parsedProps.message}
                </div>
              ) : null}
            </div>
          </div>

          <div className="play-panel">
            <div className="play-head">
              <span>
                预览（真实 FluxUIRenderer）
                <small data-testid="cd-preview-label" style={{ marginLeft: 8, color: '#999' }}>
                  · {previewDevice === 'mobile' ? '移动 390px' : previewDevice === 'tablet' ? '平板 768px' : '桌面'}
                  {previewDark ? ' · 暗色' : ''}
                </small>
              </span>
              <div className="btns">
                <button
                  type="button"
                  data-testid="cd-preview-desktop"
                  className={previewDevice === 'desktop' ? 'on' : ''}
                  onClick={() => setPreviewDevice('desktop')}
                >
                  桌面
                </button>
                <button
                  type="button"
                  data-testid="cd-preview-tablet"
                  className={previewDevice === 'tablet' ? 'on' : ''}
                  onClick={() => setPreviewDevice('tablet')}
                >
                  平板
                </button>
                <button
                  type="button"
                  data-testid="cd-preview-mobile"
                  className={previewDevice === 'mobile' ? 'on' : ''}
                  onClick={() => setPreviewDevice('mobile')}
                >
                  移动
                </button>
                <button
                  type="button"
                  data-testid="cd-preview-dark"
                  className={previewDark ? 'on' : ''}
                  onClick={() => setPreviewDark((v) => !v)}
                >
                  {previewDark ? '亮色' : '暗色'}
                </button>
              </div>
            </div>
            <div
              className="play-body cd-preview-grid"
              data-testid="cd-live-preview"
              data-device={previewDevice}
              data-theme={previewDark ? 'dark' : 'light'}
              style={{
                maxWidth:
                  previewDevice === 'mobile'
                    ? 390
                    : previewDevice === 'tablet'
                      ? 768
                      : undefined,
                margin: previewDevice === 'desktop' ? undefined : '0 auto',
                background: previewDark ? '#111418' : undefined,
                color: previewDark ? '#f5f5f5' : undefined,
                transition: 'max-width 0.2s ease',
              }}
            >
              <FluxUIProvider
                tree={runtime.tree}
                dispatcher={runtime.dispatcher}
                components={runtime.components}
                onAgentEvent={(evt) => {
                  flashToast(`agent.event · ${evt.name}${
                    Object.keys(evt.payload || {}).length
                      ? ` · ${JSON.stringify(evt.payload)}`
                      : ''
                  }`);
                }}
              >
                <FluxUIRenderer />
              </FluxUIProvider>
            </div>
          </div>
        </section>
        ) : null}

        {activeTab === 'props' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-props" style={{ display: 'grid', gap: 12, padding: 16 }}>
            <h3 style={{ margin: 0 }}>Props Schema · sales.metric-card</h3>
            <pre className="cd-code" style={{ background: '#f7f8fa', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
{`{
  "title":    { "type": "string",  "required": true,  "desc": "指标名称" },
  "value":    { "type": "number",  "required": true,  "desc": "指标当前值" },
  "unit":     { "type": "string",  "required": false, "desc": "单位（如 %、¥、pt）" },
  "delta":    { "type": "number",  "required": false, "desc": "环比 / 同比变动（%）" },
  "trend":    { "type": "enum",    "values": ["up","down","flat"], "required": false },
  "loading":  { "type": "boolean", "required": false, "desc": "占位骨架屏" }
}`}
            </pre>
            <small style={{ color: '#666' }}>
              以上为 Zod schema 简化视图。完整 propsSchema 由 <code>components-sales</code> manifest 声明，Studio 属性面板会读取 <code>builderConfig</code> 生成可视化表单。
            </small>
          </section>
        ) : null}

        {activeTab === 'events' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-events" style={{ display: 'grid', gap: 12, padding: 16 }}>
            <h3 style={{ margin: 0 }}>Events · agent.event 语义</h3>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
              <li><code>drilldown</code> — 点击指标卡片主体，payload <code>{'{ metric: string }'}</code>；Chat 端会追加对应下钻卡片。</li>
              <li><code>export</code> — 卡片壳的「导出」入口，payload <code>{'{ format: "csv"|"json" }'}</code>。</li>
              <li><code>tool.request</code> — 前端主动请求 Agent 调用外部工具，payload <code>{'{ tool, args }'}</code>。</li>
            </ul>
            <small style={{ color: '#666' }}>事件通过 <code>context.emit(name, payload)</code> 触发，SDK 会走 <code>client.agent-event</code> 上行到 gateway，再由 <code>PromptRouter</code> 追加到 Hermes 的消息序列。</small>
          </section>
        ) : null}

        {activeTab === 'binding' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-binding" style={{ display: 'grid', gap: 12, padding: 16 }}>
            <h3 style={{ margin: 0 }}>Data Binding</h3>
            <p style={{ margin: 0, color: '#666' }}>Studio-biz「更换数据源」写入 <code>props.dataSource = {'{ id, name, query, refresh }'}</code>。以下为常用绑定示例：</p>
            <pre className="cd-code" style={{ background: '#f7f8fa', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
{`{
  "dataSource": {
    "id": "ds_sales_east",
    "name": "华东大区 · 销售月报",
    "query": "select sum(amount) from orders where region='east' and month=current_month()",
    "refresh": "15m"
  }
}`}
            </pre>
          </section>
        ) : null}

        {activeTab === 'versions' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-versions" style={{ display: 'grid', gap: 8, padding: 16 }}>
            <h3 style={{ margin: 0 }}>版本 & Changelog</h3>
            <ul className="cd-changelog" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
              {AVAILABLE_VERSIONS.map((v, i) => (
                <li key={v} data-testid={`cd-changelog-${v}`} style={{ padding: 10, border: '1px solid #ededed', borderRadius: 8, background: i === 0 ? '#fff9f8' : '#fff' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                    <b>v{v}</b>
                    {i === 0 ? <span style={{ fontSize: 11, padding: '2px 6px', background: '#e70012', color: '#fff', borderRadius: 4 }}>latest</span> : null}
                    <small style={{ color: '#666' }}>2026-0{7 - i}-1{i}</small>
                  </div>
                  <div style={{ color: '#444', fontSize: 13, marginTop: 4 }}>
                    {i === 0
                      ? '新增 target / thresholds props；点击卡片默认 emit drilldown。'
                      : i === 1
                        ? '骨架屏 + 加载态；delta 支持负数与 flat 三态；单元测试覆盖率 92%。'
                        : 'MetricCard 首个版本；仅 title / value；固定卡片壳。'}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {activeTab === 'examples' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-examples" style={{ display: 'grid', gap: 8, padding: 16 }}>
            <h3 style={{ margin: 0 }}>使用示例</h3>
            <p style={{ margin: 0, color: '#666' }}>以下 UI DSL 可直接粘贴到 <code>POST /replay</code> 或 Studio 导入。</p>
            {Object.entries(versionExamples).map(([name, code]) => (
              <div key={name} data-testid={`cd-example-${name}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <b>{name}</b>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => {
                      navigator.clipboard?.writeText(code).catch(() => {});
                      flashToast(`已复制 · ${name}`);
                    }}
                  >
                    复制
                  </button>
                </div>
                <pre className="cd-code" style={{ background: '#f7f8fa', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12, margin: 0 }}>{code}</pre>
              </div>
            ))}
          </section>
        ) : null}

        {activeTab === 'comments' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-comments" style={{ display: 'grid', gap: 10, padding: 16 }}>
            <h3 style={{ margin: 0 }} data-testid="cd-comments-title">
              评论 ({168 + userComments.length})
            </h3>
            <div className="cd-comment-composer" style={{ display: 'grid', gap: 8 }}>
              <textarea
                data-testid="cd-comment-input"
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSubmitComment();
                  }
                }}
                placeholder="写下你的使用反馈…（⌘/Ctrl + Enter 发布）"
                rows={3}
                style={{
                  width: '100%',
                  resize: 'vertical',
                  padding: 10,
                  border: '1px solid #ddd',
                  borderRadius: 8,
                  fontSize: 13,
                  fontFamily: 'inherit',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="cd-comment-submit"
                  onClick={handleSubmitComment}
                  disabled={!commentDraft.trim()}
                >
                  发布评论
                </button>
              </div>
            </div>
            {userComments.map((r, i) => (
              <div key={`u-${i}`} data-testid={`cd-comment-user-${i}`} style={{ padding: 10, border: '1px solid #f5d0cc', background: '#fff9f8', borderRadius: 8 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                  <b>{r.u}</b>
                  <small style={{ color: '#999' }}>{r.t}</small>
                </div>
                <div style={{ marginTop: 4, color: '#333' }}>{r.c}</div>
              </div>
            ))}
            {SEED_COMMENTS.map((r, i) => (
              <div key={i} data-testid={`cd-comment-${i}`} style={{ padding: 10, border: '1px solid #ededed', borderRadius: 8 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                  <b>{r.u}</b>
                  <small style={{ color: '#999' }}>{r.t}</small>
                </div>
                <div style={{ marginTop: 4, color: '#333' }}>{r.c}</div>
              </div>
            ))}
          </section>
        ) : null}

        {activeTab === 'deps' ? (
          <section className="cd-play-proto" data-testid="cd-tabpanel-deps" style={{ display: 'grid', gap: 10, padding: 16 }}>
            <h3 style={{ margin: 0 }}>依赖与许可</h3>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
              <li>react ^18.2 · MIT</li>
              <li>@hermes-flux/sdk-react ^0.1 · MIT</li>
              <li>@hermes-flux/protocol ^0.1 · MIT</li>
              <li>zod ^3.23 · MIT</li>
            </ul>
            <small style={{ color: '#666' }}>发布许可 · Apache-2.0 · 组件负责人 · @zhangwei</small>
          </section>
        ) : null}
      </div>

      {toast ? (
        <div className="cd-toast" role="status" data-testid="cd-toast">
          {toast}
        </div>
      ) : null}
    </>
  );
}
