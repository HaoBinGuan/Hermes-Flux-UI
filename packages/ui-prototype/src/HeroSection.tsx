import type { ReactNode } from "react";

export type HeroSectionProps = {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  cta?: ReactNode;
  children?: ReactNode;
};

export function HeroSection({ eyebrow, title, lead, cta, children }: HeroSectionProps) {
  return (
    <section className="hf-hero">
      {eyebrow ? <div className="hf-hero-eyebrow">{eyebrow}</div> : null}
      <h1>{title}</h1>
      {lead ? <p className="hf-hero-lead">{lead}</p> : null}
      {cta ? <div className="hf-hero-cta">{cta}</div> : null}
      {children}
    </section>
  );
}
