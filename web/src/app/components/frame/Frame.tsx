"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { useSetupStep } from "../../utils/setup";
import Setup from "../Setup";
import { useConnectGoogle } from "../useConnectGoogle";
import Account from "./Account";
import OpenPanel from "./OpenPanel";
import PhoneHeader from "./PhoneHeader";
import PhoneTabs from "./PhoneTabs";
import Sidebar from "./Sidebar";

/** The app: where to go, the page, and beside it what is open. Pages of their own and settings take all of it. */
export default function Frame({ children }: { children: ReactNode }) {
  const { open, isWide } = useOpen();
  const isMobile = useIsMobile();
  const isHome = usePathname() === "/";
  const step = useSetupStep();
  // Not in the account menu, which starts over when a phone turns out to be one.
  const google = useConnectGoogle();
  const account = <Account google={google} />;

  if (isMobile) {
    return (
      <div className="flex h-full flex-col bg-surface">
        {step && isHome ? (
          <main className="min-h-0 flex-1">
            <Setup step={step} />
          </main>
        ) : (
          <>
            <PhoneHeader account={account} />
            <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
            <PhoneTabs />
          </>
        )}
        {open && !isWide && (
          <div className="panel-over fixed inset-0 z-30 bg-surface">
            <OpenPanel />
          </div>
        )}
        {google.modals}
      </div>
    );
  }
  return (
    <>
      {/* The server cannot know the width, so a phone gets this first, and frame.css hides it. */}
      <div className={`frame ${isWide ? "frame-wide" : ""}`}>
        <Sidebar account={account} />
        <main className="sheet">{children}</main>
        {!isWide && (
          <div className="sheet">
            <OpenPanel />
          </div>
        )}
      </div>
      {google.modals}
    </>
  );
}
