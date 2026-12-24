import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchPublic, previewOf } from "../../utils/shared";
import type { CourseSummary } from "../../utils/types";

type Params = { params: Promise<{ number: string }> };

const isNumber = (number: string) => /^\d\d-?\d{3}$/.test(number);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { number } = await params;
  if (!isNumber(number)) notFound();
  const course = await fetchPublic<CourseSummary>(`/organizations/courses/${number}`);
  if (!course) return { title: number };
  return previewOf(`${course.number} ${course.name}`, "Every section and all office hours.");
}

export default async function CourseLayout({ children, params }: Params & { children: ReactNode }) {
  if (!isNumber((await params).number)) notFound();
  return children;
}
