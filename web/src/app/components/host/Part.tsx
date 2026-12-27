import type { ReactNode } from "react";

type Props = {
  title: string;
  /** At the other end of the line: more about it, or what to do with it. */
  note?: ReactNode;
  children: ReactNode;
};

/** One part of what is said about a course or club. */
export default function Part({ title, note, children }: Props) {
  return (
    <section className="mt-[26px]">
      <div className="mb-[9px] flex gap-3 text-13 leading-[18px]">
        <h2 className="font-semibold">{title}</h2>
        {note && <span className="ml-auto flex-shrink-0 text-faint">{note}</span>}
      </div>
      {children}
    </section>
  );
}
