"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { isMapView, isPlanPath, isScreenPath } from "../../utils/open";
import { useSetupStep } from "../../utils/setup";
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
  const step = useSetupStep();
  const isCovered = !!open && !isWide;
  const isMap = isMapView(pathname, useSearchParams());
  const hasPanel = isWide ? isPlan && !!step : !isMap || !!open || !!step;

  if (isScreenPath(pathname)) return children;
  return (
    <AccountProvider>
      {isMobile ? (
        <div className="flex h-full flex-col bg-surface">
          {step && (pathname === "/" || isPlan) ? (
            <main className="min-h-0 flex-1">
              <Setup step={step} />
            </main>
          ) : (
            <>
              <main inert={isCovered} className="relative min-h-0 flex-1 overflow-y-auto">
                {children}
              </main>
              <div inert={isCovered}>
                <PhoneTabs />
              </div>
            </>
          )}
          {open && !isWide && (
            <div className="panel-over fixed inset-0 z-30 bg-surface">
              <OpenPanel />
            </div>
          )}
        </div>
      ) : (
        // The server cannot know the width, so a phone gets this first, and frame.css hides it.
        <div className={`frame ${hasPanel ? "" : "frame-wide"}`}>
          <Sidebar />
          <main className="sheet">{children}</main>
          {hasPanel && (
            <div className={`sheet ${open || step ? "panel-open" : "panel-idle"}`}>
              <OpenPanel />
            </div>
          )}
        </div>
      )}
    </AccountProvider>
  );
}
