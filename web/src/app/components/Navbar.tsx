"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiMenu } from "react-icons/fi";

import { useAuth } from "~/context/AuthContext";
import { useEventState } from "~/context/EventStateContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { getUserRole } from "../utils/api/users";
import GlobalSearch from "./GlobalSearch";
import ScheduleMenu from "./ScheduleMenu";
import Button from "./ui/Button";
import { useConnectGoogle } from "./useConnectGoogle";
import UserMenu from "./UserMenu";

const PAGES = [
  { href: "/", label: "Home" },
  { href: "/explore", label: "Explore" },
];

export default function Navbar() {
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  const { openPreUpload } = useEventState();
  const { isGoogleConnected } = useGcalEvents();
  const google = useConnectGoogle();
  const [canManage, setCanManage] = useState(false);
  // Explore has its own search box, so the one here shrinks to a button.
  const compactSearch = pathname === "/explore";

  useEffect(() => {
    if (!isSignedIn) return;
    getUserRole()
      .then(({ is_manager, is_admin }) => setCanManage(is_manager || is_admin))
      .catch((err) => {
        console.error("Failed to load role:", err);
        // Uploading and managing load the role again, and say so if that fails.
        setCanManage(true);
      });
  }, [isSignedIn]);

  return (
    <>
      <nav
        aria-label="Main"
        className="flex h-14 flex-shrink-0 items-center gap-1 border-b border-line bg-surface px-1 md:gap-3 md:px-6"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 md:gap-3">
          <button
            type="button"
            aria-label="Open my schedule"
            onClick={() => window.dispatchEvent(new Event("toggleMobileSidebar"))}
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-muted md:hidden"
          >
            <FiMenu size={20} />
          </button>
          <Link href="/" className="flex flex-shrink-0 items-center gap-2 rounded-lg max-md:mr-2">
            <img src="/newLogo.png" alt="CMUCal" className="h-7 w-7 object-contain" />
            <span aria-hidden className="font-medium max-md:hidden">
              CMUCal
            </span>
          </Link>
          <div className="flex gap-1 max-md:hidden">
            {PAGES.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className="flex h-9 items-center rounded-lg px-3 text-sm text-muted transition-colors hover:text-ink aria-[current=page]:bg-fill aria-[current=page]:font-medium aria-[current=page]:text-ink"
              >
                {label}
              </Link>
            ))}
          </div>
          <ScheduleMenu />
        </div>
        <GlobalSearch compact={compactSearch} />
        <div
          className={`flex flex-shrink-0 items-center justify-end gap-3 ${compactSearch ? "" : "lg:flex-1"}`}
        >
          {!google.loading && !isGoogleConnected && (
            <Button variant="quiet" className="max-xl:hidden" onClick={google.open}>
              {google.label}
            </Button>
          )}
          {canManage && (
            <Button variant="outline" className="max-md:hidden" onClick={openPreUpload}>
              Upload
            </Button>
          )}
          <UserMenu canManage={canManage} onUpload={openPreUpload} google={google} />
        </div>
      </nav>
      {google.modals}
    </>
  );
}
