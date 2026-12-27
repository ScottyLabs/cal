import type { ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

type Props = { icon: IconName; title?: ReactNode; children?: ReactNode };

/** When, where or who: an icon, what it is in black, and more about it in gray. */
export default function Fact({ icon, title, children }: Props) {
  return (
    <div className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
      <Icon name={icon} className="mt-px text-faint" />
      <div className="min-w-0 break-words text-muted">
        {title && <b className="block font-semibold text-ink">{title}</b>}
        {children}
      </div>
    </div>
  );
}
