import { type HTMLAttributes, useLayoutEffect, useRef } from "react";

interface Props extends HTMLAttributes<HTMLDivElement> {
  text: string;
  register: (el: HTMLDivElement | null) => void;
  "data-placeholder"?: string;
}

export function Editable({ text, register, ...rest }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    if (el.textContent !== text) el.textContent = text;
  });

  return (
    <div
      {...rest}
      ref={(el) => {
        ref.current = el;
        register(el);
      }}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
    />
  );
}
