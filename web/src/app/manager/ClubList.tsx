import { useState } from "react";
import Link from "next/link";
import { SearchInput } from "@components/ui/Field";
import type { Org } from "../utils/types";

const SEARCH_FROM = 10;

export default function ClubList({ clubs, selectedId }: { clubs: Org[]; selectedId?: number }) {
  const [search, setSearch] = useState("");
  const found = clubs.filter((club) => club.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <nav aria-label="Clubs you manage" className="px-4 py-5 md:px-6">
      <h2 className="text-sm font-medium text-muted">Clubs you manage</h2>
      {clubs.length >= SEARCH_FROM && (
        <SearchInput
          label="Search clubs"
          placeholder="Search clubs"
          className="mt-3"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <ul className="-mx-3 mt-3">
        {found.map((club) => (
          <li key={club.id}>
            <Link
              href={`/manager?org=${club.id}`}
              aria-current={club.id === selectedId ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-sm md:min-h-10 ${
                club.id === selectedId ? "bg-fill font-medium" : "hover:bg-fill"
              }`}
            >
              {club.name}
            </Link>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="text-sm text-muted">No club has that name.</p>}
    </nav>
  );
}
