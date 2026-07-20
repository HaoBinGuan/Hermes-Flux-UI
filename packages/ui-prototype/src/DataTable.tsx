import { useMemo, useState, type ReactNode } from "react";

export type DataTableColumn<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /**
   * When provided, the column header becomes a sort toggle. Return a value
   * used for comparison (numbers sort numerically, strings lexically). This is
   * opt-in so existing tables keep rendering as plain, non-sortable tables.
   */
  sortValue?: (row: T) => number | string;
};

export type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /**
   * Optional row click handler. When set, rows become keyboard-focusable
   * buttons-in-disguise (role="button") and expose a hover affordance.
   */
  onRowClick?: (row: T) => void;
  /** Marks the currently active row (e.g. an open detail drawer). */
  isRowActive?: (row: T) => boolean;
  /** testid prefix for rows, so callers can target `${prefix}-${rowKey}`. */
  rowTestId?: (row: T) => string;
};

type SortState = { key: string; dir: "asc" | "desc" } | null;

function compare(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "zh-Hans-CN", { numeric: true });
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  isRowActive,
  rowTestId,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>(null);

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const getVal = col.sortValue;
    const next = [...rows].sort((a, b) => compare(getVal(a), getVal(b)));
    if (sort.dir === "desc") next.reverse();
    return next;
  }, [rows, columns, sort]);

  const toggleSort = (key: string): void => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  };

  return (
    <table className="hf-table">
      <thead>
        <tr>
          {columns.map((col) => {
            const sortable = typeof col.sortValue === "function";
            const active = sort?.key === col.key;
            const arrow = active ? (sort?.dir === "asc" ? " ▲" : " ▼") : "";
            if (!sortable) return <th key={col.key}>{col.header}</th>;
            return (
              <th key={col.key} aria-sort={active ? (sort?.dir === "asc" ? "ascending" : "descending") : "none"}>
                <button
                  type="button"
                  className={`hf-th-sort${active ? " on" : ""}`}
                  data-testid={`sort-${col.key}`}
                  aria-pressed={active}
                  onClick={() => toggleSort(col.key)}
                >
                  {col.header}
                  <span className="hf-th-arrow">{arrow}</span>
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {sortedRows.map((row) => {
          const clickable = typeof onRowClick === "function";
          const activeRow = isRowActive?.(row) ?? false;
          return (
            <tr
              key={rowKey(row)}
              className={`${clickable ? "hf-row-clickable" : ""}${activeRow ? " on" : ""}`.trim() || undefined}
              data-testid={rowTestId?.(row)}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              aria-pressed={clickable ? activeRow : undefined}
              onClick={clickable ? () => onRowClick?.(row) : undefined}
              onKeyDown={
                clickable
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowClick?.(row);
                      }
                    }
                  : undefined
              }
            >
              {columns.map((col) => (
                <td key={col.key}>{col.render(row)}</td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
