import { Fragment } from "react";
import { dayName, helpKinds, helpOnDays, openHelp, otherZone } from "../../utils/courseWeek";
import { formatMinutes } from "../../utils/dateService";
import { groupBy } from "../../utils/helpers";
import { placeText } from "../../utils/places";
import type { HelpHours } from "../../utils/types";
import OpenLink from "../OpenLink";
import { nameLink } from "../ui/links";
import { useComingHelp } from "./ComingHelp";
import LabeledFact from "./LabeledFact";
import type { Size } from "./HostWeek";

/** One or two places, and more have no room here: each date says its own. */
function placesOf(hours: HelpHours[]) {
  const places = [...new Set(hours.map(({ location }) => placeText(location)).filter(Boolean))];
  return places.length > 2 ? "Multiple locations" : places.join(", ");
}

type Props = { courseId: number; size: Size; help: HelpHours[] };

/** Office hours and tutoring of a normal week. */
export default function HelpFacts({ courseId, size, help }: Props) {
  const { coming, loading } = useComingHelp(courseId, help);
  if (help.length === 0) {
    // Each date is in the list below.
    if (loading || coming.length > 0) return null;
    return (
      <LabeledFact size={size} label="Office hours">
        <p className="text-muted">Not posted yet</p>
      </LabeledFact>
    );
  }
  return helpKinds(help).map(({ label, hours }) => (
    <LabeledFact key={label} size={size} label={label}>
      {groupBy(hours, ({ timezone }) => timezone).map((sameClock) => {
        const zone = otherZone(sameClock[0]!.timezone);
        return groupBy(helpOnDays(sameClock), ({ start, end }) => `${start}/${end}`).map((days) => {
          const { start, end } = days[0]!;
          const time = `${size === "page" ? "," : ""} ${formatMinutes(start, end)}`;
          return (
            <p key={`${zone} ${start} ${end}`}>
              {days.map((hours, i) => (
                <Fragment key={hours.day}>
                  {i > 0 && " "}
                  <OpenLink
                    to={openHelp(hours)}
                    aria-label={`${dayName(hours.day)}, ${label}`}
                    className={nameLink}
                  >
                    {dayName(hours.day)}
                    {days.length === 1 && time}
                  </OpenLink>
                </Fragment>
              ))}
              {days.length > 1 && time}
              {zone && ` ${zone}`}
            </p>
          );
        });
      })}
      <p className="text-faint">{placesOf(hours)}</p>
    </LabeledFact>
  ));
}
