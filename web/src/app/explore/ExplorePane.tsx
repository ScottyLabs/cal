import type { ReactNode } from "react";
import Link from "next/link";
import { useRememberedScroll } from "../hooks/useRemembered";
import { SearchInput } from "../components/ui/Field";

export type ExploreView = "events" | "clubs";

const VIEWS = [
  { view: "events", label: "Events", href: "/explore" },
  { view: "clubs", label: "Clubs", href: "/explore?view=clubs" },
] as const;

type ExplorePaneProps = {
  view: ExploreView;
  term: string;
  onTermChange: (term: string) => void;
  /** Beside the switch. */
  filter: ReactNode;
  /** Beside the search box. */
  searchFilter?: ReactNode;
  children: ReactNode;
};

/** The switch, search and filters above a list that scrolls. */
export default function ExplorePane({
  view,
  term,
  onTermChange,
  filter,
  searchFilter,
  children,
}: ExplorePaneProps) {
  const scroll = useRememberedScroll(`explore.scroll.${view}`);
  return (
    <div className="flex h-full flex-col">
      <header className="flex-shrink-0 space-y-3 border-b border-line px-4 pb-4 pt-4 md:px-6 md:pt-5">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-2 gap-y-3">
          <h1 className="sr-only">Explore</h1>
          <nav aria-label="Explore" className="flex gap-4 text-xl font-medium">
            {VIEWS.map((item) => (
              <Link
                key={item.view}
                href={item.href}
                replace
                aria-current={item.view === view ? "page" : undefined}
                className={`rounded max-md:py-2 ${item.view === view ? "text-ink" : "text-muted hover:text-ink"}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {filter}
        </div>
        <div className="flex gap-2">
          <SearchInput
            label={`Search ${view}`}
            placeholder={`Search ${view}`}
            className="min-w-0 flex-1"
            value={term}
            onChange={(e) => onTermChange(e.target.value)}
          />
          {searchFilter}
        </div>
      </header>
      <div {...scroll} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 md:px-6">
        {children}
      </div>
    </div>
  );
}

/** Rows under a heading that stays in view. */
export function ListSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="sticky top-0 z-10 -mx-1 bg-surface px-1 pb-1 pt-4 text-sm font-medium text-muted">
        {title}
      </h2>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}
