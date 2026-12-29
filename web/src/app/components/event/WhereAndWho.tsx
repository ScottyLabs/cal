import type { ReactNode } from "react";
import { useCrowds } from "../../hooks/useCrowds";
import { whereShort } from "../../utils/places";
import { hostNames, type Session } from "../../utils/session";
import Line from "../ui/Line";
import { crowdOf } from "./signUp";

type Props = {
  session: Session;
  /** Where it is, if not only one place is. */
  place?: string;
  /** What it is of a course, which its number has not said: "Section A". Then nobody asks who holds it. */
  what?: string;
  /** At the beginning of the first line: "Going, " or its hours. */
  lead?: ReactNode;
  /** Whether to say "every week", where nothing about who comes is more important. */
  withRhythm?: boolean;
};

/** Where it is and who holds it, each in one line, because people choose by where. How many go is at the end of the place, or of the only line, so it makes no line when it comes after the list. */
export default function WhereAndWho(props: Props) {
  const { session, place = whereShort(session), what, lead, withRhythm } = props;
  const rhythm = withRhythm && session.repeats === "weekly" ? { text: "every week" } : undefined;
  const last = crowdOf(session, useCrowds()?.[`${session.event_id}/${session.day}`]) ?? rhythm;
  const name = what ?? hostNames(session);
  const where = place && (
    <Line end={last}>
      {lead}
      {place}
    </Line>
  );
  return (
    <>
      {!what && where}
      <Line end={place ? undefined : last}>
        {!place && lead}
        {name}
      </Line>
      {what && where}
    </>
  );
}
