import type { ReactNode } from "react";

export type ThreeColumnVariant = "260-1-380" | "280-1-320";

export type ThreeColumnShellProps = {
  variant?: ThreeColumnVariant;
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
  className?: string;
};

export function ThreeColumnShell({
  variant = "260-1-380",
  left,
  center,
  right,
  className,
}: ThreeColumnShellProps) {
  const colClass =
    variant === "280-1-320" ? "hf-three-col--280-1-320" : "hf-three-col--260-1-380";
  return (
    <div className={`hf-three-col ${colClass}${className ? ` ${className}` : ""}`}>
      {left}
      {center}
      {right}
    </div>
  );
}
