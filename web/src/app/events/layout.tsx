import type { ReactNode } from "react";
import type { Metadata } from "next";
import { pageTitle } from "../utils/pageTitle";

export const metadata: Metadata = { title: pageTitle("Events") };

export default function EventsLayout({ children }: { children: ReactNode }) {
  return children;
}
