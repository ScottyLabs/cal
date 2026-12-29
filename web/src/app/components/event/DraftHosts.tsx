import { useEffect, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { BRIEF, useData } from "../../data/useData";
import { useClubs } from "../../hooks/useClubs";
import type { EventType } from "../../types/EventType";
import { shortName } from "../../utils/api/organizations";
import type { Draft } from "../../utils/draft";
import { getMyCategories } from "../../utils/api/users";
import { groupBy } from "../../utils/helpers";
import type { CategoryOrg } from "../../utils/types";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import { inputClass } from "../ui/Field";
import Icon from "../ui/Icon";
import { MenuDivider, MenuItem, MenuItems } from "../ui/Menu";
import { LoadError } from "../ui/States";
import { ChooseCohost, Cohost } from "./DraftCohost";

type MarkProps = { id: number; name: string };

/** Of any club, also one that the person does not follow. */
export function useLogo(id: number) {
  const { clubs } = useSchedule();
  const { clubs: all } = useClubs();
  return (
    clubs.find(({ org_id }) => org_id === id)?.logo ?? all?.find((club) => club.id === id)?.logo
  );
}

/** A course by its number, a club by its logo and name. */
export function HostName({ id, name }: MarkProps) {
  const logo = useLogo(id);
  const number = shortName(name);
  if (number !== name) return <CourseNumber id={id} number={number} size={16} />;
  return (
    <>
      <ClubLogo id={id} name={name} logo={logo} size={20} />
      <span className="min-w-0 truncate">{name}</span>
    </>
  );
}

/** Someone who hosts under their own name. */
const PERSON = 0;

/** For what comes from TartanConnect. Someone who hosts chooses among the others, and gets this one where there are none. */
const IMPORTED = "TartanConnect";

const isCourse = ({ organization_name: name }: CategoryOrg) => shortName(name) !== name;

/** Those of a course are for its sections. Without one, the API knows where an event goes. */
const load = async () =>
  (await getMyCategories())
    .map((category) => (isCourse(category) ? { ...category, id: undefined } : category))
    .sort((a, b) => Number(a.name === IMPORTED) - Number(b.name === IMPORTED));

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

const isSameHost = (a: CategoryOrg, b: CategoryOrg) => String(a.org_id) === String(b.org_id);

type Props = {
  draft: Draft;
  /** The one that is edited, which keeps its host. */
  event?: EventType;
  /** The club or course that holds it. */
  host?: MarkProps;
  onChange: (change: Partial<Draft>) => void;
};

/** Who holds it, in one line. It opens the others that the person runs, and adds a second one. */
export default function DraftHosts({ draft, event, host, onChange }: Props) {
  const { data, error, retry } = useData("me/categories", load, BRIEF);
  const { suggestHost } = useDraft();
  const [isAdding, setIsAdding] = useState(false);
  const { category: value, cohost } = draft;

  // Someone who runs one club mostly hosts for it, and with more of them for the last one again.
  useEffect(() => {
    const clubs = groupBy(data ?? [], ({ org_id }) => org_id)
      .map(([first]) => first!)
      .filter((category) => !isCourse(category));
    const last = data?.find((category) => category.is_last);
    if (clubs.length === 1) suggestHost(clubs[0]!);
    else if (last) suggestHost(last);
  }, [data, suggestHost]);

  // Started from its page, only the host is known.
  useEffect(() => {
    const first = value?.id ? undefined : data?.find((each) => value && isSameHost(each, value));
    if (first?.id) onChange({ category: first });
  }, [data, value, onChange]);

  // The one it was started for is there from the start, and for a site admin who does not run it.
  const mine = data ?? [];
  const isMine = event || !value || mine.some((category) => isSameHost(category, value));
  const categories = isMine ? mine : [value, ...mine];
  // An event goes in the first category of its host, unless another is chosen.
  const canChoose = !event || !!event.can_move;
  const hosts = !canChoose
    ? []
    : groupBy(categories, ({ org_id }) => org_id)
        .map(([first]) => first!)
        .filter(({ org_id }) => Number(org_id) !== cohost?.id)
        .sort((a, b) => a.organization_name.localeCompare(b.organization_name));
  const canAdd = !cohost && !draft.find;
  const name = host?.name ?? ((value !== null && event?.org) || "You");
  const shown = <HostName id={host?.id ?? PERSON} name={name} />;
  const line = "flex min-w-0 max-w-full items-center gap-[7px] font-semibold";

  return (
    <div className="mt-2">
      {canAdd || hosts.length > 0 ? (
        <Menu>
          <MenuButton aria-label={`Host: ${name}`} className={`tap rounded ${line}`}>
            {shown}
            <Icon name="right" size={12} className="rotate-90 text-faint" />
          </MenuButton>
          <MenuItems to="bottom start">
            {hosts.map((category) => (
              <MenuItem key={category.org_id} onClick={() => onChange({ category })}>
                <HostName id={Number(category.org_id)} name={category.organization_name} />
                {Number(category.org_id) === host?.id && <Icon name="check" className="ml-auto" />}
              </MenuItem>
            ))}
            {canChoose && (
              <MenuItem onClick={() => onChange({ category: event ? null : undefined })}>
                <HostName id={PERSON} name="You" />
                {!host && <Icon name="check" className="ml-auto" />}
              </MenuItem>
            )}
            {canAdd && (
              <>
                {canChoose && <MenuDivider />}
                <MenuItem onClick={() => setIsAdding(true)}>Add co-host</MenuItem>
              </>
            )}
          </MenuItems>
        </Menu>
      ) : (
        <p className={line}>{shown}</p>
      )}
      {(event ? host : value) && (
        <Categories
          categories={categories}
          value={value?.id ?? Number(event?.category_id)}
          onChange={(category) => onChange({ category })}
        />
      )}
      {cohost && !draft.find && (
        <Cohost value={cohost} onRemove={() => onChange({ cohost: null })} />
      )}
      {error && !event && <LoadError onRetry={retry}>Couldn't load your clubs.</LoadError>}
      {isAdding && (
        <ChooseCohost
          hostId={host?.id}
          onChoose={(next) => {
            onChange({ cohost: next });
            setIsAdding(false);
          }}
          onClose={() => setIsAdding(false)}
        />
      )}
    </div>
  );
}
