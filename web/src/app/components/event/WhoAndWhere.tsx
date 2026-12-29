import type { ReactNode } from "react";
import { useCrowds } from "../../hooks/useCrowds";
import { whereShort } from "../../utils/places";
import type { Session } from "../../utils/session";
import Line from "../ui/Line";
import { crowdText } from "./signUp";

type Props = {
  session: Session;
  /** Where it is, if not only one place is. */
  place?: string;
  /** Whether to say "every week", where nothing about who comes is more important. */
  withRhythm?: boolean;
  /** Who holds it. */
  children: ReactNode;
};

/** Who holds it and where, each in one line. How many go is at the end of the last one, so it makes no line when it comes after the list. */
export default function WhoAndWhere(props: Props) {
  const { session, place = whereShort(session), withRhythm, children } = props;
  const rhythm = withRhythm && session.repeats === "weekly" ? "every week" : undefined;
  const last = crowdText(session, useCrowds()?.[`${session.event_id}/${session.day}`]) ?? rhythm;
  return (
    <>
      <Line end={place ? undefined : last}>{children}</Line>
      {place && <Line end={last}>{place}</Line>}
    </>
  );
}
