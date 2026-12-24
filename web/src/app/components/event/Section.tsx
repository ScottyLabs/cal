import type { ReactNode } from "react";

type Props = {
  title: string;
  /** At the other end of the line. */
  note?: string;
  children: ReactNode;
};

/** One part of an event under its heading. */
export default function Section({ title, note, children }: Props) {
  return (
    <section className="mt-[26px]">
      <h3 className="mb-[9px] flex gap-3 text-[13px] font-[650]">
        <span className="min-w-0 break-words">{title}</span>
        {note && <span className="ml-auto flex-shrink-0 font-normal text-faint">{note}</span>}
      </h3>
      {children}
    </section>
  );
}
