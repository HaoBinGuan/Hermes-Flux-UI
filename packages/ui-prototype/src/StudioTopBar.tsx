import type { ReactNode } from "react";

export type StudioTopBarProps = {
  breadcrumb?: string[];
  title?: string;
  tools?: ReactNode;
  saveLabel?: string;
};

export function StudioTopBar({
  breadcrumb = [],
  title,
  tools,
  saveLabel,
}: StudioTopBarProps) {
  return (
    <header className="hf-studio-top">
      <div className="brand-mark">HF</div>
      <div className="hf-studio-top-breadcrumb">
        {breadcrumb.map((part, i) => (
          <span key={part}>
            {i > 0 ? " / " : null}
            {i === breadcrumb.length - 1 ? <strong>{part}</strong> : part}
          </span>
        ))}
        {title ? <strong>{title}</strong> : null}
      </div>
      <div className="hf-studio-top-tools">
        {tools}
        {saveLabel ? <span className="hf-studio-save">{saveLabel}</span> : null}
      </div>
    </header>
  );
}
