import type { ReactNode } from "react";
import type { Metadata } from "next";
import { pageTitle } from "../utils/pageTitle";

export const metadata: Metadata = { title: pageTitle("Clubs") };

export default function ClubsLayout({ children }: { children: ReactNode }) {
  return children;
}
