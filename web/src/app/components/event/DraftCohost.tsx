import { useState } from "react";
import { LIST, useData } from "../../data/useData";
import { askHost, removeHost } from "../../utils/api/events";
import type { Cohost as SecondHost } from "../../utils/draft";
import { shortName } from "../../utils/api/organizations";
import { loadClubNames, loadCourseNames } from "../../utils/names";
import { findOrgs, toOption } from "../../utils/orgSearch";
import HostMark from "../host/HostMark";
import Modal from "../Modal";
import Field, { inputClass } from "../ui/Field";
import { LoadError } from "../ui/States";
import { HostName } from "./DraftHosts";
import { quietLink } from "../ui/links";

/** Asks them, or takes the one that was there off. */
export const saveCohost = (eventId: number, cohost?: SecondHost | null) => {
  if (!cohost) return removeHost(eventId);
  return askHost(
    eventId,
    cohost.id === undefined ? { andrew_id: cohost.andrewId } : { org_id: cohost.id },
  );
};

const load = async () => {
  const [clubs, courses] = await Promise.all([loadClubNames(), loadCourseNames()]);
  return {
    clubs: clubs.map(({ id, name, managed }) => ({ ...toOption(id, name), managed })),
    courses,
    logos: new Map(clubs.map(({ id, logo }) => [id, logo])),
  };
};

const nobody = (name: string) =>
  `Nobody manages this ${shortName(name) === name ? "club" : "course"} on CMU Cal yet`;

const ROW =
  "flex min-h-10 w-full items-center gap-2.5 rounded-control px-2 py-1 text-left hover:bg-fill max-md:min-h-12";

type ChooseProps = {
  /** The first host. */
  hostId?: number;
  onChoose: (cohost: SecondHost) => void;
  onClose: () => void;
};

/** Whom to ask. They hear of it once the event is saved. */
export function ChooseCohost({ hostId, onChoose, onClose }: ChooseProps) {
  const [term, setTerm] = useState("");
  const { data, error, retry } = useData("all/hosts", load, LIST);
  const found = data
    ? [...findOrgs(data.clubs, term, 5), ...findOrgs(data.courses, term, 3)].filter(
        ({ id }) => id !== hostId,
      )
    : [];
  const andrewId = term
    .trim()
    .toLowerCase()
    .replace(/@andrew\.cmu\.edu$/, "");
  const isAndrewId = /^[a-z][a-z0-9]{2,7}$/.test(andrewId);

  return (
    <Modal show title="Add co-host" onClose={onClose}>
      <Field
        label="Club, course or Andrew ID"
        hint="Once they accept, the event appears on both pages, and they can edit it and see who signed up."
      >
        {(control) => (
          <input
            {...control}
            data-autofocus
            type="search"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        )}
      </Field>
      {error && <LoadError onRetry={retry}>Couldn't load clubs and courses.</LoadError>}
      <ul aria-label="Matching hosts" className="-mx-2 mt-3">
        {found.map(({ id, name, managed }) => (
          <li key={id}>
            <button
              type="button"
              className={ROW}
              onClick={() => onChoose({ id, name, isManaged: managed })}
            >
              <span className="flex-shrink-0 whitespace-nowrap">
                <HostMark id={id} name={name} logo={data?.logos.get(id)} size={26} />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {name.replace(/^\d\d-\d{3} /, "")}
                </span>
                {!managed && <span className="block text-12 text-faint">{nobody(name)}</span>}
              </span>
            </button>
          </li>
        ))}
        {isAndrewId && (
          <li>
            <button
              type="button"
              className={ROW}
              onClick={() => onChoose({ andrewId, name: andrewId })}
            >
              Invite {andrewId}
            </button>
          </li>
        )}
      </ul>
    </Modal>
  );
}

/** The second host, below the first. */
export function Cohost({ value, onRemove }: { value: SecondHost; onRemove: () => void }) {
  return (
    <div className="mt-2">
      <p className="flex items-center gap-[7px] font-semibold">
        <span className="font-normal text-muted">with</span>
        {value.id === undefined ? value.name : <HostName id={value.id} name={value.name} />}
      </p>
      {value.agreed === false && <span className="mr-3 text-faint">Invite pending</span>}
      {value.isManaged === false && <p className="text-faint">{nobody(value.name)}</p>}
      <button
        type="button"
        aria-label={`Remove ${value.name}`}
        className={`${quietLink} flex-shrink-0`}
        onClick={onRemove}
      >
        Remove
      </button>
    </div>
  );
}
