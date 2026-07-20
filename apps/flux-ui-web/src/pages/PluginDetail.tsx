import { useEffect, useState } from 'react';
import './v08.css';
import './v07.css'; /* shared cd-toast */

const PLUGIN_ID = 'sales-insight-plugin';
const INSTALLED_KEY = 'flux-plugin-installed';
const PERM_REQUEST_KEY = 'flux-plugin-perm-request';

const OTHER_VERSIONS: Array<[string, string]> = [
  ['2.4.0', 'latest'],
  ['2.3.2', '1 周前'],
  ['2.3.0', '3 周前'],
  ['2.2.5', '1 月前'],
];

function readPermRequests(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PERM_REQUEST_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function writePermRequests(list: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PERM_REQUEST_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

function readInstalled(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INSTALLED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function writeInstalled(list: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INSTALLED_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

const CONTENT_ITEMS = [
  ['🔧', 'Tool · fetchRegionMetrics', 'sales_query.fetchRegionMetrics', 'Agent Tool'],
  ['🔧', 'Tool · fetchStoreDetail', 'sales_query.fetchStoreDetail', 'Agent Tool'],
  ['📊', 'Metric Card', 'sales.metric-card @^1.0.0', 'Card · v1.0.3'],
  ['📈', 'Trend Chart', 'chart.trend-line @^2.0.0', 'Card · v2.1.0'],
  ['🥧', 'Category Pie', 'sales.category-pie @^1.0.0', 'Card · v1.0.0'],
  ['📋', 'Order Table', 'sales.order-table @^1.1.0', 'Card · v1.1.5'],
  ['🧱', 'Template · 月度复盘', 'sales.monthly-review-tpl', 'Template · v0.4.2'],
  ['🧱', 'Template · GMV 大盘', 'sales.gmv-dashboard-x', 'Template · v1.2.0'],
  ['⚡', 'Action · 导出报表', 'sales.export-report', 'Action'],
  ['💬', 'Prompt · 销售数据分析', 'sales.analyst.prompt', 'Prompt'],
];

const PERMISSIONS: Array<[string, string, string, string, string]> = [
  ['📖', 'sales.data.read', '读取当前租户的销售数据（GMV、订单、门店、品类），受 CardRuntimeContext 权限控制，不会离开租户边界。', 'scope: tenant.sales.*', 'mk-r'],
  ['📖', 'logi.tracking.read', '读取订单相关物流追踪信息，用于订单详情卡下钻。', 'scope: tenant.logi.tracking', 'mk-r'],
  ['📤', 'sales.export.write', '允许触发销售报表导出（Excel / CSV），产物会存至租户对象存储，不会离开租户边界。', 'scope: tenant.sales.export', 'mk-w'],
  ['🔔', 'notify.im.send', '销售异常告警可以主动推送到用户飞书；用户可以在设置中关闭。', 'scope: user.notify.im', 'mk-w'],
];

export function PluginDetail() {
  const [installed, setInstalled] = useState<string[]>(() => readInstalled());
  const [teamRequested, setTeamRequested] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const raw = window.localStorage.getItem('flux-plugin-team-request');
      return raw ? (JSON.parse(raw) as string[]).includes(PLUGIN_ID) : false;
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<string | null>(null);
  const [permRequested, setPermRequested] = useState<string[]>(() => readPermRequests());
  const [activeVersion, setActiveVersion] = useState<string>(OTHER_VERSIONS[0]![0]);
  const isInstalled = installed.includes(PLUGIN_ID);
  const flash = (t: string): void => {
    setToast(t);
    window.setTimeout(() => setToast(null), 2200);
  };
  const handleInstall = (): void => {
    const next = isInstalled ? installed.filter((x) => x !== PLUGIN_ID) : [...installed, PLUGIN_ID];
    writeInstalled(next);
    setInstalled(next);
    flash(isInstalled ? '已移除插件（本地）' : '已安装插件到当前工作区');
  };
  const handleTeamRequest = (): void => {
    try {
      const raw = window.localStorage.getItem('flux-plugin-team-request');
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      if (!list.includes(PLUGIN_ID)) list.push(PLUGIN_ID);
      window.localStorage.setItem('flux-plugin-team-request', JSON.stringify(list));
    } catch {
      /* ignore */
    }
    setTeamRequested(true);
    flash('团队安装申请已提交，等待管理员审核');
  };
  const handleReport = (): void => {
    const ticket = 'REPORT_' + Math.random().toString(36).slice(2, 8).toUpperCase();
    flash(`举报已受理 · 工单 ${ticket}`);
  };
  const handlePermRequest = (name: string): void => {
    if (permRequested.includes(name)) return;
    const next = [...permRequested, name];
    writePermRequests(next);
    setPermRequested(next);
    flash(`权限申请已提交 · ${name} · 等待管理员审批`);
  };
  const handlePickVersion = (version: string): void => {
    setActiveVersion(version);
    flash(
      version === OTHER_VERSIONS[0]![0]
        ? `已切换到最新版本 · v${version}`
        : `正在预览历史版本 · v${version}`,
    );
  };
  useEffect(() => {
    /* keep in sync when returning to page */
    setInstalled(readInstalled());
    setPermRequested(readPermRequests());
  }, []);
  return (
    <>
      <nav className="pl-nav">
        <div className="pl-brand"><div className="pl-brand-mark">HF</div>Hermes-Flux UI</div>
        <div className="pl-crumbs"><span>组件市场</span> / <span>插件</span> / <b>京东零售销售套件</b></div>
        <div className="pl-nav-right">
          <button
            type="button"
            className="btn btn-ghost"
            data-testid="pl-report"
            onClick={handleReport}
          >
            举报
          </button>
        </div>
      </nav>

      <section className="pl-hero">
        <div className="pl-hero-inner">
          <div>
            <div className="pl-hero-title">
              <div className="plugin-icon">🛍</div>
              <div>
                <h1>京东零售销售套件</h1>
                <span className="id mono">retail.sales-suite · v2.4.0 · Plugin</span>
                <div className="publisher"><span className="a">京</span>发布者 <b>@jd.retail.data-platform</b> <span className="verify">✓ 京东内部官方组</span></div>
              </div>
            </div>
            <p>面向京东零售场景的销售全链路 Agent 套件：一键接入 GMV、销售额、订单、门店、品类、履约、投诉、售后等 12 张核心卡片和 8 个 Agent tools，开箱即用。</p>
            <div className="pl-hero-badges">
              <span className="tag tag-red">销售 / 零售</span>
              <span className="tag tag-red">✓ 官方</span>
              <span className="tag tag-ok">已通过合规审核</span>
              <span className="tag tag-gray">React 18</span>
              <span className="tag tag-gray">Module Federation</span>
              <span className="tag tag-warn">4 项权限</span>
            </div>
          </div>

          <div className="pl-hero-side">
            <div className="free">免费</div>
            <div className="pl-side-note">内部租户使用；外部使用请联系 BD。</div>
            <button
              type="button"
              className={`btn ${isInstalled ? 'btn-ghost' : 'btn-primary'} btn-install`}
              data-testid="pl-install"
              onClick={handleInstall}
            >
              {isInstalled ? '已安装 · 点击移除' : '＋ 安装到当前工作区'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-team"
              data-testid="pl-team"
              onClick={handleTeamRequest}
              disabled={teamRequested}
            >
              {teamRequested ? '✓ 已申请团队安装' : '申请团队安装'}
            </button>
            <div className="stats">
              <div><b>128K</b>调用/月</div>
              <div><b>42</b>依赖模板</div>
              <div><b>★ 4.9</b>168 评</div>
            </div>
          </div>
        </div>
      </section>

      <div className="pl-wrap">
        <main>
          <section className="pl-section">
            <h3>插件内容<small>1 tools · 12 cards · 4 templates · 2 actions · 1 prompt</small></h3>
            <div className="contents-list">
              {CONTENT_ITEMS.map(([icon, name, id, count]) => (
                <div key={id} className="cont-item">
                  <div className="cont-icon">{icon}</div>
                  <div className="grow">
                    <div className="name">{name}</div>
                    <div className="id mono">{id}</div>
                  </div>
                  <div className="cnt">{count}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="pl-section">
            <h3>权限申请<small>· 4 项 · 安装前请仔细阅读</small></h3>
            <div className="risk-line">⚠️ 本插件包含 <b>write</b> 权限 · 需要工作区管理员批准 · 生效前将进入 <b>24 小时公示期</b></div>
            <div style={{ marginTop: 14 }}>
              {PERMISSIONS.map(([icon, name, detail, scope, mark]) => (
                <div key={name} className="perm-item">
                  <div className={`perm-mark ${mark}`}>{icon}</div>
                  <div className="perm-body">
                    <b>{name}</b>
                    <small>{detail}</small>
                    <span className="perm-scope">{scope}</span>
                  </div>
                  <button
                    type="button"
                    className={`btn ${permRequested.includes(name) ? 'btn-ghost' : 'btn-primary'} btn-perm-request`}
                    data-testid={`perm-request-${name}`}
                    onClick={() => handlePermRequest(name)}
                    disabled={permRequested.includes(name)}
                    aria-pressed={permRequested.includes(name)}
                  >
                    {permRequested.includes(name) ? '✓ 已申请' : '申请授权'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </main>

        <aside>
          <div className="side-block">
            <h5>元信息</h5>
            <ul>
              <li>版本<b>2.4.0</b></li>
              <li>发布日期<b>2 天前</b></li>
              <li>许可<b>京东内部许可</b></li>
              <li>兼容 SDK<b>&gt;= 1.5.0</b></li>
              <li>产物总大小<b>892 KB gz</b></li>
              <li>依赖插件<b>fin.currency (自动)</b></li>
            </ul>
          </div>
          <div className="side-block">
            <h5>其他版本</h5>
            <ul className="pl-version-list">
              {OTHER_VERSIONS.map(([version, note]) => (
                <li key={version}>
                  <button
                    type="button"
                    className={`pl-version-btn${activeVersion === version ? ' is-active' : ''}`}
                    data-testid={`pl-version-${version}`}
                    onClick={() => handlePickVersion(version)}
                    aria-pressed={activeVersion === version}
                  >
                    <span className="pl-version-tag">v{version}</span>
                    {activeVersion === version ? (
                      <b data-testid="pl-version-active" style={{ color: 'var(--jd-red)' }}>
                        预览中
                      </b>
                    ) : (
                      <b style={note === 'latest' ? { color: 'var(--jd-red)' } : undefined}>{note}</b>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
      {toast ? (
        <div className="cd-toast" role="status" data-testid="pl-toast">
          {toast}
        </div>
      ) : null}
    </>
  );
}
