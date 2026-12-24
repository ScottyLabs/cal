"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useEventState } from "~/context/EventStateContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { getUserRole } from "../../utils/api/users";
import GlobalSearch from "../search/GlobalSearch";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { MenuItems } from "../ui/Menu";
import { useConnectGoogle } from "../useConnectGoogle";
import { type Schedules, useSchedules } from "../useSchedules";
import UserMenu from "../UserMenu";

type AccountContextType = {
  schedules: Schedules;
  google: ReturnType<typeof useConnectGoogle>;
  canManage: boolean;
};

/** Null for someone who is not signed in. */
const AccountContext = createContext<AccountContextType | null>(null);

/** The person's schedules and settings, whose menus are in other places on a phone. Their dialogs are here. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { dbUser } = useAuth();
  const schedules = useSchedules();
  const google = useConnectGoogle();
  const [runsSome, setRunsSome] = useState(false);
  const canManage = runsSome || dbUser?.is_site_admin === true;

  useEffect(() => {
    getUserRole()
      .then(({ is_manager, is_admin }) => setRunsSome(is_manager || is_admin))
      .catch((error) => {
        console.error("Failed to load role:", error);
        // Managing loads the role again, and says so if that fails.
        setRunsSome(true);
      });
  }, []);

  return (
    <AccountContext.Provider value={{ schedules, google, canManage }}>
      {children}
      {schedules.dialog}
      {google.modals}
    </AccountContext.Provider>
  );
}

/** At the bottom of the sidebar. */
export function Account() {
  const account = useContext(AccountContext);
  const { openPreUpload } = useEventState();
  if (!account) return null;
  const { schedules, google, canManage } = account;
  return (
    <div className="mt-auto flex items-center justify-between gap-3 pb-1.5 pt-5 text-xs text-faint">
      {!schedules.isLoading && (
        <Menu>
          <MenuButton
            aria-label={schedules.name && `Schedule: ${schedules.name}`}
            className="min-w-0 truncate rounded hover:text-ink"
          >
            {schedules.name ?? "Schedules"}
          </MenuButton>
          <MenuItems align="start">
            <div className="w-56">{schedules.items}</div>
          </MenuItems>
        </Menu>
      )}
      <span className="ml-auto flex">
        <UserMenu canManage={canManage} onUpload={openPreUpload} google={google} />
      </span>
    </div>
  );
}

/** For the end of the title row of a page. Shows nothing beside a sidebar, which has the same. */
export function PhoneAccount() {
  const account = useContext(AccountContext);
  const { openPreUpload } = useEventState();
  const isMobile = useIsMobile();
  if (!account || !isMobile) return null;
  const { schedules, google, canManage } = account;
  return (
    <UserMenu
      canManage={canManage}
      onUpload={openPreUpload}
      google={google}
      schedules={schedules.items}
    />
  );
}

/** For the title row of the calendar on a phone: search, a new event and the account. */
export function PhoneTools() {
  const { show } = useOpen();
  if (!useIsMobile()) return null;
  return (
    <>
      <GlobalSearch />
      <Button
        variant="quiet"
        size="icon"
        aria-label="Host an event"
        onClick={() => show({ kind: "draft" })}
      >
        <Icon name="plus" size={19} />
      </Button>
      <PhoneAccount />
    </>
  );
}
