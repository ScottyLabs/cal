import { useEffect } from "react";
import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useResource } from "../../hooks/useResource";
import { shortName } from "../../utils/api/organizations";
import { getAdminCategories } from "../../utils/api/users";
import { groupBy } from "../../utils/helpers";
import type { CategoryOrg } from "../../utils/types";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import { inputClass } from "../ui/Field";
import { LoadError } from "../ui/States";

const CHOICE =
  "flex h-[30px] min-w-0 items-center gap-[7px] rounded font-medium text-faint aria-pressed:font-[650] aria-pressed:text-ink [&[aria-pressed=false]>:first-child]:opacity-45 max-md:h-11";

type MarkProps = { id: number; name: string };

/** A course by its number, a club by its logo and name. */
export function HostName({ id, name }: MarkProps) {
  const { clubs } = useSchedule();
  const number = shortName(name);
  if (number !== name) return <CourseNumber id={id} number={number} size={16} />;
  return (
    <>
      <ClubLogo
        id={id}
        name={name}
        logo={clubs.find((club) => club.org_id === id)?.logo}
        size={22}
      />
      <span className="truncate">{name}</span>
    </>
  );
}

type Props = { value?: CategoryOrg; onChange: (category?: CategoryOrg) => void };

/** As whom: a club or course that the person runs, or themselves. Not there for someone who runs none. */
export default function DraftHosts({ value, onChange }: Props) {
  const { data, error, retry } = useResource(getAdminCategories, "");
  const { suggestHost } = useDraft();

  // Someone who runs one club mostly hosts for it. With more of them, any would be a guess.
  useEffect(() => {
    const clubs = groupBy(data ?? [], ({ org_id }) => org_id)
      .map(([first]) => first!)
      .filter(({ organization_name: name }) => shortName(name) === name);
    if (clubs.length === 1) suggestHost(clubs[0]!);
  }, [data, suggestHost]);

  if (error) return <LoadError onRetry={retry}>Could not load the clubs you run.</LoadError>;
  // The one it was started for is there from the start.
  const categories = data ?? (value ? [value] : []);
  if (categories.length === 0) return null;
  // An event goes in the first category of its host, unless another is chosen.
  const hosts = groupBy(categories, ({ org_id }) => org_id)
    .map(([first]) => first!)
    .sort((a, b) => a.organization_name.localeCompare(b.organization_name));
  const own = categories.filter(({ org_id }) => org_id === value?.org_id);

  return (
    <>
      <div role="group" aria-label="Host" className="flex flex-wrap gap-x-3.5 pt-1.5">
        {hosts.map((category) => (
          <button
            key={category.org_id}
            type="button"
            aria-pressed={category.org_id === value?.org_id}
            className={CHOICE}
            onClick={() => onChange(category)}
          >
            <HostName id={Number(category.org_id)} name={category.organization_name} />
          </button>
        ))}
        <button
          type="button"
          aria-pressed={!value}
          className={CHOICE}
          onClick={() => onChange(undefined)}
        >
          <ClubLogo id={0} name="You" size={22} />
          You
        </button>
      </div>
      {own.length > 1 && (
        <select
          aria-label="Category"
          className={`${inputClass} mt-1.5`}
          value={value!.id}
          onChange={(e) => onChange(own.find(({ id }) => id === Number(e.target.value)))}
        >
          {own.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
    </>
  );
}
