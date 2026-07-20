import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { SideNav } from "@hermes-flux/ui-prototype";
import type { SideNavGroup } from "@hermes-flux/ui-prototype";

const NAV_GROUPS: SideNavGroup[] = [
  {
    title: "工作台",
    items: [
      { id: "overview", label: "概览", icon: "🏠" },
      { id: "components", label: "我的组件", icon: "🧩" },
      { id: "templates", label: "模板中心", icon: "🧱" },
      { id: "plugins", label: "我的插件", icon: "🔌" },
      { id: "override", label: "Dev Override", icon: "🧪" },
    ],
  },
  {
    title: "发布",
    items: [
      { id: "submissions", label: "提交与审核", icon: "📤" },
      { id: "canary", label: "灰度与回滚", icon: "🚀" },
      { id: "history", label: "发布历史", icon: "📜" },
    ],
  },
  {
    title: "数据",
    items: [
      { id: "stats", label: "调用统计", icon: "📊" },
      { id: "errors", label: "错误监控", icon: "🐞" },
      { id: "feedback", label: "用户反馈", icon: "👥" },
    ],
  },
  {
    title: "工具",
    items: [
      { id: "cli", label: "CLI 令牌", icon: "⚙️" },
      { id: "docs", label: "文档中心", icon: "📚" },
    ],
  },
];

type AdminLayoutProps = {
  activeId: string;
  onSelect: (id: string) => void;
  children: ReactNode;
};

export function AdminLayout({ activeId, onSelect, children }: AdminLayoutProps) {
  return (
    <div className="v05-shell">
      <SideNav
        groups={NAV_GROUPS}
        activeId={activeId}
        onSelect={onSelect}
        footer={
          <>
            <div className="v05-avatar">张</div>
            <div>
              <div>张伟</div>
              <div className="v05-user-meta">京东零售 · 开发者</div>
            </div>
          </>
        }
      />
      <main className="v05-content">{children}</main>
    </div>
  );
}

export function AdminTopLinks() {
  return (
    <div className="v05-top-links">
      <Link to="/devcenter">开发者中心</Link>
      <Link to="/observatory">观测大屏</Link>
    </div>
  );
}
