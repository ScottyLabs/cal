import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  /** The one main action of a page or dialog. */
  primary: "bg-ink text-surface hover:opacity-85",
  neutral: "bg-fill text-ink hover:bg-fill-strong",
  /** Toolbars and menus. */
  outline: "text-ink shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.17)] hover:bg-fill",
  /** Is on, in the color of its host: see hostStyle. */
  host: "host-tint hover:opacity-85",
  /** Confirms something that cannot be undone. */
  danger: "bg-now text-white hover:opacity-90",
  quiet: "text-muted hover:bg-fill hover:text-ink",
};

/** 44px on phones, which is what a finger needs. */
const SIZES = {
  sm: "h-8 px-3 max-md:h-11",
  md: "h-9 px-3.5 max-md:h-11",
  /** The main action of a course, club or event. */
  lg: "h-[42px] px-5 text-sm max-md:h-12",
  icon: "h-8 w-8 max-md:h-11 max-md:w-11",
};

type Style = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

/** For links that look like buttons. */
export function buttonClass({ variant = "neutral", size = "md" }: Style = {}) {
  return `inline-flex flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]}`;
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
