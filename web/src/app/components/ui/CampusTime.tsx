import { useSyncExternalStore } from "react";
import { CAMPUS_TIME, campusNow, clockName } from "../../utils/clock";

const never = () => () => undefined;
const isElsewhere = () => !!clockName(campusNow());

/** "Pittsburgh time", for someone whose own clock is another one. Said once beside a list of times. The server does not know their clock. */
export default function CampusTime({ className = "" }: { className?: string }) {
  const isShown = useSyncExternalStore(never, isElsewhere, () => false);
  return isShown ? <span className={`text-12 text-faint ${className}`}>{CAMPUS_TIME}</span> : null;
}
