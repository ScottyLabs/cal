import { dayKey, minutesOn } from "../../utils/days";
import { overAt, isFollowed, overlapOf, saidYes, type Session, startOf } from "../../utils/session";
import { type Walk, type Walks, walkTo } from "../../utils/walk";
import { type Free, freeOn } from "./free";
import { allDayOn, during, foldHelp, isOpenHelp, type Item } from "./placement";

export type Entry =
  | (Item & {
      kind: "session";
      /** What the person goes to at that time. */
      overlap?: Session;
      /** From what they go to before it, when there is not enough time for it. */
      far?: Walk;
    })
  | (Free & { kind: "free" });

type Options = { now: Date; followed: Set<number>; walks?: Walks };

const rank = (entry: Entry) => (entry.kind === "free" ? 1 : entry.sessions[0]!.going ? 0 : 2);

/** A day in order of time: what the person goes to, their free time, and everything on campus. Today leaves out what is over. */
export function agendaOf(sessions: Session[], day: Date, { now, followed, walks = {} }: Options) {
  const isToday = dayKey(day) === dayKey(now);
  const passed = minutesOn(day, now);
  const isHere = (session: Session) =>
    saidYes(session) ||
    ["event", "own"].includes(session.kind) ||
    (session.kind === "help" && isFollowed(session, followed));
  const there = during(sessions, day).filter(
    (session) => isHere(session) && (!isToday || overAt(session) > now),
  );
  const going = there.filter((session) => session.going);
  const farOf = (session: Session) => {
    // On its second day, it is where the person is already.
    if (!session.going || session.canceled || startOf(session) < day) return undefined;
    const walk = walkTo(session, sessions, walks);
    return walk?.isTooFar && there.includes(walk.from) ? walk : undefined;
  };

  const entries: Entry[] = [
    ...there
      .filter((session) => !isOpenHelp(session))
      .map((session): Entry => ({
        kind: "session",
        sessions: [session],
        start: Math.max(0, minutesOn(day, startOf(session))),
        end: minutesOn(day, overAt(session)),
        overlap: session.kind === "own" ? undefined : overlapOf(session, sessions),
        far: farOf(session),
      })),
    ...foldHelp(there.filter(isOpenHelp), day).map((item): Entry => ({ kind: "session", ...item })),
    ...freeOn(sessions, day, now).map((free): Entry => ({ kind: "free", ...free })),
  ].sort((a, b) => a.start - b.start || rank(a) - rank(b));

  const isUnderWay = (entry: Entry) => isToday && entry.kind === "session" && entry.start <= passed;
  const next = isToday
    ? going
        .filter((session) => startOf(session) > now)
        .sort((a, b) => startOf(a).getTime() - startOf(b).getTime())[0]
    : undefined;
  return {
    isToday,
    allDay: allDayOn(sessions, day).filter(isHere),
    underWay: entries.filter(isUnderWay),
    coming: entries.filter((entry) => !isUnderWay(entry)),
    /** What the person goes to next today, and in how many minutes. */
    next: next && {
      session: next,
      minutes: Math.ceil((startOf(next).getTime() - now.getTime()) / 60_000),
    },
  };
}
