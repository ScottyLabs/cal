import type { ComponentProps } from "react";

const VARIANTS = {
  /** The one main action of a page or dialog. */
  primary: "bg-ink font-semibold text-surface hover:opacity-85",
  neutral: "bg-fill font-semibold text-ink hover:bg-fill-strong",
  outline: "font-semibold text-ink shadow-outline hover:bg-fill",
  /** Confirms something that cannot be undone. */
  danger: "bg-now font-semibold text-surface hover:opacity-90",
  /** In a toolbar. */
  quiet: "font-medium text-ink hover:bg-fill",
  /** Closes or opens something, next to what matters more. */
  faint: "font-medium text-faint hover:bg-fill hover:text-ink",
  /** Is on, in the color of its host: see hostStyle. */
  host: "host-tint font-semibold hover:opacity-85",
  /** A value in a form: black once it is chosen. */
  chip: "bg-fill font-medium text-ink hover:bg-fill-strong aria-pressed:bg-ink aria-pressed:text-surface",
  /** Goes to an event. */
  go: "font-semibold text-ink shadow-outline hover:bg-ink hover:text-surface",
};

const SIZES = {
  sm: "h-8 rounded-control px-[11px] max-md:h-10",
  md: "h-8 rounded-control px-[13px] max-md:h-10",
  /** The main action of a panel or page. */
  lg: "h-[42px] rounded-control px-[15px] text-14 max-md:h-12 max-md:text-15",
  icon: "h-8 w-8 rounded-control max-md:h-10 max-md:w-10",
  /** Only for going to something. */
  pill: "h-8 rounded-full px-[13px] text-13 max-md:h-10 max-md:px-[17px] max-md:text-14",
};

type Style = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

/** For links that look like buttons. */
export function buttonClass({ variant = "neutral", size = "md" }: Style = {}) {
  return `forced-colors:border inline-flex flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]}`;
}

export default function Button({
  variant,
  size,
  className = "",
  ...props
}: ComponentProps<"button"> & Style) {
  return (
    <button type="button" className={`${buttonClass({ variant, size })} ${className}`} {...props} />
  );
}
