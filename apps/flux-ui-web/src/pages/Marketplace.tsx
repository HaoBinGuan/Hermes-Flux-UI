import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { marketplaceCategories, marketplaceItems } from '@hermes-flux/ui-mock';
import './v04.css';

export function Marketplace() {
  const featured = marketplaceItems.filter((i) => i.featured);
  const featuredSuite = featured.find((i) => i.type === 'plugin') ?? featured[0];
  const suiteHref = featuredSuite
    ? featuredSuite.type === 'plugin'
      ? `/plugins/${featuredSuite.id}`
      : `/components/${featuredSuite.id}`
    : '/marketplace';
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [sort, setSort] = useState<'latest' | 'popular' | 'rating'>('latest');
  const [searchHint, setSearchHint] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inCategory = (item: (typeof marketplaceItems)[number]): boolean =>
      categoryId === 'all' || item.type === categoryId;
    const matchesQuery = (item: (typeof marketplaceItems)[number]): boolean => {
      if (!q) return true;
      const tagHit = item.tags?.some((t) => t.toLowerCase().includes(q)) ?? false;
      const descHit = item.description?.toLowerCase().includes(q) ?? false;
      return (
        item.id.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        tagHit ||
        descHit
      );
    };
    const sorted = marketplaceItems.filter((i) => inCategory(i) && matchesQuery(i));
    if (sort === 'popular') sorted.sort((a, b) => b.installs - a.installs);
    else if (sort === 'rating') sorted.sort((a, b) => b.rating - a.rating);
    else {
      // Newest first when we have a publishedAt, falling back to declaration
      // order for items that don't carry a date so the list still reorders
      // visibly when the user picks "最新".
      sorted.sort((a, b) => {
        const ap = a.publishedAt ?? '';
        const bp = b.publishedAt ?? '';
        if (ap && bp) return bp.localeCompare(ap);
        if (ap) return -1;
        if (bp) return 1;
        return 0;
      });
    }
    return sorted;
  }, [query, categoryId, sort]);

  const sortLabel: Record<typeof sort, string> = {
    latest: '最新发布',
    popular: '安装量',
    rating: '评分',
  };

  return (
    <>
      <section className="mp-hero">
        <div className="mp-hero-inner">
          <div className="mp-hero-eyebrow">
            <span>🏪</span>Component Marketplace · 已上线 1,246 个受审核组件
          </div>
          <h1>找一个能直接用的 Agent 卡片</h1>
          <p>销售、财务、审批、天气、日报、监控——组件由平台审核，只做正确的事。</p>
          <div className="mp-hero-search">
            <input
              placeholder='试试搜索 "销售看板"、"审批" 或 "chart.trend-line"'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-testid="mp-search-input"
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (!query.trim()) {
                  setSearchHint('试试输入关键词，比如「销售」「审批」');
                  window.setTimeout(() => setSearchHint(null), 1600);
                  return;
                }
                setQuery(query.trim());
                setSearchHint(`搜索 “${query.trim()}” · ${filteredItems.length} 项`);
                window.setTimeout(() => setSearchHint(null), 2400);
              }}
              data-testid="mp-search-btn"
            >
              搜索
            </button>
            {searchHint ? (
              <div className="mp-search-hint" data-testid="mp-search-hint" style={{ marginTop: 6, color: '#B8382E' }}>
                {searchHint}
              </div>
            ) : null}
          </div>
          <div className="mp-hot-tags">
            <b>热门标签：</b>
            {['#销售复盘', '#GMV看板', '#审批卡', '#日报'].map((tag) => (
              <button
                key={tag}
                type="button"
                className="mp-hot-tag"
                onClick={() => setQuery(tag.replace(/^#/, ''))}
                data-testid={`mp-tag-${tag}`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mp-main">
        <aside className="mp-side">
          {marketplaceCategories.map((cat) => (
            <div key={cat.id} className="mp-side-group">
              <h4>{cat.label}</h4>
              <button
                type="button"
                className={`mp-side-item${categoryId === cat.id ? ' on' : ''}`}
                onClick={() => setCategoryId(cat.id)}
                data-testid={`mp-cat-${cat.id}`}
              >
                {cat.label}
                <span className="cnt">
                  {cat.id === 'all'
                    ? marketplaceItems.length
                    : marketplaceItems.filter((i) => i.type === cat.id).length}
                </span>
              </button>
            </div>
          ))}
        </aside>

        <div className="mp-content">
          <div className="feat-row">
            <Link
              className="feat-big"
              to={suiteHref}
              data-testid="feat-view-suite"
            >
              <span className="tag tag-red">编辑推荐</span>
              <h3>销售经营全链路卡片套件</h3>
              <p>Metric Card + Trend Chart + Order List，开箱即用。</p>
              <span className="feat-btn">查看套件 →</span>
            </Link>
            <div className="feat-side">
              <h4>本周榜单</h4>
              {featured.map((item, i) => (
                <Link
                  key={item.id}
                  to={item.type === 'plugin' ? `/plugins/${item.id}` : `/components/${item.id}`}
                  className="rank-item"
                  data-testid={`feat-rank-${item.id}`}
                >
                  <span className={`rank-num${i === 0 ? ' top' : ''}`}>{i + 1}</span>
                  <div>
                    <div>{item.name}</div>
                    <small className="mono">{item.id}</small>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="list-head">
            <h2>
              全部资源 <small data-testid="mp-count">{filteredItems.length} 个</small>
              <small data-testid="mp-sort-label" style={{ marginLeft: 8, color: 'var(--color-text-muted, #999)' }}>
                · 按 {sortLabel[sort]} 排序
              </small>
            </h2>
            <div className="filter-row">
              {(
                [
                  ['latest', '最新'],
                  ['popular', '最热'],
                  ['rating', '评分'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`pill${sort === key ? ' on' : ''}`}
                  onClick={() => setSort(key)}
                  data-testid={`mp-sort-${key}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mp-grid">
            {filteredItems.length === 0 ? (
              <div className="mp-empty" data-testid="mp-empty">
                没有匹配 “{query}” 的组件，试试别的关键词
              </div>
            ) : null}
            {filteredItems.map((item, i) => (
              <Link
                key={item.id}
                to={
                  item.type === 'plugin'
                    ? `/plugins/${item.id}`
                    : `/components/${item.id}`
                }
                className="mp-item"
                data-testid={`mp-item-${item.id}`}
              >
                <div className={`cover g${(i % 4) + 1}`}>
                  <div className="cover-mock">📊</div>
                </div>
                <div className="item-body">
                  <div className="item-head-row">
                    <div className="item-icon">📦</div>
                    <div>
                      <div className="item-title">
                        {item.name}
                        <span className="verified">✓</span>
                        <small>{item.id}</small>
                      </div>
                    </div>
                  </div>
                  <div className="item-desc">{item.author}</div>
                  <div className="item-meta">
                    <span>
                      <b>{item.installs.toLocaleString()}</b> 安装
                    </span>
                    <span className="stars">★ {item.rating}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
