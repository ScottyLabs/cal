import { campusNow, onCampus } from "../../utils/clock";
import { isClosed, saidYes, type Session } from "../../utils/session";
import type { Crowd, EventDate, EventPage } from "../../utils/types";

const ORDINALS = { one: "st", two: "nd", few: "rd", other: "th" } as Record<string, string>;
const rules = new Intl.PluralRules("en-US", { type: "ordinal" });

/** "3rd" */
export const ordinal = (n: number) => `${n}${ORDINALS[rules.select(n)]}`;

/** How many spots are taken and how many people wait, with the latest answer of the person, which the page may not know yet. Nothing without a number of spots. */
export function spotsOf(page: EventPage, session: Session) {
  const { spots, you } = page;
  if (spots === null) return undefined;
  const before = !!you && (you.going || !!you.waiting);
  // Its hosts take no spot.
  const change = you?.hosting ? 0 : Number(saidYes(session)) - Number(before);
  const line = (page.taken ?? 0) + page.waiting + change;
  const taken = Math.min(line, spots);
  return { spots, taken, waiting: line - taken, isFull: line >= spots };
}

/** What a list says about who comes, and only the first of these: that it is too late, that few spots are left, or that many go. */
export function crowdOf(session: Session, crowd?: Crowd | null) {
  if (isClosed(session)) return { text: "sign-ups closed" };
  if (!crowd) return undefined;
  if ("going" in crowd) return { text: `${crowd.going} going` };
  // Who has a spot need not know.
  if (saidYes(session)) return undefined;
  const { left } = crowd;
  const text = left === 0 ? "full" : `${left} ${left === 1 ? "spot" : "spots"} left`;
  return { text, isStrong: true };
}

/** Each date closes as long before it starts. */
function closesOf({ signup_closes: closes, date }: EventPage, { start }: Pick<EventDate, "start">) {
  if (!closes) return undefined;
  return onCampus(Date.parse(start) - Date.parse(date.start) + Date.parse(closes));
}

/** The last moment to sign up for this date, and whether that has passed. */
export function deadlineOf(page: EventPage) {
  const closes = closesOf(page, page.date);
  return closes && { closes, isPast: closes <= campusNow() };
}

/** Whether someone can start to go every time: not when each date has its spots, nor when the next one is closed already. */
export function canGoEvery(page: EventPage) {
  const next = page.next_dates.find(({ event_id: id }) => id === page.id);
  const closes = next && closesOf(page, next);
  return page.spots === null && !(closes && closes <= campusNow());
}
