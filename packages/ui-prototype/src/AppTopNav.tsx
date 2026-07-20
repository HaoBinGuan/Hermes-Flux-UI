import type { ReactNode } from "react";

export type NavLink = { label: string; href: string; active?: boolean };

export type AppTopNavProps = {
  brand?: string;
  links?: NavLink[];
  right?: ReactNode;
};

export function AppTopNav({
  brand = "Hermes-Flux UI",
  links = [],
  right,
}: AppTopNavProps) {
  return (
    <nav className="hf-nav">
      <div className="hf-nav-inner">
        <div className="hf-nav-brand">
          <div className="brand-mark">HF</div>
          {brand}
        </div>
        <div className="hf-nav-menu">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={link.active ? "active" : undefined}
            >
              {link.label}
            </a>
          ))}
        </div>
        <div className="hf-nav-right">{right}</div>
      </div>
    </nav>
  );
}
