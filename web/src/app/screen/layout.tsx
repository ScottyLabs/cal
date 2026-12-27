import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageTitle } from "../utils/pageTitle";

export const metadata: Metadata = {
  title: pageTitle("Campus screen"),
  description: "Events now and next at Carnegie Mellon, for hallway displays.",
};

export default function ScreenLayout({ children }: { children: ReactNode }) {
  return children;
}
