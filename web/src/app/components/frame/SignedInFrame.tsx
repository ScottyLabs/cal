"use client";

import type { ReactNode } from "react";
import FirstSchedule from "../FirstSchedule";
import Frame from "./Frame";

export default function SignedInFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <FirstSchedule />
      <Frame>{children}</Frame>
    </>
  );
}
