import { useEffect, useMemo } from "react";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useRemembered } from "../hooks/useRemembered";
import { campusToday } from "../utils/dateService";

export const DATE_PRESETS = {
  "Any date": () => [],
  Today: () => [campusToday()],
  // Sunday to Saturday, like the calendar.
  "This week": () => [campusToday(), campusToday().endOf("week")],
  "This weekend": () => {
    const today = campusToday();
    return today.day() === 0 ? [today] : [today.day(6), today.day(7)];
  },
} satisfies Record<string, () => Dayjs[]>;

export type DateChoice = keyof typeof DATE_PRESETS | "Choose dates";
type PickedDates = [Date | null, Date | null];

const ANY_DATES: PickedDates = [null, null];

/** What Explore is showing. `q` is the search another page linked here with: a new one starts over. */
export function useExploreFilters(q: string | null) {
  const [seenQ, setSeenQ] = useRemembered<string | null>("explore.q", null);
  const [term, setTerm] = useRemembered("explore.term", "");
  // The term once typing pauses.
  const [settledTerm, setSettledTerm] = useRemembered("explore.settledTerm", "");
  const [dateChoice, setDateChoice] = useRemembered<DateChoice>("explore.dateChoice", "Any date");
  const [pickedDates, setPickedDates] = useRemembered("explore.pickedDates", ANY_DATES);
  const [tag, setTag] = useRemembered("explore.tag", "");

  const startOver = (nextTerm: string) => {
    setTerm(nextTerm);
    setSettledTerm(nextTerm);
    setDateChoice("Any date");
    setPickedDates(ANY_DATES);
    setTag("");
  };

  if (q !== seenQ) {
    setSeenQ(q);
    if (q) startOver(q);
  }

  useEffect(() => {
    const timer = setTimeout(() => setSettledTerm(term.trim()), 300);
    return () => clearTimeout(timer);
  }, [term, setSettledTerm]);

  const dates: Dayjs[] =
    dateChoice === "Choose dates"
      ? pickedDates.flatMap((date) => (date ? [dayjs(date)] : []))
      : DATE_PRESETS[dateChoice]();
  const start_date = dates[0]?.format("YYYY-MM-DD") ?? "";
  const end_date = dates.at(-1)?.format("YYYY-MM-DD") ?? "";

  return {
    term,
    setTerm,
    dateChoice,
    setDateChoice,
    pickedDates,
    setPickedDates,
    tag,
    setTag,
    clear: () => startOver(""),
    /** For the API. */
    filters: useMemo(
      () => ({ term: settledTerm, tags: tag, start_date, end_date }),
      [settledTerm, tag, start_date, end_date],
    ),
  };
}

export type ExploreFilters = ReturnType<typeof useExploreFilters>;
