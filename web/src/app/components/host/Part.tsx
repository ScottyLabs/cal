import type { ReactNode } from "react";

type Props = {
  title: string;
  /** At the other end of the line. */
  note?: string;
  children: ReactNode;
};

/** One part of what is said about a course or club. */
export default function Part({ title, note, children }: Props) {
  return (
    <section className="mt-[26px]">
      <h2 className="mb-[9px] flex gap-3 text-[13px] font-[650] leading-[18px]">
        {title}
        {note && <span className="ml-auto flex-shrink-0 font-normal text-faint">{note}</span>}
      </h2>
      {children}
    </section>
  );
}
