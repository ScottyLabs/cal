"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useDraft } from "~/context/DraftContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useResource } from "../../hooks/useResource";
import { getFeedback } from "../../utils/api/feedback";
import { getClaims } from "../../utils/api/claims";
import { getMyOrganizations } from "../../utils/api/organizations";
import { getMyEmails } from "../../utils/api/users";
import { MenuItems } from "../ui/Menu";
import { useConnectGoogle } from "../useConnectGoogle";
import { type Schedules, useSchedules } from "../useSchedules";
import UserMenu from "../UserMenu";

type AccountContextType = {
  schedules: Schedules;
  google: ReturnType<typeof useConnectGoogle>;
  canManage: boolean;
  /** Whether CMU Cal sends emails, so that there is something to choose. */
  hasEmail: boolean;
  /** How many people wait for an answer: to run a club or course, and for site admins to their feedback. */
  requests: number;
  /** After one was answered. */
  recount: () => void;
};

const WAITING = { "": [], some: [getClaims], all: [getClaims, getFeedback] };

const countWaiting = async (which: string) =>
  (await Promise.all(WAITING[which as keyof typeof WAITING].map((get) => get()))).flat().length;

const isEmailOn = async () => (await getMyEmails()).is_on;

/** Null for someone who is not signed in. */
const AccountContext = createContext<AccountContextType | null>(null);

/** The person's schedules and settings, whose menus are in other places on a phone. Their dialogs are here. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { dbUser } = useAuth();
  const schedules = useSchedules();
  const google = useConnectGoogle();
  const { data: hasEmail = false } = useResource(isEmailOn, "");
  const [runsSome, setRunsSome] = useState(false);
  const canManage = runsSome || dbUser?.is_site_admin === true;
  const { data: requests = 0, retry: recount } = useResource(
    countWaiting,
    dbUser?.is_site_admin ? "all" : canManage ? "some" : "",
  );

  useEffect(() => {
    getMyOrganizations()
      .then((orgs) => setRunsSome(orgs.length > 0))
      .catch((error) => {
        console.error("Failed to load what the person runs:", error);
        // Managing loads it again, and says so if that fails.
        setRunsSome(true);
      });
  }, []);

  return (
    <AccountContext.Provider value={{ schedules, google, canManage, hasEmail, requests, recount }}>
      {children}
      {schedules.dialog}
      {google.modals}
    </AccountContext.Provider>
  );
}

const nothing = () => undefined;

export const useRecountRequests = () => useContext(AccountContext)?.recount ?? nothing;

export const useSubscribe = () => useContext(AccountContext)?.schedules.subscribe ?? nothing;

/** At the bottom of the sidebar. */
export function Account() {
  const account = useContext(AccountContext);
  const { start } = useDraft();
  if (!account) return null;
  const { schedules, google, canManage, hasEmail, requests } = account;
  return (
    <div className="mt-auto flex items-center justify-between gap-3 pb-1.5 pt-5 text-12 text-faint">
      {schedules.term && (
        <Menu>
          <MenuButton
            aria-label={`Schedule: ${schedules.term}`}
            className="min-w-0 truncate rounded hover:text-ink"
          >
            {schedules.term}
          </MenuButton>
          <MenuItems align="start">
            <div className="w-56">{schedules.items}</div>
          </MenuItems>
        </Menu>
      )}
      <span className="ml-auto flex">
        <UserMenu
          canManage={canManage}
          requests={requests}
          onHost={() => start()}
          hasEmail={hasEmail}
          google={google}
        />
      </span>
    </div>
  );
}

/** For the end of the title row of a page. Shows nothing beside a sidebar, which has the same. */
export function PhoneAccount() {
  const account = useContext(AccountContext);
  const { start } = useDraft();
  const isMobile = useIsMobile();
  if (!account || !isMobile) return null;
  const { schedules, google, canManage, hasEmail, requests } = account;
  return (
    <UserMenu
      canManage={canManage}
      requests={requests}
      onHost={() => start()}
      hasEmail={hasEmail}
      google={google}
      schedules={schedules.items}
    />
  );
}
