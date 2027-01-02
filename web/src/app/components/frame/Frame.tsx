"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { isPlanPath, isScreenPath } from "../../utils/open";
import { useSetup } from "../../utils/setup";
import Setup from "../Setup";
import { AccountProvider } from "./Account";
import OpenPanel from "./OpenPanel";
import PhoneTabs from "./PhoneTabs";
import Sidebar from "./Sidebar";

/** The app: where to go, the page, and beside it what is open. Pages of their own and settings take all of it. */
export default function Frame({ children }: { children: ReactNode }) {
  const { open, isWide } = useOpen();
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const isPlan = isPlanPath(pathname);
  const { step } = useSetup();
  const isSetup = !!step && (pathname === "/" || isPlan || step === "add");
  const isCovered = !!open && !isWide;
  // Events have a list of their own beside them, until something is open.
  const hasPanel = isWide ? isPlan && !!step : pathname !== "/events" || !!open || !!step;

  if (isScreenPath(pathname)) return children;
  return (
    <AccountProvider>
      {isMobile ? (
        <div className="flex h-full flex-col bg-surface">
          {/* Hours that were marked are still there after adding courses. */}
          {(!isSetup || isPlan) && (
            <main
              key="page"
              hidden={isSetup}
              inert={isCovered}
              className="relative min-h-0 flex-1 overflow-y-auto"
            >
              {children}
            </main>
          )}
          {isSetup ? (
            <main className="min-h-0 flex-1">
              <Setup step={step} />
            </main>
          ) : (
            <div inert={isCovered}>
              <PhoneTabs />
            </div>
          )}
          {open && !isWide && (
            <div className="panel-over fixed inset-0 z-30 bg-surface">
              <OpenPanel />
            </div>
          )}
        </div>
      ) : (
        // The server cannot know the width. A narrow window of a computer gets this first, and frame.css hides it.
        <div className={`frame ${hasPanel ? "" : "frame-wide"}`}>
          <Sidebar />
          <main
            // The same one when a phone is turned and gets the other layout, with all that is written in it.
            key="page"
            id="main"
            tabIndex={-1}
            className="sheet focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            {children}
          </main>
          {hasPanel && (
            <div
              id="beside"
              tabIndex={-1}
              className={`sheet outline-none focus-visible:ring-0 focus-visible:ring-offset-0 ${open || step ? "panel-open" : "panel-idle"}`}
            >
              <OpenPanel />
            </div>
          )}
        </div>
      )}
    </AccountProvider>
  );
}
