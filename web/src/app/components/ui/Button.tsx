import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  /** The one main action of a page or dialog. */
  primary: "bg-ink font-semibold text-surface hover:opacity-85",
  neutral: "bg-fill font-semibold text-ink hover:bg-fill-strong",
  outline: "font-semibold text-ink shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.16)] hover:bg-fill",
  /** Is on, in the color of its host: see hostStyle. */
  host: "host-tint font-semibold hover:opacity-85",
  /** Confirms something that cannot be undone. */
  danger: "bg-now font-semibold text-white hover:opacity-90",
  /** In a toolbar. */
  quiet: "font-[550] text-ink hover:bg-fill",
  /** Closes or opens something, next to what matters more. */
  faint: "font-[550] text-faint hover:bg-fill hover:text-ink",
  /** Goes to an event. */
  go: "font-semibold text-ink shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.16)] hover:bg-ink hover:text-surface",
};

const SIZES = {
  sm: "h-8 rounded-[7px] px-[11px] max-md:h-10",
  md: "h-8 rounded-[7px] px-[13px] max-md:h-10",
  /** The main action of a panel or page. */
  lg: "h-[42px] rounded-[7px] px-[15px] text-sm max-md:h-12 max-md:text-[15px]",
  icon: "h-8 w-8 rounded-[7px] max-md:h-10 max-md:w-10",
  go: "h-[29px] rounded-[15px] px-[13px] text-[12.5px] max-md:h-9 max-md:rounded-[18px] max-md:px-[17px] max-md:text-sm",
};

type Style = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

/** For links that look like buttons. */
export function buttonClass({ variant = "neutral", size = "md" }: Style = {}) {
  return `inline-flex flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]}`;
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
