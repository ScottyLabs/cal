import { useState } from "react";
import { useResource } from "../../hooks/useResource";
import { askHost, removeHost } from "../../utils/api/events";
import type { Cohost } from "../../utils/draft";
import { loadClubNames, loadCourseNames } from "../../utils/names";
import { findOrgs, toOption } from "../../utils/orgSearch";
import HostMark from "../host/HostMark";
import Modal from "../Modal";
import Field, { inputClass } from "../ui/Field";
import { LoadError } from "../ui/States";
import { HostName } from "./DraftHosts";
import { LINK } from "./Host";

/** Asks them, or takes the one that was there off. */
export const saveCohost = (eventId: number, cohost?: Cohost | null) => {
  if (!cohost) return removeHost(eventId);
  return askHost(
    eventId,
    cohost.id === undefined ? { andrew_id: cohost.andrewId } : { org_id: cohost.id },
  );
};

const load = async () => {
  const [clubs, courses] = await Promise.all([loadClubNames(), loadCourseNames()]);
  return {
    clubs: clubs.map(({ id, name }) => toOption(id, name)),
    courses,
    logos: new Map(clubs.map(({ id, logo }) => [id, logo])),
  };
};

const ROW =
  "flex min-h-10 w-full items-center gap-2.5 rounded-control px-2 py-1 text-left hover:bg-fill max-md:min-h-12";

type ChooseProps = {
  /** The first host. */
  hostId?: number;
  onChoose: (cohost: Cohost) => void;
  onClose: () => void;
};

function Choose({ hostId, onChoose, onClose }: ChooseProps) {
  const [term, setTerm] = useState("");
  const { data, error, retry } = useResource(load, "");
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
    <Modal show title="Add another host" onClose={onClose}>
      <Field
        label="Club, course or Andrew ID"
        hint="Once they accept, the event is on both pages. They can edit it and see who signed up."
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
        {found.map(({ id, name }) => (
          <li key={id}>
            <button type="button" className={ROW} onClick={() => onChoose({ id, name })}>
              <span className="flex-shrink-0 whitespace-nowrap">
                <HostMark id={id} name={name} logo={data?.logos.get(id)} size={26} />
              </span>
              <span className="min-w-0 truncate font-semibold">
                {name.replace(/^\d\d-\d{3} /, "")}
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
              Ask the person with the Andrew ID {andrewId}
            </button>
          </li>
        )}
      </ul>
    </Modal>
  );
}

type Props = {
  value?: Cohost | null;
  hostId?: number;
  onChange: (cohost: Cohost | null) => void;
};

/** A second host, who is asked once the event is saved. */
export default function DraftCohost({ value, hostId, onChange }: Props) {
  const [isChoosing, setIsChoosing] = useState(false);
  if (value) {
    return (
      <p className="mt-1.5 flex min-h-[30px] items-center gap-[7px]">
        <span className="text-muted">with</span>
        <span className="flex min-w-0 items-center gap-[7px] font-semibold">
          {value.id === undefined ? value.name : <HostName id={value.id} name={value.name} />}
        </span>
        {value.agreed === false && <span className="text-faint">Not accepted yet</span>}
        <button
          type="button"
          aria-label={`Remove ${value.name}`}
          className={`${LINK} ml-auto flex-shrink-0`}
          onClick={() => onChange(null)}
        >
          Remove
        </button>
      </p>
    );
  }
  return (
    <>
      <p className="mt-1.5">
        <button type="button" className={LINK} onClick={() => setIsChoosing(true)}>
          Add another host
        </button>
      </p>
      {isChoosing && (
        <Choose
          hostId={hostId}
          onChoose={(cohost) => {
            onChange(cohost);
            setIsChoosing(false);
          }}
          onClose={() => setIsChoosing(false)}
        />
      )}
    </>
  );
}
