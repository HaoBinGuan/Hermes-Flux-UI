import type { ReactNode } from "react";

export type SideNavItem = {
  id: string;
  label: string;
  icon?: string;
};

export type SideNavGroup = {
  title: string;
  items: SideNavItem[];
};

export type SideNavProps = {
  brand?: string;
  brandTag?: string;
  groups: SideNavGroup[];
  activeId?: string;
  onSelect?: (id: string) => void;
  footer?: ReactNode;
};

export function SideNav({
  brand = "Flux Devs",
  brandTag = "开发者",
  groups,
  activeId,
  onSelect,
  footer,
}: SideNavProps) {
  return (
    <aside className="hf-side-nav">
      <div className="hf-side-nav-brand">
        <div className="brand-mark">HF</div>
        {brand}
        {brandTag ? <span className="hf-side-nav-tag">{brandTag}</span> : null}
      </div>
      {groups.map((group) => (
        <div key={group.title}>
          <div className="hf-side-nav-title">{group.title}</div>
          {group.items.map((item) => (
            <div
              key={item.id}
              className={`hf-side-nav-item${activeId === item.id ? " on" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelect?.(item.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onSelect?.(item.id);
              }}
            >
              {item.icon ? <span>{item.icon}</span> : null}
              {item.label}
            </div>
          ))}
        </div>
      ))}
      {footer ? <div className="hf-side-nav-foot">{footer}</div> : null}
    </aside>
  );
}
