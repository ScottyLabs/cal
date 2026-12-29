import { useAuth } from "~/context/AuthContext";
import {
  type CourseWeek,
  datesOf,
  dayName,
  type Kind,
  meetingsOf,
  type Slot,
} from "../../utils/courseWeek";
import { useKnowsWhenFree } from "../../hooks/useWhenFree";
import { formatMinutes } from "../../utils/dateService";
import type { ClassSection } from "../../utils/types";
import OpenLink from "../OpenLink";
import { textLink } from "../ui/links";
import LabeledFact from "./LabeledFact";
import type { Size } from "./HostWeek";

type Props = {
  size: Size;
  /** Of the course: "15-122" */
  number: string;
  kind: Kind;
  week: CourseWeek;
  chosen: string[];
  overlaps: Map<string, string[]>;
  /** What they go to in place of that, in the week that is drawn. */
  instead: Instead[];
};

export type Instead = Pick<Slot, "day" | "start" | "end"> & {
  name: string;
  room: string | null;
  /** "This week" */
  when: string;
};

/** What the Schedule of Classes lists of a lecture beside its usual time. It opens like a class, for who has that evening every week after all. */
function Evenings({ number, section }: { number: string; section: ClassSection }) {
  const { isSignedIn } = useAuth();
  const evenings = section.evenings ?? [];
  return meetingsOf(section, evenings).map(({ days, hours }, index) => {
    const next = evenings[index]!.next;
    const when = `${days} ${hours}`;
    return (
      <p key={when} className="text-faint">
        Also listed:{" "}
        {isSignedIn && next ? (
          <OpenLink
            to={{ kind: "course", number, event: next.event_id, day: next.day }}
            className={textLink}
          >
            {when}
          </OpenLink>
        ) : (
          when
        )}
        , often only for exams
      </p>
    );
  });
}

/** The lecture or recitation of the person, or how many there are to choose from. */
export default function KindFact({ size, number, kind, week, chosen, overlaps, instead }: Props) {
  const { isSignedIn } = useAuth();
  const knowsWhenFree = useKnowsWhenFree();
  const { sections, name } = kind;
  const isPage = size === "page";
  const only = sections.length === 1 ? sections[0] : undefined;
  const section = sections.find((other) => chosen.includes(other.name)) ?? only;
  const numbers = section ? overlaps.get(section.name)! : [];
  // "Lec" alone says no more than the label.
  const hasLetter = section?.name !== "Lec";
  const free = sections.filter((other) => overlaps.get(other.name)!.length === 0).length;

  return (
    <LabeledFact size={size} label={name}>
      {section ? (
        <>
          {isPage && hasLetter && <strong className="num">{section.name}</strong>}
          {meetingsOf(section).map(({ days, hours, room }, index) => (
            <p key={`${days} ${hours}`}>
              {!isPage && hasLetter && index === 0 && (
                <>
                  <b className="font-semibold">{section.name}</b>,{" "}
                </>
              )}
              {days}
              {isPage && ","} {hours}
              {room && <span className="block text-faint">{room}</span>}
            </p>
          ))}
          {section.meetings.length === 0 && (
            <p>
              {!isPage && hasLetter && <b className="font-semibold">{section.name}, </b>}
              Time TBA
            </p>
          )}
          <Evenings number={number} section={section} />
          {datesOf(section, week) && <p className="text-faint">{datesOf(section, week)}</p>}
          {numbers.length > 0 && <p className="text-now">Overlaps {numbers.join(", ")}</p>}
          {instead.map(({ when, name: other, room, day, start, end }) => (
            <p key={`${other} ${day} ${start}`} className="mt-1">
              {when}: <b className="font-semibold">{other}</b>, {dayName(day)}
              {isPage && ","} {formatMinutes(start, end)}
              {room && <span className="block text-faint">{room}</span>}
            </p>
          ))}
        </>
      ) : (
        <p className="text-muted">
          {isSignedIn
            ? `Choose your ${name.toLowerCase()}`
            : `${sections.length} ${name.toLowerCase()}s`}
        </p>
      )}
      {isPage && isSignedIn && knowsWhenFree && !only && (
        <p className="text-faint">
          {free} of {sections.length} {free === 1 ? "fits" : "fit"} your schedule
        </p>
      )}
    </LabeledFact>
  );
}
