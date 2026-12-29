import { FILTER_GAP, FilterRow } from "@components/list/Filters";
import OneOf from "@components/ui/OneOf";
import { useAuth } from "~/context/AuthContext";
import { KIND_NAMES } from "../utils/kinds";
import { ALL, type Filter, WHOSE } from "./days";

type Props = { filter: Filter; onChange: (filter: Filter) => void };

/** Whose events, and of which kind: one of each at a time. Pressing it again leaves it. */
export default function EventFilters({ filter, onChange }: Props) {
  const { isSignedIn } = useAuth();
  const { whose, what } = filter;
  const isAll = !whose && !what;
  return (
    <FilterRow>
      <OneOf
        label="Whose events"
        options={{ "": "All", ...(isSignedIn && WHOSE) } as Record<"" | keyof typeof WHOSE, string>}
        value={isAll ? "" : whose}
        onChange={(key) =>
          onChange(key ? { ...filter, whose: key === whose ? undefined : key } : ALL)
        }
        className={FILTER_GAP}
      />
      <OneOf
        label="Kind of event"
        options={KIND_NAMES}
        value={what}
        onChange={(key) => onChange({ ...filter, what: key === what ? undefined : key })}
        className={`${FILTER_GAP} ${isSignedIn ? "" : "-ml-3"}`}
      />
    </FilterRow>
  );
}
