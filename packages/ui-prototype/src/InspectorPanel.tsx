import { useState, type ReactNode } from "react";

export type InspectorTab = {
  id: string;
  label: string;
  content: ReactNode;
};

export type InspectorPanelProps = {
  title?: string;
  tabs: InspectorTab[];
  defaultTabId?: string;
  streamLog?: ReactNode;
};

export function InspectorPanel({
  title = "Inspector",
  tabs,
  defaultTabId,
  streamLog,
}: InspectorPanelProps) {
  const [activeId, setActiveId] = useState(defaultTabId ?? tabs[0]?.id ?? "");
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <aside className="hf-inspector" data-testid="inspector">
      <div className="hf-insp-head">{title}</div>
      <div className="hf-insp-tabs" role="tablist" data-testid="inspector-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeId === tab.id}
            className={`hf-insp-tab${activeId === tab.id ? " on" : ""}`}
            data-testid={`insp-tab-${tab.id}`}
            onClick={() => setActiveId(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="hf-insp-body" role="tabpanel" data-testid={`insp-panel-${active?.id ?? 'none'}`}>
        {active?.content}
      </div>
      {streamLog ? <div className="hf-stream-log">{streamLog}</div> : null}
    </aside>
  );
}
