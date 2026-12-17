import { SIDEBAR_WIDTH } from "./useSidebarWidth";

interface Props {
  width: number;
  onResize: (width: number) => void;
}

const step = 16;

export function SidebarResizer({ width, onResize }: Props) {
  return (
    <div
      className="sidebar__resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_WIDTH.min}
      aria-valuemax={SIDEBAR_WIDTH.max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onResize(e.clientX);
      }}
      onDoubleClick={() => onResize(SIDEBAR_WIDTH.initial)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onResize(width - step);
        if (e.key === "ArrowRight") onResize(width + step);
      }}
    />
  );
}
