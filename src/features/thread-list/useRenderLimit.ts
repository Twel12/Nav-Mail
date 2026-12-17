import { type RefObject, useEffect, useRef, useState } from "react";

export const RENDER_PAGE = 50;

export function useRenderLimit(
  root: RefObject<HTMLElement | null>,
  total: number,
  keepIndex: number,
) {
  const [limit, setLimit] = useState(RENDER_PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const count = Math.min(total, Math.max(limit, keepIndex + 1 + RENDER_PAGE / 5));

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setLimit(count + RENDER_PAGE);
      },
      { root: root.current, rootMargin: "800px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [root, count]);

  return { count, sentinel };
}
