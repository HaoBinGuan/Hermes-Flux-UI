import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface HeatmapCell extends Record<string, unknown> {
  row: string;
  col: string;
  value: number;
}

export interface HeatmapProps extends Record<string, unknown> {
  title?: string;
  rows: string[];
  cols: string[];
  cells: HeatmapCell[];
  min?: number;
  max?: number;
  loading?: boolean;
}

function bandFor(v: number, lo: number, hi: number): number {
  if (hi === lo) return 0;
  return Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
}

/**
 * chart.heatmap · categorical 2D density map. Emits `cell.select` with the
 * row/col/value payload so the agent can zoom into a cell.
 */
export const Heatmap: FluxReactComponent<HeatmapProps> = ({ props, context }) => {
  const { title, rows = [], cols = [], cells = [], min, max, loading } = props;
  if (loading) {
    return (
      <div className="flux-heatmap flux-heatmap--loading" data-testid="heatmap-loading">
        Loading…
      </div>
    );
  }
  if (rows.length === 0 || cols.length === 0) {
    return (
      <div className="flux-heatmap flux-heatmap--empty" data-testid="heatmap-empty">
        暂无数据
      </div>
    );
  }
  const values = cells.map((c) => c.value);
  const lo = typeof min === 'number' ? min : Math.min(0, ...values);
  const hi = typeof max === 'number' ? max : Math.max(1, ...values);
  const cellMap = new Map<string, HeatmapCell>();
  for (const c of cells) cellMap.set(`${c.row}::${c.col}`, c);
  return (
    <div className="flux-heatmap" data-testid="flux-heatmap">
      {title ? <div className="flux-heatmap__title">{title}</div> : null}
      <div
        className="flux-heatmap__grid"
        style={{ gridTemplateColumns: `auto repeat(${cols.length}, minmax(0, 1fr))` }}
      >
        <div />
        {cols.map((c) => (
          <div key={c} className="flux-heatmap__col-head">
            {c}
          </div>
        ))}
        {rows.map((r) => (
          <RowLine
            key={r}
            row={r}
            cols={cols}
            cellMap={cellMap}
            lo={lo}
            hi={hi}
            onSelect={(row, col, value) => context.emit('cell.select', { row, col, value })}
          />
        ))}
      </div>
    </div>
  );
};

function RowLine({
  row,
  cols,
  cellMap,
  lo,
  hi,
  onSelect,
}: {
  row: string;
  cols: string[];
  cellMap: Map<string, HeatmapCell>;
  lo: number;
  hi: number;
  onSelect: (row: string, col: string, value: number) => void;
}) {
  return (
    <>
      <div className="flux-heatmap__row-head">{row}</div>
      {cols.map((col) => {
        const cell = cellMap.get(`${row}::${col}`);
        const v = cell?.value ?? 0;
        const t = bandFor(v, lo, hi);
        return (
          <button
            key={col}
            type="button"
            className="flux-heatmap__cell"
            data-testid={`heatmap-cell-${row}-${col}`}
            style={{ background: `rgba(225, 37, 27, ${t.toFixed(3)})` }}
            onClick={() => onSelect(row, col, v)}
            aria-label={`${row} · ${col}: ${v}`}
          >
            {v}
          </button>
        );
      })}
    </>
  );
}

Heatmap.displayName = 'Heatmap';
