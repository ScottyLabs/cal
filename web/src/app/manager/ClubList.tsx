import { useState } from "react";
import Link from "next/link";
import HostMark from "@components/host/HostMark";
import { SearchInput } from "@components/ui/Field";
import { shortName } from "../utils/api/organizations";
import type { Org } from "../utils/types";
import { kindOf } from "./parts";

const SEARCH_FROM = 10;

/** The clubs and courses the person runs. */
export default function ClubList({ clubs, selectedId }: { clubs: Org[]; selectedId?: number }) {
  const [search, setSearch] = useState("");
  const found = clubs.filter((club) => club.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <nav aria-label="Your pages" className="md:sticky md:top-[84px] md:self-start">
      <h2 className="text-12 text-faint max-md:text-13">Your pages</h2>
      {clubs.length >= SEARCH_FROM && (
        <SearchInput
          label="Search your pages"
          placeholder="Search"
          className="mt-2"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <ul className="relative no-scrollbar -mx-2 mt-1.5 md:max-h-[calc(100dvh-160px)] md:overflow-y-auto">
        {found.map((club) => (
          <li key={club.id}>
            <Link
              href={`/manager?org=${club.id}`}
              aria-current={club.id === selectedId ? "page" : undefined}
              className="flex min-h-10 items-center gap-2.5 rounded-control px-2 py-1.5 font-semibold hover:bg-fill aria-[current=page]:bg-fill-strong max-md:min-h-12"
            >
              <HostMark id={club.id} name={club.name} logo={club.logo} size={26} />
              <span className="min-w-0 truncate">
                {kindOf(club) === "course"
                  ? club.name.slice(shortName(club.name).length + 1)
                  : club.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="mt-2 text-muted">No results</p>}
    </nav>
  );
}
