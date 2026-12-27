import { useEffect } from "react";
import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useResource } from "../../hooks/useResource";
import { shortName } from "../../utils/api/organizations";
import { loadClubNames } from "../../utils/names";
import { getMyCategories } from "../../utils/api/users";
import { groupBy } from "../../utils/helpers";
import type { CategoryOrg } from "../../utils/types";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import { inputClass } from "../ui/Field";
import { LoadError } from "../ui/States";

const CHOICE =
  "flex h-[30px] min-w-0 items-center gap-[7px] rounded font-medium text-faint aria-pressed:font-semibold aria-pressed:text-ink [&[aria-pressed=false]>:first-child]:opacity-45 max-md:h-11";

type MarkProps = { id: number; name: string };

const loadLogos = async () => new Map((await loadClubNames()).map(({ id, logo }) => [id, logo]));

/** Of any club, also one that the person does not follow. */
export function useLogo(id: number) {
  const { clubs } = useSchedule();
  const { data } = useResource(loadLogos, "");
  return clubs.find(({ org_id }) => org_id === id)?.logo ?? data?.get(id);
}

/** A course by its number, a club by its logo and name. */
export function HostName({ id, name }: MarkProps) {
  const logo = useLogo(id);
  const number = shortName(name);
  if (number !== name) return <CourseNumber id={id} number={number} size={16} />;
  return (
    <>
      <ClubLogo id={id} name={name} logo={logo} size={22} />
      <span className="truncate">{name}</span>
    </>
  );
}

type Props = { value?: CategoryOrg; onChange: (category?: CategoryOrg) => void };

/** For what comes from TartanConnect. Someone who hosts chooses among the others, and gets this one where there are none. */
const IMPORTED = "TartanConnect";

const load = async () =>
  [...(await getMyCategories())].sort(
    (a, b) => Number(a.name === IMPORTED) - Number(b.name === IMPORTED),
  );

type CategoriesProps = {
  categories: CategoryOrg[];
  /** The one it is in. */
  value?: number;
  onChange: (category: CategoryOrg) => void;
};

/** The categories of the host, for one that has several. */
function Categories({ categories, value, onChange }: CategoriesProps) {
  const orgId = categories.find(({ id }) => id === value)?.org_id;
  const own = categories.filter(
    ({ id, org_id, name }) => org_id === orgId && (name !== IMPORTED || id === value),
  );
  if (own.length < 2) return null;
  return (
    <select
      aria-label="Category"
      className={`${inputClass} mt-1.5`}
      value={value}
      onChange={(e) => onChange(own.find(({ id }) => id === Number(e.target.value))!)}
    >
      {own.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** Of an event that is there already. Someone who runs only one of them has nothing to choose. */
export function CategoryChoice(props: Omit<CategoriesProps, "categories">) {
  const { data = [] } = useResource(load, "");
  return <Categories categories={data} {...props} />;
}

const isSameHost = (a: CategoryOrg, b: CategoryOrg) => String(a.org_id) === String(b.org_id);

/** As whom: a club or course that the person runs, or themselves. Not there for someone who runs none. */
export default function DraftHosts({ value, onChange }: Props) {
  const { data, error, retry } = useResource(load, "");
  const { suggestHost } = useDraft();

  // Someone who runs one club mostly hosts for it. With more of them, any would be a guess.
  useEffect(() => {
    const clubs = groupBy(data ?? [], ({ org_id }) => org_id)
      .map(([first]) => first!)
      .filter(({ organization_name: name }) => shortName(name) === name);
    if (clubs.length === 1) suggestHost(clubs[0]!);
  }, [data, suggestHost]);

  // Started from its page, only the host is known.
  useEffect(() => {
    const first = value && !value.id && data?.find((category) => isSameHost(category, value));
    if (first) onChange(first);
  }, [data, value, onChange]);

  if (error) return <LoadError onRetry={retry}>Couldn't load your clubs.</LoadError>;
  // The one it was started for is there from the start, and for a site admin who does not run it.
  const mine = data ?? [];
  const isMine = !value || mine.some((category) => isSameHost(category, value));
  const categories = isMine ? mine : [value, ...mine];
  if (categories.length === 0) return null;
  // An event goes in the first category of its host, unless another is chosen.
  const hosts = groupBy(categories, ({ org_id }) => org_id)
    .map(([first]) => first!)
    .sort((a, b) => a.organization_name.localeCompare(b.organization_name));

  return (
    <>
      <div role="group" aria-label="Host" className="flex flex-wrap gap-x-3.5 pt-1.5">
        {hosts.map((category) => (
          <button
            key={category.org_id}
            type="button"
            aria-pressed={!!value && isSameHost(category, value)}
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
      {value && <Categories categories={categories} value={value.id} onChange={onChange} />}
    </>
  );
}
