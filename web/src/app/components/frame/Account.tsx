"use client";

import { useEffect, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useDraft } from "~/context/DraftContext";
import { getUserRole } from "../../utils/api/users";
import ScheduleMenu from "../ScheduleMenu";
import type { useConnectGoogle } from "../useConnectGoogle";
import UserMenu from "../UserMenu";

/** The person's schedules and settings. */
export default function Account({ google }: { google: ReturnType<typeof useConnectGoogle> }) {
  const { dbUser } = useAuth();
  const { start } = useDraft();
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
    <>
      <ScheduleMenu />
      <UserMenu
        canManage={canManage || dbUser?.is_site_admin === true}
        onHost={() => start()}
        google={google}
      />
    </>
  );
}
