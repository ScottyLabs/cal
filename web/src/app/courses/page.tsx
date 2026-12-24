"use client";

import FollowedCourses from "@components/FollowedCourses";
import Pane from "@components/Pane";

export default function CoursesPage() {
  return (
    <Pane title="Courses">
      <FollowedCourses />
    </Pane>
  );
}
