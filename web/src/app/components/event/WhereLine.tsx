import { useState } from "react";
import { useCrowds } from "../../hooks/useCrowds";
import { whereText } from "../../utils/places";
import type { Session } from "../../utils/session";
import Line from "../ui/Line";
import { crowdText } from "./signUp";

type Props = {
  session: Session;
  /** Where it is, if not only one place is. */
  place?: string;
  /** Said when there is nothing to say about who comes: "every week". */
  otherwise?: string;
};

/** Where it is, and how many go or whether there is still a spot. */
export default function WhereLine({ session, place = whereText(session), otherwise }: Props) {
  const crowds = useCrowds();
  // How many go can come later than the list. Then it is in a line that is there, but does not make a new one, which would move what is below.
  const [isEarly] = useState(!!crowds);
  const said = crowdText(session, crowds?.[`${session.event_id}/${session.day}`]) ?? otherwise;
  return <Line end={place || otherwise || isEarly ? said : undefined}>{place}</Line>;
}
