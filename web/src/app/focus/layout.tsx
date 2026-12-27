import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Focus" };

export default function FocusLayout({ children }: { children: ReactNode }) {
  return children;
}
