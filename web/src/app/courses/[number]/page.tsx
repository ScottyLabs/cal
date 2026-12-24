import CourseView from "@components/host/CourseView";

export default async function CoursePage({ params }: { params: Promise<{ number: string }> }) {
  return <CourseView number={(await params).number} size="page" />;
}
