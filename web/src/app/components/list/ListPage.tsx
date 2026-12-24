"use client";

import type { ReactNode } from "react";
import { useRememberedScroll } from "../../hooks/useRemembered";
import { SearchInput } from "../ui/Field";

type Props = {
  title: string;
  /** After the title: the semester, or how many there are. */
  detail?: ReactNode;
  /** The way back to all of them, when this is a part. On a phone the title then has its own line. */
  back?: ReactNode;
  search: {
    label: string;
    placeholder: string;
    term: string;
    onChange: (term: string) => void;
  };
  action?: ReactNode;
  filters?: ReactNode;
  /** What is shown: the list, the filter and the search. Each has its own place in the scroll. */
  view: string;
  children: ReactNode;
};

/** Everything of one kind, with a search that stays in reach. */
export default function ListPage(props: Props) {
  const { title, detail, back, search, action, filters, view, children } = props;
  const scroll = useRememberedScroll(`scroll.${view}`);
  return (
    <div {...scroll} className="no-scrollbar h-full overflow-y-auto">
      <header className="sticky top-0 z-10 border-b border-line bg-surface">
        <div
          className={`flex min-h-[60px] items-center gap-1 pl-[22px] pr-4 max-md:min-h-14 max-md:pl-[18px] max-md:pr-[18px] ${back ? "max-md:flex-wrap max-md:pb-2.5 max-md:pt-3" : ""}`}
        >
          <h1
            className={`title mr-auto min-w-0 max-md:text-[26px] ${back ? "max-md:basis-full" : ""}`}
          >
            {title}
            {detail !== undefined && (
              <span className={`ml-[7px] font-normal text-faint ${back ? "" : "max-md:hidden"}`}>
                {detail}
              </span>
            )}
          </h1>
          {back}
          <SearchInput
            label={search.label}
            placeholder={search.placeholder}
            className="w-[220px] min-w-[120px] max-md:ml-auto max-md:w-[150px] [&>input]:h-[34px] [&>input]:min-h-0 [&>input]:py-0 [&>input]:pl-[34px] [&>input]:pr-2.5 [&>svg]:left-2.5"
            autoComplete="off"
            value={search.term}
            onChange={(e) => search.onChange(e.target.value)}
          />
          {action}
        </div>
        {filters}
      </header>
      <div>{children}</div>
    </div>
  );
}
