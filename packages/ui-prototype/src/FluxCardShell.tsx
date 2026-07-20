import type { ReactNode } from 'react';

export type FluxCardShellProps = {
  title: string;
  source?: string;
  children: ReactNode;
  actions?: ReactNode;
};

/** v02 原型 flux-card 视觉壳：fc-head / fc-metric-row / fc-actions */
export function FluxCardShell({ title, source, children, actions }: FluxCardShellProps) {
  return (
    <div className="flux-card">
      <div className="fc-head">
        <div className="fc-title">{title}</div>
        {source ? <div className="fc-src">{source}</div> : null}
      </div>
      {children}
      {actions ? <div className="fc-actions">{actions}</div> : null}
    </div>
  );
}
