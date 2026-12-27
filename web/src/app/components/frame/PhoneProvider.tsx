"use client";

import type { ReactNode } from "react";
import { IsPhone } from "../../hooks/useIsMobile";

/** Tells the first render whether to draw the page of a phone. */
export default function PhoneProvider(props: { isPhone: boolean; children: ReactNode }) {
  return <IsPhone.Provider value={props.isPhone}>{props.children}</IsPhone.Provider>;
}
