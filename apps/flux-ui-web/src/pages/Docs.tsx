import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { APP_URLS } from '@hermes-flux/ui-prototype';
import './v09.css';

// Per-document feedback is persisted locally so a 👍 / 👎 vote survives
// navigation and reload. Each doc slug keeps its own aggregate counters and
// remembers the current user's own vote so the choice can be toggled off.
const FEEDBACK_KEY = 'flux-docs-feedback';
const DOC_SLUG = 'flux-ui-renderer';
type Vote = 'up' | 'down' | null;
interface DocFeedback {
  up: number;
  down: number;
  mine: Vote;
}
// Seed counts so the aggregate reads like an established doc rather than 0/0.
const SEED_FEEDBACK: DocFeedback = { up: 128, down: 6, mine: null };

function readFeedback(slug: string): DocFeedback {
  if (typeof window === 'undefined') return { ...SEED_FEEDBACK };
  try {
    const raw = window.localStorage.getItem(FEEDBACK_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, DocFeedback>) : {};
    return all[slug] ?? { ...SEED_FEEDBACK };
  } catch {
    return { ...SEED_FEEDBACK };
  }
}

function writeFeedback(slug: string, value: DocFeedback): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(FEEDBACK_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, DocFeedback>) : {};
    all[slug] = value;
    window.localStorage.setItem(FEEDBACK_KEY, JSON.stringify(all));
  } catch {
    /* ignore quota / serialization errors */
  }
}

export function Docs() {
  const [feedback, setFeedback] = useState<DocFeedback>(() => readFeedback(DOC_SLUG));

  useEffect(() => {
    setFeedback(readFeedback(DOC_SLUG));
  }, []);

  // Applying a vote toggles it off when re-clicked and moves the count when
  // switching sides, so the aggregate always reflects a single vote per user.
  const applyVote = (next: 'up' | 'down'): void => {
    setFeedback((prev) => {
      const result: DocFeedback = { up: prev.up, down: prev.down, mine: prev.mine };
      if (prev.mine === 'up') result.up -= 1;
      if (prev.mine === 'down') result.down -= 1;
      if (prev.mine === next) {
        result.mine = null;
      } else {
        result.mine = next;
        if (next === 'up') result.up += 1;
        else result.down += 1;
      }
      writeFeedback(DOC_SLUG, result);
      return result;
    });
  };

  return (
    <div className="docs-page">
      <nav className="docs-nav">
        <Link to="/" className="docs-brand">
          <div className="brand-mark">HF</div>
          Hermes-Flux UI Docs
        </Link>
        <div className="top-crumbs">v1.0 · 稳定版</div>
        <div className="top-search">
          🔍 搜索文档、API、组件…<span className="short">⌘K</span>
        </div>
        <div className="top-right">
          <a
            className="btn btn-ghost"
            href="https://github.com/nousresearch"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <Link to="/components/sales.metric-card" className="btn btn-primary">
            Playground
          </Link>
        </div>
      </nav>

      <div className="docs-layout">
        <aside className="docs-left">
          <div className="side-title">开始使用</div>
          <a className="side-item" href="#top"><span className="icon">🚀</span>介绍</a>
          <a className="side-item" href="#quick"><span className="icon">⚡</span>5 分钟快速上手</a>
          <a className="side-item" href="#props"><span className="icon">💡</span>核心概念</a>
          <a className="side-item" href="#events"><span className="icon">📐</span>架构一览</a>

          <div className="side-title">SDK 使用</div>
          <a className="side-item" href="#quick"><span className="icon">📦</span>包结构</a>
          <a className="side-item" href="#quick"><span className="icon">🔌</span>接入宿主系统</a>
          <a className="side-item on" href="#top"><span className="icon">🎨</span>FluxUIRenderer</a>
          <a className="side-sub on" href="#props">Props</a>
          <a className="side-sub" href="#events">Events</a>
          <a className="side-sub" href="#error">Error Boundary</a>
          <a className="side-item" href="#events"><span className="icon">⚙️</span>CardRuntimeContext</a>
          <a className="side-item" href="#events"><span className="icon">🔗</span>WebSocket & 重连</a>
          <a className="side-item" href="#error"><span className="icon">🐞</span>Devtools</a>

          <div className="side-title">协议</div>
          <a className="side-item" href="#events"><span className="icon">📜</span>StreamEvent</a>
          <a className="side-item" href="#patch"><span className="icon">📐</span>UI DSL</a>
          <a className="side-item" href="#events"><span className="icon">🔒</span>Hermes 兼容 envelope</a>
          <a className="side-item" href="#error"><span className="icon">🔐</span>Session Key & 隔离</a>

          <div className="side-title">开发者工具</div>
          <a className="side-item" href="https://github.com/nousresearch" target="_blank" rel="noreferrer"><span className="icon">💻</span>Card CLI</a>
          <a className="side-item" href={APP_URLS.studio()} target="_blank" rel="noreferrer"><span className="icon">🎛</span>Studio CLI</a>
          <a className="side-item" href="https://github.com/nousresearch" target="_blank" rel="noreferrer"><span className="icon">🔧</span>Plugin CLI</a>
          <a className="side-item" href="#events"><span className="icon">🧪</span>Dev Override CLI</a>
          <a className="side-item" href="https://github.com/nousresearch" target="_blank" rel="noreferrer"><span className="icon">🤖</span>MCP Server</a>

          <div className="side-title">FluxUI Studio</div>
          <a className="side-item" href={APP_URLS.studio()} target="_blank" rel="noreferrer"><span className="icon">🎨</span>组件配置面板</a>
          <a className="side-item" href={APP_URLS.studioBiz()} target="_blank" rel="noreferrer"><span className="icon">📊</span>数据绑定</a>
          <a className="side-item" href={APP_URLS.devCenter()} target="_blank" rel="noreferrer"><span className="icon">🚦</span>提交审核</a>
        </aside>

        <main className="doc">
          <div className="doc-kicker">SDK 使用 · FluxUIRenderer</div>
          <h1 id="top"><code className="h-code">FluxUIRenderer</code></h1>
          <p className="doc-lead">
            React 客户端渲染器。消费 <code>StreamEvent</code>，维护 UI Tree，按需加载远程组件，注入
            CardRuntimeContext，捕获错误并降级为 error card。
          </p>

          <div className="callout tip">
            <b>👉 5 秒决策：</b>业务系统集成 Hermes-Flux 只需要 <code>FluxUIRuntimeProvider</code> +{' '}
            <code>FluxUIRenderer</code> 两个组件。其他 SDK 包只在有特殊需求时使用。
          </div>

          <h2 id="quick">最小可运行示例</h2>
          <p>
            下面是把 Hermes-Flux 接入业务系统所需的全部代码。SDK 会自动订阅 WebSocket、消费{' '}
            <code>StreamEvent</code>、加载远程组件、渲染 markdown 与卡片。
          </p>

          <div className="tab-code">
            <div className="tab-code-head"><span className="on">TypeScript</span><span>JavaScript</span></div>
            <pre>
              <span className="k">import</span> {'{ '}
              <span className="fn">FluxUIRenderer</span>
              {' }'} <span className="k">from</span> <span className="s">"@hermes-flux-ui/sdk-react"</span>;{'\n'}
              <span className="k">import</span> {'{ '}
              <span className="fn">FluxUIRuntimeProvider</span>
              {' }'} <span className="k">from</span> <span className="s">"@hermes-flux-ui/sdk-runtime"</span>;{'\n'}
              <span className="k">import</span> {'{ '}
              <span className="fn">createTransport</span>
              {' }'} <span className="k">from</span> <span className="s">"@hermes-flux-ui/sdk-transport"</span>;
              {'\n\n'}
              <span className="k">const</span> transport = <span className="fn">createTransport</span>({'{'}
              {'\n  '}url: <span className="s">"wss://gateway.hermes-flux.ai/v1"</span>,{'\n  '}sessionId:{' '}
              <span className="s">"session-9f3a"</span>,{'\n  '}
              <span className="c">// SDK 会自动 ack + 断点续传</span>
              {'\n'}{'}'});{'\n\n'}
              <span className="k">export function</span> <span className="fn">FluxPanel</span>({'{ runtime }'}) {'{'}
              {'\n  '}<span className="k">return</span> ({'\n    '}&lt;<span className="fn">FluxUIRuntimeProvider</span>{' '}
              runtime={'{runtime}'}&gt;{'\n      '}&lt;<span className="fn">FluxUIRenderer</span>{' '}
              events={'{transport.events}'}/&gt;{'\n    '}&lt;/<span className="fn">FluxUIRuntimeProvider</span>&gt;
              {'\n  '});{'\n'}
              {'}'}
            </pre>
          </div>

          <h2 id="props">Props</h2>
          <table className="props">
            <thead><tr><th>Prop</th><th>Type</th><th>Default</th><th>说明</th></tr></thead>
            <tbody>
              <tr><td><code>events</code></td><td><code>AsyncIterable&lt;StreamEvent&gt;</code></td><td>-</td><td>必填。Stream 事件源，通常由 <code>sdk-transport</code> 提供。</td></tr>
              <tr><td><code>fallback</code></td><td><code>React.ReactNode</code></td><td><code>&lt;Skeleton/&gt;</code></td><td>组件加载中占位内容。</td></tr>
              <tr><td><code>errorFallback</code></td><td><code>(err, retry) =&gt; ReactNode</code></td><td>—</td><td>渲染错误时的降级 UI，可选按钮触发重试。</td></tr>
              <tr><td><code>markdownRender</code></td><td><code>(md) =&gt; ReactNode</code></td><td>SDK 内建</td><td>自定义 markdown 渲染，用于替换成宿主自己的组件库。</td></tr>
              <tr><td><code>allowedComponents</code></td><td><code>string[] | "all"</code></td><td><code>"all"</code></td><td>可选白名单，未在列表中的组件会被降级为 error card。</td></tr>
              <tr><td><code>onEvent</code></td><td><code>(event: StreamEvent) =&gt; void</code></td><td>—</td><td>调试钩子，收到任意事件时触发。</td></tr>
            </tbody>
          </table>

          <div className="callout warn">
            <b>⚠️ 安全提示：</b>Renderer 不允许通过 props 传递任意 <code>remoteEntry</code> 或组件 URL。
            所有组件必须通过 Component Registry 注册后才能加载。
          </div>

          <h2 id="events">事件流</h2>
          <p>Renderer 会按顺序处理下列 <code>StreamEvent</code>：</p>
          <ul>
            <li><code>text.delta</code> — 追加 markdown 文本到当前流</li>
            <li><code>ui.start</code> — 挂载新卡片节点，向 Registry resolve 组件</li>
            <li><code>ui.patch</code> — 对已挂载卡片进行 JSON Patch 增量更新</li>
            <li><code>ui.done</code> — 标记卡片完成，可触发进入 idle 状态</li>
            <li><code>tool.start / tool.result</code> — 呈现 Agent 工具进度条</li>
            <li><code>error</code> — 触发 <code>errorFallback</code></li>
          </ul>

          <h3 id="patch">JSON Patch 示例</h3>
          <pre>
            <span className="c">// 增量更新：把 metrics 第 0 项的 value 改成 1300000</span>
            {'\n'}{'{'}{'\n  '}<span className="k">"type"</span>: <span className="s">"ui.patch"</span>,{'\n  '}
            <span className="k">"id"</span>: <span className="s">"card_1"</span>,{'\n  '}
            <span className="k">"seq"</span>: <span className="n">46</span>,{'\n  '}
            <span className="k">"patch"</span>: [{'\n    '}
            {'{'} <span className="k">"op"</span>: <span className="s">"replace"</span>,{' '}
            <span className="k">"path"</span>: <span className="s">"/props/metrics/0/value"</span>,{' '}
            <span className="k">"value"</span>: <span className="n">1300000</span> {'}'}
            {'\n  '}] {'\n'}
            {'}'}
          </pre>

          <h2 id="error">错误边界</h2>
          <p>
            Renderer 内部为每一张卡片挂载独立的 <code>ErrorBoundary</code>。当某张卡片渲染失败时，只会替换为
            error card，不影响同一 stream 中其他卡片与 markdown 内容。
          </p>

          <div className="callout">
            <b>💡 观察建议：</b>把 <code>onEvent</code> 里的关键字段（seq、traceId、componentName）上报给 APM，
            可以在生产快速定位哪张卡片、哪个组件版本出问题。
          </div>

          <div className="next-prev">
            <div className="np">← 上一节<b>接入宿主系统</b></div>
            <div className="np next">下一节 →<b>CardRuntimeContext</b></div>
          </div>

          <div className="doc-foot">
            <small>上一次更新：3 天前 · 由 @jd.retail.flux 修订</small>
            <div className="doc-actions">
              <a
                className="btn btn-ghost"
                href="https://github.com/nousresearch"
                target="_blank"
                rel="noopener noreferrer"
              >
                📝 帮我们改进这篇文档
              </a>
              <div className="doc-feedback" data-testid="doc-feedback">
                <span className="doc-feedback-q">这篇文档有帮助吗？</span>
                <button
                  type="button"
                  className={`btn btn-ghost doc-vote${feedback.mine === 'up' ? ' is-active' : ''}`}
                  data-testid="doc-feedback-up"
                  aria-pressed={feedback.mine === 'up'}
                  onClick={() => applyVote('up')}
                >
                  👍 有帮助 <b data-testid="doc-feedback-up-count">{feedback.up}</b>
                </button>
                <button
                  type="button"
                  className={`btn btn-ghost doc-vote${feedback.mine === 'down' ? ' is-active' : ''}`}
                  data-testid="doc-feedback-down"
                  aria-pressed={feedback.mine === 'down'}
                  onClick={() => applyVote('down')}
                >
                  👎 需改进 <b data-testid="doc-feedback-down-count">{feedback.down}</b>
                </button>
                {feedback.mine ? (
                  <span className="doc-feedback-thanks" data-testid="doc-feedback-thanks">
                    {feedback.mine === 'up' ? '感谢反馈，已记下 👍' : '感谢反馈，我们会改进 🙏'}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </main>

        <aside className="docs-right">
          <div className="toc-title">本页大纲</div>
          <a className="toc-item" href="#top" data-testid="toc-top">FluxUIRenderer</a>
          <a className="toc-item" href="#quick" data-testid="toc-quick">最小可运行示例</a>
          <a className="toc-item" href="#props" data-testid="toc-props">Props</a>
          <a className="toc-item" href="#events" data-testid="toc-events">事件流</a>
          <a className="toc-item toc-sub" href="#patch" data-testid="toc-patch">JSON Patch 示例</a>
          <a className="toc-item" href="#error" data-testid="toc-error">错误边界</a>

          <div className="toc-title related">相关</div>
          <a className="toc-item" href="/components/sales.metric-card">CardRuntimeContext</a>
          <a className="toc-item" href="/components/sales.metric-card">StreamEvent 协议</a>
          <a className="toc-item" href="#error">Session Key 隔离</a>
          <a className="toc-item" href="#events">SDK Devtools</a>
        </aside>
      </div>
    </div>
  );
}
