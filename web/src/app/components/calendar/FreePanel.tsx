"use client";

import { formatDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";

/** `start` and `end` are minutes from midnight. */
type Props = { day: string; start: number; end: number };

/** What is on while the person is free. */
export default function FreePanel({ day }: Props) {
  return <h2 className="title">{formatDay(fromKey(day))}</h2>;
}
