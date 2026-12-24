"use client";

import Setup from "@components/Setup";
import { useSetupStep } from "../utils/setup";
import CoursesPage from "./courses/page";

export default function Home() {
  const step = useSetupStep();
  return step ? <Setup step={step} /> : <CoursesPage />;
}
