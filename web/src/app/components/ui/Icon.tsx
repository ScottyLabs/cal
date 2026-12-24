import type { ReactNode, SVGProps } from "react";

/** Drawn on 16 by 16, all with the same line. */
const SHAPES = {
  calendar: (
    <>
      <rect x="2" y="3" width="12" height="11" rx="1.500" />
      <path d="M2 6.500h12M5.500 1.500v3M10.500 1.500v3" />
    </>
  ),
  course: (
    <>
      <path d="M8 4C6.800 3 5 2.700 2 2.700v9.800c3 0 4.800.3 6 1.300 1.200-1 3-1.300 6-1.300V2.700C11 2.700 9.200 3 8 4Zm0 0v9.800" />
    </>
  ),
  clubs: (
    <>
      <circle cx="6" cy="5.700" r="2.500" />
      <path d="M1.500 13.300c.3-2.600 2.100-4 4.500-4s4.200 1.400 4.500 4M10.500 3.400a2.400 2.400 0 0 1 0 4.600M12.300 9.700c1.300.6 2.100 1.800 2.300 3.600" />
    </>
  ),
  events: (
    <>
      <rect x="2" y="2" width="5" height="7" />
      <rect x="9" y="2" width="5" height="4" />
      <rect x="2" y="11" width="5" height="3" />
      <rect x="9" y="8" width="5" height="6" />
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4.500" />
      <path d="m10.500 10.500 3.500 3.500" />
    </>
  ),
  left: (
    <>
      <path d="M10 3 5 8l5 5" />
    </>
  ),
  right: (
    <>
      <path d="m6 3 5 5-5 5" />
    </>
  ),
  close: (
    <>
      <path d="m3.500 3.500 9 9m0-9-9 9" />
    </>
  ),
  plus: (
    <>
      <path d="M8 3v10M3 8h10" />
    </>
  ),
  check: (
    <>
      <path d="m3 8.500 3.300 3.300L13 5" />
    </>
  ),
  pin: (
    <>
      <path d="M8 14.500s5-4.200 5-8a5 5 0 0 0-10 0c0 3.800 5 8 5 8Z" />
      <circle cx="8" cy="6.500" r="1.600" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.500V8l2.300 1.600" />
    </>
  ),
  people: (
    <>
      <circle cx="8" cy="5.300" r="2.600" />
      <path d="M3 13.800c.3-2.900 2.300-4.300 5-4.300s4.700 1.400 5 4.300" />
    </>
  ),
  moon: (
    <>
      <path d="M13.500 9.700A6 6 0 0 1 6.300 2.500a6 6 0 1 0 7.200 7.200Z" />
    </>
  ),
  fit: (
    <>
      <path d="M2 4.500h12M2 11.500h12M5 7h6v2H5z" />
    </>
  ),
  more: (
    <>
      <path d="M3 8h.01M8 8h.01M13 8h.01" strokeWidth={2.2} />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

type Props = SVGProps<SVGSVGElement> & { name: IconName; size?: number };

/** The icons of the app. They only repeat what is written next to them or in the label of their button. */
export default function Icon({ name, size = 16, className = "", ...props }: Props) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`flex-shrink-0 ${className}`}
      {...props}
    >
      {SHAPES[name]}
    </svg>
  );
}
