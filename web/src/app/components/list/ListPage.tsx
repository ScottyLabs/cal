"use client";

import type { ReactNode } from "react";
import { useRememberedScroll } from "../../hooks/useRemembered";
import { PhoneAccount } from "../frame/Account";
import CampusTime from "../ui/CampusTime";
import { SearchInput } from "../ui/Field";

type Props = {
  title: string;
  /** After the title: the semester, or how many there are. */
  detail?: ReactNode;
  /** Other ways to see the same, beside the title. */
  views?: ReactNode;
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
  /** What is shown says when things are. */
  hasTimes?: boolean;
  /** What is shown takes at least the height there is. */
  isFull?: boolean;
  children: ReactNode;
};

/** Everything of one kind, with a search that stays in reach. */
export default function ListPage(props: Props) {
  const { title, detail, views, back, search, action, filters, view, hasTimes, isFull, children } =
    props;
  const scroll = useRememberedScroll(`scroll.${view}`);
  return (
    <div
      {...scroll}
      className={`relative no-scrollbar h-full min-w-0 flex-1 overflow-y-auto ${isFull ? "flex flex-col" : ""}`}
    >
      <header className="sticky top-0 z-10 flex-shrink-0 border-b border-line bg-surface">
        <div
          className={`relative flex min-h-[60px] items-center gap-1 pl-[22px] pr-4 max-md:min-h-14 max-md:pl-[18px] max-md:pr-2 ${back ? "max-md:flex-wrap max-md:pb-2.5 max-md:pt-3" : ""}`}
        >
          <h1
            className={`title ${views ? "flex-shrink-0" : "mr-auto min-w-0"} ${back ? "max-md:basis-full" : ""}`}
          >
            {title}
            {detail !== undefined && (
              <span className={`ml-[7px] font-normal text-faint ${back ? "" : "max-md:hidden"}`}>
                {detail}
              </span>
            )}
          </h1>
          {views}
          {back}
          <SearchInput
            label={search.label}
            placeholder={search.placeholder}
            className={`w-[220px] min-w-[120px] max-md:w-[164px] max-md:min-w-[76px] ${views ? "search-folds max-md:ml-auto max-md:focus-within:absolute max-md:focus-within:inset-x-[18px] max-md:focus-within:z-10 max-md:focus-within:w-auto max-md:focus-within:bg-surface" : "max-md:ml-2"}`}
            autoComplete="off"
            value={search.term}
            onChange={(e) => search.onChange(e.target.value)}
          />
          {action}
          <PhoneAccount />
        </div>
        {filters}
      </header>
      {hasTimes && <CampusTime className="block flex-shrink-0 px-[22px] pt-3 max-md:px-[18px]" />}
      <div className={isFull ? "flex flex-[1_0_auto] flex-col" : ""}>{children}</div>
    </div>
  );
}
