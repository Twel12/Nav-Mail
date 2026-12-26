import type { ReactNode } from "react";
import "./Peek.css";

export function PeekCard({ children }: { children: ReactNode }) {
  return (
    <div className="peek-card">
      <div className="peek-card__girl" />
      <div className="peek-card__body">{children}</div>
    </div>
  );
}
