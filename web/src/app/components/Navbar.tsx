"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { useAuth } from "~/context/AuthContext";
import { useEventState } from "~/context/EventStateContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { getUserRole } from "../utils/api/users";
import GlobalSearch from "./GlobalSearch";
import ScheduleMenu from "./ScheduleMenu";
import Button from "./ui/Button";
import { useConnectGoogle } from "./useConnectGoogle";
import UserMenu from "./UserMenu";

export default function Navbar() {
  const { isSignedIn, dbUser } = useAuth();
  const { openPreUpload } = useEventState();
  const { isGoogleConnected } = useGcalEvents();
  const google = useConnectGoogle();
  const [canManage, setCanManage] = useState(false);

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
        className="flex h-14 flex-shrink-0 items-center gap-1 border-b border-line bg-surface pl-4 pr-1 md:gap-3 md:px-6"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 md:gap-3">
          <Link href="/" className="flex flex-shrink-0 items-center gap-2 rounded-lg max-md:mr-2">
            <img src="/newLogo.png" alt="CMUCal" className="h-7 w-7 object-contain" />
            <span aria-hidden className="font-medium max-md:hidden">
              CMUCal
            </span>
          </Link>
          <ScheduleMenu />
        </div>
        <GlobalSearch />
        <div className="flex flex-shrink-0 items-center justify-end gap-3 lg:flex-1">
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
          <UserMenu
            canManage={canManage || dbUser?.is_site_admin === true}
            onUpload={openPreUpload}
            google={google}
          />
        </div>
      </nav>
      {google.modals}
    </>
  );
}
