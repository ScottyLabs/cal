"use client";

import ClubDirectory from "./ClubDirectory";
import { useLens } from "~/context/CalendarContext";

export default function ClubsPage() {
  useLens("clubs");
  return <ClubDirectory />;
}
