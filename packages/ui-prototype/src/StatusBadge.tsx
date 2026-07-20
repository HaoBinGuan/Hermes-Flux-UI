export type StatusKind = "reviewing" | "passed" | "published" | "fail";

export type StatusBadgeProps = {
  kind: StatusKind;
  label: string;
};

export function StatusBadge({ kind, label }: StatusBadgeProps) {
  return (
    <span className={`hf-status hf-status--${kind}`}>
      <span className="hf-status-dot" aria-hidden />
      {label}
    </span>
  );
}
