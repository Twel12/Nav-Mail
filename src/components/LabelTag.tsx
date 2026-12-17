import type { Label } from "@/types/mail";
import "./LabelTag.css";

export function LabelTag({ label }: { label: Label }) {
  return (
    <span className="label-tag" data-color={label.color}>
      {label.name}
    </span>
  );
}

export function LabelDot({ label }: { label: Label }) {
  return <span className="label-dot" data-color={label.color} />;
}
