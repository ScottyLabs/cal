import type { ReactNode } from "react";

type Props = {
  /** Left out where what is above says it already. */
  title?: string;
  /** At the other end of the line: more about it, or what to do with it. */
  note?: ReactNode;
  children: ReactNode;
};

/** One part of a panel or page, under its heading. */
export default function Part({ title, note, children }: Props) {
  return (
    <section className="mt-[26px] first:mt-0">
      {title && (
        <div className="mb-[9px] flex items-baseline gap-3">
          <h2 className="heading">{title}</h2>
          {note && <span className="ml-auto flex-shrink-0 text-faint">{note}</span>}
        </div>
      )}
      {children}
    </section>
  );
}
