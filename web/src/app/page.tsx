"use client";

import dynamic from "next/dynamic";

// Apart, because people who are not signed in see the front page here.
const Calendar = dynamic(() => import("@components/calendar/Calendar"));

export default function CalendarPage() {
  return <Calendar />;
}
