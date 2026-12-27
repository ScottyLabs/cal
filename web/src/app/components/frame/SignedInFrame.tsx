"use client";

import type { ReactNode } from "react";
import Frame from "./Frame";
import Providers from "./Providers";

export default function SignedInFrame({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <Frame>{children}</Frame>
    </Providers>
  );
}
