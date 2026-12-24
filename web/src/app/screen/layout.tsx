import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageTitle } from "../utils/pageTitle";

export const metadata: Metadata = {
  title: pageTitle("Campus screen"),
  description: "What is on now and next at Carnegie Mellon, for a screen in a hallway.",
};

export default function ScreenLayout({ children }: { children: ReactNode }) {
  return children;
}
