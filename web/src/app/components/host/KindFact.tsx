import { useAuth } from "~/context/AuthContext";
import { type CourseWeek, datesOf, type Kind, meetingsOf } from "../../utils/courseWeek";
import Fact from "./Fact";
import type { Size } from "./HostWeek";

type Props = {
  size: Size;
  kind: Kind;
  week: CourseWeek;
  chosen: string[];
  overlaps: Map<string, string[]>;
};

/** The lecture or recitation of the person, or how many there are to choose from. */
export default function KindFact({ size, kind, week, chosen, overlaps }: Props) {
  const { isSignedIn } = useAuth();
  const { sections, name } = kind;
  const isPage = size === "page";
  const only = sections.length === 1 ? sections[0] : undefined;
  const section = sections.find((other) => chosen.includes(other.name)) ?? only;
  const numbers = section ? overlaps.get(section.name)! : [];
  const free = sections.filter((other) => overlaps.get(other.name)!.length === 0).length;

  return (
    <Fact size={size} label={name}>
      {section ? (
        <>
          {isPage && <strong className="num">{section.name}</strong>}
          {meetingsOf(section).map(({ days, hours, room }, index) => (
            <p key={`${days} ${hours}`}>
              {!isPage && index === 0 && (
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
              {!isPage && <b className="font-semibold">{section.name}, </b>}
              Time TBA
            </p>
          )}
          {datesOf(section, week) && <p className="text-faint">{datesOf(section, week)}</p>}
          {numbers.length > 0 && <p className="text-now">Overlaps {numbers.join(", ")}</p>}
        </>
      ) : (
        <p className="text-muted">
          {isSignedIn
            ? isPage
              ? "Choose a section"
              : "No section chosen"
            : `${sections.length} sections`}
        </p>
      )}
      {isPage && isSignedIn && !only && (
        <p className="text-faint">
          {free} of {sections.length} {free === 1 ? "fits" : "fit"} your schedule
        </p>
      )}
    </Fact>
  );
}
