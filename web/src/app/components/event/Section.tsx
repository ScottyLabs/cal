import type { ReactNode } from "react";

type Props = { title: string; /** At the other end of the title. */ note?: string; children: ReactNode };

/** One part of an event under its heading. */
export default function Section({ title, note, children }: Props) {
  return (
    <section className="mt-[26px]">
      <h3 className="mb-[9px] flex font-[650]">
        {title}
        {note && <span className="ml-auto pl-3 text-right font-normal text-faint">{note}</span>}
      </h3>
      {children}
    </section>
  );
}
