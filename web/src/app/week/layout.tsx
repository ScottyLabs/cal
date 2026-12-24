import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageTitle } from "../utils/pageTitle";

export const metadata: Metadata = { title: pageTitle("Your week") };

export default function WeekLayout({ children }: { children: ReactNode }) {
  return children;
}
