import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/cx";
import "./Button.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost";
}

export function Button({ variant = "ghost", className, ...rest }: Props) {
  return (
    <button type="button" className={cx("button", `button--${variant}`, className)} {...rest} />
  );
}
