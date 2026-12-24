"use client";

import FollowedCourses from "@components/FollowedCourses";
import Pane from "@components/Pane";
import { useLens } from "~/context/CalendarContext";

export default function CoursesPage() {
  useLens("courses");
  return (
    <Pane title="Courses">
      <FollowedCourses />
    </Pane>
  );
}
