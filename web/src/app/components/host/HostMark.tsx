"use client";

import { useState } from "react";
import { useHostColor } from "../../hooks/useOrgColors";
import { shortName } from "../../utils/api/organizations";
import { largeLogo } from "../../utils/logo";
import { hostStyle } from "../../utils/orgColors";

type NumberProps = { id: number; number: string; size: number; className?: string };

/** A course is its number, in its color. */
export function CourseNumber({ id, number, size, className = "" }: NumberProps) {
  const color = useHostColor()(id);
  return (
    <span
      className={`num host-number leading-[1.15] ${className}`}
      style={{ ...hostStyle(color), fontSize: size }}
    >
      {number}
    </span>
  );
}

const initial = (name: string) => name.replace(/^(CMU|The|Carnegie Mellon) /, "")[0] ?? "";

type LogoProps = {
  id: number;
  name: string;
  logo?: string | null;
  size: number;
  /** Where 100px are not enough. */
  isLarge?: boolean;
};

/** A club is its logo. Without one, its first letter on its color. */
export function ClubLogo({ id, name, logo, size, isLarge = false }: LogoProps) {
  const color = useHostColor()(id);
  const [broken, setBroken] = useState<string[]>([]);
  const box = "flex-shrink-0 overflow-hidden rounded-[22%]";
  const src = logo && [isLarge ? largeLogo(logo) : logo, logo].find((url) => !broken.includes(url));
  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className={`${box} bg-white object-contain shadow-[0_0_0_1px_rgb(0_0_0/0.08)]`}
        style={{ width: size, height: size }}
        onError={() => setBroken([...broken, src])}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`num host-full flex items-center justify-center leading-none ${box}`}
      style={{ ...hostStyle(color), width: size, height: size, fontSize: size * 0.42 }}
    >
      {initial(name)}
    </span>
  );
}

type Props = { id: number; name: string; logo?: string | null; size: number };

/** Either, where both are in one list. `size` is the height of a logo. */
export default function HostMark({ id, name, logo, size }: Props) {
  const number = shortName(name);
  return /^\d\d-\d{3}$/.test(number) ? (
    <CourseNumber id={id} number={number} size={Math.max(15, size * 0.55)} />
  ) : (
    <ClubLogo id={id} name={name} logo={logo} size={size} />
  );
}
