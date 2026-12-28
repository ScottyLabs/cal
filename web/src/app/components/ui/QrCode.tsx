import type { ComponentProps } from "react";
import { encode } from "uqr";

type Props = Omit<ComponentProps<"svg">, "children"> & { link: string; label: string };

/** Its squares, in the color of the text around it. It needs an empty edge four squares wide. */
export default function QrCode({ link, label, ...props }: Props) {
  const { data, size } = encode(link, { border: 0, ecc: "M" });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      {...props}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
