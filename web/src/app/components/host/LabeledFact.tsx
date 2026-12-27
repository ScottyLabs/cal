import type { ReactNode } from "react";
import type { Size } from "./HostWeek";

type Props = { size: Size; label: string; children: ReactNode };

/** Something about a course under its name: a line of the key below a map, or a block of the column beside a large week. */
export default function LabeledFact({ size, label, children }: Props) {
  if (size === "page") {
    return (
      <section>
        <h2>{label}</h2>
        {children}
      </section>
    );
  }
  return (
    <div className="flex gap-2.5 text-13 leading-[19px] md:leading-[18px]">
      <h3 className="w-[82px] flex-shrink-0 text-faint max-md:w-[92px]">{label}</h3>
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}
