import type { ReactNode } from "react";

type Props = { title?: string; className?: string; children: ReactNode };

/** A part of a list, under its heading if it needs one. */
export default function ListSection({ title, className = "", children }: Props) {
  return (
    <section className={`px-[22px] max-md:px-[18px] ${className}`}>
      {title && (
        <h2 className="pb-3 pt-6 text-[15px] font-[650] tracking-[-0.01em] max-md:pb-2.5 max-md:pt-5">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}
