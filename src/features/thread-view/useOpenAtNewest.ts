import { useEffect, useRef } from "react";

export function useOpenAtNewest(enabled: boolean) {
  const scroller = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const enabledOnOpen = useRef(enabled);

  useEffect(() => {
    if (!enabledOnOpen.current) return;
    const view = scroller.current!;
    let placed = view.scrollTop;

    const stop = () => {
      observer.disconnect();
      view.removeEventListener("scroll", stopIfMoved);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
    const stopIfMoved = () => {
      if (Math.abs(view.scrollTop - placed) > 1) stop();
    };
    const place = () => {
      const message = newest.current;
      if (!message) return;
      const top = view.getBoundingClientRect().top - view.scrollTop;
      const offset = (element: Element) => element.getBoundingClientRect().top - top;
      if (offset(message) <= view.clientHeight / 3) return;
      view.scrollTop = offset(message.previousElementSibling!);
      placed = view.scrollTop;
    };

    const observer = new ResizeObserver(place);
    observer.observe(view.firstElementChild!);
    view.addEventListener("scroll", stopIfMoved);
    window.addEventListener("pointerdown", stop);
    window.addEventListener("keydown", stop);
    place();
    return stop;
  }, []);

  return { scroller, newest };
}
