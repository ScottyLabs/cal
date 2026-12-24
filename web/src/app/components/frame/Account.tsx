"use client";

import { useEffect, useState } from "react";
import { useEventState } from "~/context/EventStateContext";
import { getUserRole } from "../../utils/api/users";
import ScheduleMenu from "../ScheduleMenu";
import { useConnectGoogle } from "../useConnectGoogle";
import UserMenu from "../UserMenu";

/** The person's schedules and settings. */
export default function Account() {
  const { openPreUpload } = useEventState();
  const google = useConnectGoogle();
  const [canManage, setCanManage] = useState(false);

  useEffect(() => {
    getUserRole()
      .then(({ is_manager, is_admin }) => setCanManage(is_manager || is_admin))
      .catch((error) => {
        console.error("Failed to load role:", error);
        // Managing loads the role again, and says so if that fails.
        setCanManage(true);
      });
  }, []);

  return (
    <div className="mt-auto flex items-center justify-between gap-2 pb-1.5 pt-5">
      <ScheduleMenu />
      <UserMenu canManage={canManage} onUpload={openPreUpload} google={google} />
      {google.modals}
    </div>
  );
}
