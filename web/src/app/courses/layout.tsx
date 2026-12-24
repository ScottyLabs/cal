import type { ReactNode } from "react";
import type { Metadata } from "next";
import { pageTitle } from "../utils/pageTitle";

export const metadata: Metadata = { title: pageTitle("Courses") };

export default function CoursesLayout({ children }: { children: ReactNode }) {
  return children;
}
