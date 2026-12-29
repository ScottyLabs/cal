import { useSchedule } from "~/context/ScheduleContext";
import { shortName } from "../../utils/api/organizations";
import { isUndecided } from "../../utils/sections";
import OpenLink from "../OpenLink";
import { textLink } from "../ui/links";

const listFormat = new Intl.ListFormat("en-US");

/** Above a day: the courses that are not on it, or not all of them, because nobody chose a section yet. */
export default function MissingSections() {
  const numbers = useSchedule()
    .courses.filter(isUndecided)
    .map(({ name }) => shortName(name));
  if (numbers.length === 0) return null;
  return (
    <p className="mb-4 text-muted">
      Choose your section for{" "}
      {listFormat.formatToParts(numbers).map(({ type, value }, i) =>
        type === "element" ? (
          <OpenLink key={i} to={{ kind: "course", number: value }} className={textLink}>
            {value}
          </OpenLink>
        ) : (
          value
        ),
      )}
    </p>
  );
}
