import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Course | CMUCal",
};

export default function CourseLayout({ children }: { children: React.ReactNode }) {
  return children;
}
