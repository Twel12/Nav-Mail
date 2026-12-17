import { useEffect, useState } from "react";

export type Layout = "split" | "full";

const storageKey = "layout";

function savedLayout(): Layout {
  return localStorage.getItem(storageKey) === "full" ? "full" : "split";
}

export function useLayout() {
  const [layout, setLayout] = useState(savedLayout);

  useEffect(() => {
    localStorage.setItem(storageKey, layout);
  }, [layout]);

  const toggleLayout = () => setLayout((current) => (current === "split" ? "full" : "split"));
  return { layout, setLayout, toggleLayout };
}
