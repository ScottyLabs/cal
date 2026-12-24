"use client";

import type { ReactNode } from "react";
import FirstSchedule from "../FirstSchedule";
import Frame from "./Frame";
import Providers from "./Providers";

export default function SignedInFrame({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <FirstSchedule />
      <Frame>{children}</Frame>
    </Providers>
  );
}
