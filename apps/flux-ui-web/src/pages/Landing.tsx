import { useState } from 'react';
import { Link } from 'react-router-dom';
import { APP_URLS, HeroSection } from '@hermes-flux/ui-prototype';
import './v01.css';

export function Landing() {
  const [toast, setToast] = useState<string | null>(null);
  const flashToast = (msg: string): void => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2400);
  };
  return (
    <>
      <HeroSection
        eyebrow={
          <>
            <span className="chip-dot" />
            v1.0 已发布 · 支持 React 18 & Next.js 14
          </>
        }
        title={
          <>
            让 Agent 输出<em className="hero-em">真正可用的</em>
            <br />
            结构化卡片体验
          </>
        }
        lead="Hermes-Flux UI 是一套面向 AI Agent 的受控 UI 渲染基座：Agent 只输出结构化 UI DSL，SDK 负责校验、注册、加载和渲染，服务端保证权限、审计和审核发布。"
        cta={
          <>
            <Link to="/marketplace" className="btn btn-primary btn-lg">
              免费开始
            </Link>
            <Link to="/docs" className="btn btn-ghost btn-lg">
              观看 3 分钟演示 →
            </Link>
          </>
        }
      >
        <div className="hero-metrics">
          <div>
            <div className="m-num">120+</div>
            <div className="m-lbl">已注册业务卡片</div>
          </div>
          <div>
            <div className="m-num">36</div>
            <div className="m-lbl">上线插件</div>
          </div>
          <div>
            <div className="m-num">99.98%</div>
            <div className="m-lbl">渲染成功率</div>
          </div>
          <div>
            <div className="m-num">&lt; 120 ms</div>
            <div className="m-lbl">首帧渲染 P95</div>
          </div>
        </div>

        <div className="hero-mock">
          <div className="hero-mock-bar">
            <span />
            <span />
            <span />
            <div className="hero-mock-url">chat.hermes-flux.ai / session-9f3a</div>
          </div>
          <div className="hero-mock-body">
            <div className="hero-mock-left">
              <div className="hm-conv active">📊 本月销售复盘</div>
              <div className="hm-conv">🌤 今日出差天气</div>
              <div className="hm-conv">✅ 我的审批 (3)</div>
              <div className="hm-conv">📈 GMV 大盘看板</div>
            </div>
            <div className="hero-mock-mid">
              <div className="hm-bubble me">看下这个月销售表现</div>
              <div className="hm-bubble">正在为你生成销售卡片…</div>
              <div className="hm-card">
                <div className="hm-card-mini">
                  <div>
                    <h4>本月销售额</h4>
                    <div className="big">
                      ¥1.28M<span className="trend">↑ 18.2%</span>
                    </div>
                  </div>
                  <div>
                    <h4>订单数</h4>
                    <div className="big">
                      4,301<span className="trend">↑ 6.1%</span>
                    </div>
                  </div>
                </div>
                <div className="hm-chart">
                  <svg width="100%" height="60" viewBox="0 0 300 60">
                    <polyline
                      fill="none"
                      stroke="#E1251B"
                      strokeWidth="2"
                      points="0,45 40,38 80,42 120,28 160,32 200,20 240,22 280,10"
                    />
                  </svg>
                </div>
                <div className="hm-actions">
                  <button
                    type="button"
                    className="btn btn-primary hm-btn"
                    data-testid="hero-demo-drilldown"
                    title="在 Chat Demo 中打开演示"
                    onClick={() => {
                      // The hero card is a static preview; the real
                      // interactive version lives in chat-demo. Deep-link
                      // there via the shared APP_URLS so a `pnpm dev`
                      // port override propagates cleanly. Also surface a
                      // visible toast confirmation so users on browsers
                      // that block popups still see feedback.
                      const url = `${APP_URLS.chat()}?seed=drilldown`;
                      // window.open() with `noopener` always returns
                      // null per the WHATWG spec, so we can't rely on
                      // the return value to detect popup blockers.
                      // Instead: fire the open, ALSO copy the URL to
                      // the clipboard as a safety net, and surface a
                      // single toast telling the user both facts. That
                      // way if the popup is blocked they still have
                      // a link they can paste.
                      if (typeof window !== 'undefined') {
                        window.open(url, '_blank', 'noopener');
                      }
                      void navigator.clipboard?.writeText(url).catch(() => {});
                      flashToast(`已在新标签打开 Chat Demo · seed=drilldown（已复制链接：${url}）`);
                    }}
                  >
                    查看明细
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost hm-btn"
                    data-testid="hero-demo-export"
                    title="导出示例 UI DSL"
                    onClick={() => {
                      const payload = {
                        component: 'sales.metric-card',
                        versionRange: '^1.0.0',
                        props: { title: '本月销售额', value: 1280000 },
                      };
                      const text = JSON.stringify(payload, null, 2);
                      void navigator.clipboard?.writeText(text).catch(() => {});
                      flashToast('已复制示例 UI DSL 到剪贴板，可直接粘贴到 Studio 或 gateway /replay。');
                    }}
                  >
                    导出报表
                  </button>
                </div>
              </div>
            </div>
            <div className="hero-mock-right">
              <h5>Stream Event</h5>
              <pre className="hm-json">{`{
 "type": "ui.start",
 "seq": 42,
 "node": {
  "component": "sales.metric-card",
  "versionRange": "^1.0.0",
  "props": { "title": "本月销售额", "value": 1280000 }
 }
}`}</pre>
            </div>
          </div>
        </div>
      </HeroSection>

      <section className="section">
        <div className="section-eyebrow">Three Product Domains</div>
        <h2>三个产品域，一套完整闭环</h2>
        <p className="lead">
          从终端用户到业务开发者，从设计器到 CLI，Hermes-Flux UI 为不同角色提供各自的入口。
        </p>
        <div className="domain-grid">
          <div className="domain">
            <div className="domain-badge">01</div>
            <h3>前台官网 / 开放平台</h3>
            <p>面向终端用户、业务开发者、运营、审核人员的 Web 产品入口。</p>
            <ul>
              <li>官网与文档</li>
              <li>Hermes-Flux Chat 官方对话入口</li>
              <li>开发者中心</li>
              <li>组件开放平台</li>
            </ul>
          </div>
          <div className="domain">
            <div className="domain-badge">02</div>
            <h3>SDK / 渲染引擎</h3>
            <p>可嵌入任意业务系统的基础渲染能力，8 个精简包。</p>
            <ul>
              <li>消费 StreamEvent</li>
              <li>维护 UI Tree + JSON Patch</li>
              <li>按需加载远程组件</li>
              <li>注入 CardRuntimeContext</li>
            </ul>
          </div>
          <div className="domain">
            <div className="domain-badge">03</div>
            <h3>Developer CLI / MCP</h3>
            <p>面向业务卡片开发者和业务开发 Agent 的自动化工具链。</p>
            <ul>
              <li>Card CLI / Plugin CLI</li>
              <li>Dev Override 本地调试</li>
              <li>Registry 查询</li>
              <li>不直发生产 · 全走审核</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="principles">
        <div className="section principles-inner">
          <div className="section-eyebrow">Core Principles</div>
          <h2>八条不可妥协的核心原则</h2>
          <div className="principles-grid">
            <div className="p-item">
              <div className="k">01</div>
              <h4>Agent 不输出 JSX</h4>
              <p>Agent 只输出结构化 UI 意图 (UI DSL)，永远不接触 React/JSX 源码。</p>
            </div>
            <div className="p-item">
              <div className="k">02</div>
              <h4>组件必须注册</h4>
              <p>所有卡片组件通过 Component Registry 注册，未注册组件无法加载。</p>
            </div>
            <div className="p-item">
              <div className="k">03</div>
              <h4>Studio 无自由 URL</h4>
              <p>FluxUI Studio 不允许手工输入任意 remoteEntry 或组件名。</p>
            </div>
            <div className="p-item">
              <div className="k">04</div>
              <h4>Runtime 隔离</h4>
              <p>卡片必须通过 CardRuntimeContext 请求业务后端，不直接使用 token。</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="footer">© 2026 Hermes-Flux UI · 让 Agent 输出真正可用的产品 UI</footer>
      {toast ? (
        <div className="landing-toast" data-testid="landing-toast" role="status">
          {toast}
        </div>
      ) : null}
    </>
  );
}
