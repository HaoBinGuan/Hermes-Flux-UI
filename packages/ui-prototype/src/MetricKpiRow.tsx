export type KpiItem = {
  label: string;
  value: string;
  trend?: string;
  highlight?: boolean;
};

export type MetricKpiRowProps = {
  items: KpiItem[];
};

export function MetricKpiRow({ items }: MetricKpiRowProps) {
  return (
    <div className="hf-kpi-row">
      {items.map((item) => (
        <div key={item.label} className={`hf-kpi${item.highlight ? " hi" : ""}`}>
          <div className="lbl">{item.label}</div>
          <div className="val">
            {item.value}
            {item.trend ? (
              <span style={{ fontSize: 12, marginLeft: 6, fontWeight: 500 }}>{item.trend}</span>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
