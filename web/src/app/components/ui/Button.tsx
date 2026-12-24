import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  /** The one main action of a page or dialog. */
  primary: "bg-accent text-white hover:bg-accent-hover",
  neutral: "bg-fill text-ink hover:bg-fill-strong",
  /** Toolbars and menus. */
  outline: "border border-line bg-surface text-ink hover:bg-fill",
  /** Confirms something that cannot be undone. */
  danger: "bg-danger text-white hover:opacity-90",
  quiet: "text-muted hover:bg-fill hover:text-ink",
};

const SIZES = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-3.5 text-sm",
  icon: "h-8 w-8",
};

type Style = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

/** For links that look like buttons. */
export function buttonClass({ variant = "neutral", size = "md" }: Style = {}) {
  return `inline-flex flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]}`;
}

export default function Button({
  variant,
  size,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & Style) {
  return (
    <button type="button" className={`${buttonClass({ variant, size })} ${className}`} {...props} />
  );
}
