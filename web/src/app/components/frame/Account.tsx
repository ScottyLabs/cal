"use client";

import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useDraft } from "~/context/DraftContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useResource } from "../../hooks/useResource";
import { getFeedback } from "../../utils/api/feedback";
import { getClaims } from "../../utils/api/claims";
import { getHostRequests } from "../../utils/api/events";
import { getMyOrganizations, shortName } from "../../utils/api/organizations";
import { getMyEmails } from "../../utils/api/users";
import { managePath, pathOf } from "../../utils/open";
import { MenuItems } from "../ui/Menu";
import { useConnectGoogle } from "../useConnectGoogle";
import { type Schedules, useSchedules } from "../useSchedules";
import UserMenu, { type Managed } from "../UserMenu";

type AccountContextType = {
  schedules: Schedules;
  google: ReturnType<typeof useConnectGoogle>;
  /** What they can manage, with how many people wait for an answer there. */
  managed: Managed[];
  /** Whether CMU Cal sends emails, so that there is something to choose. */
  hasEmail: boolean;
  /** After what they can manage changed, or someone got an answer. */
  reload: () => void;
};

const REVIEW = "Requests and feedback";

/** Their courses and clubs, the events that they are asked to host, and for site admins who asks to manage one and what people sent. */
async function loadManaged(who: string): Promise<Managed[]> {
  const isSiteAdmin = who === "admin";
  const hosts = await getMyOrganizations();
  const [claims, hosting] = await Promise.all([
    isSiteAdmin || hosts.length > 0 ? getClaims() : [],
    getHostRequests(),
  ]);
  const asked = [...claims, ...hosting.filter(({ is_you }) => !is_you)];
  const pages = hosts.map((host) => ({
    label: `Manage ${shortName(host.name)}`,
    href: managePath(host),
    // A site admin has all of them in one place.
    waiting: isSiteAdmin ? 0 : asked.filter(({ org_id }) => org_id === host.id).length,
  }));
  for (const { is_you, host, event_id: id, day } of hosting) {
    if (!is_you) continue;
    const href = pathOf({ kind: "event", id, day })!;
    pages.push({ label: `${host} asked you to host`, href, waiting: 1 });
  }
  if (!isSiteAdmin) return pages;
  const waiting = asked.length + (await getFeedback()).length;
  return [...pages, { label: REVIEW, href: "/manager", waiting }];
}

const NONE: Managed[] = [];

const isEmailOn = async () => (await getMyEmails()).is_on;

/** Null for someone who is not signed in. */
const AccountContext = createContext<AccountContextType | null>(null);

/** The person's schedules and settings, whose menus are in other places on a phone. Their dialogs are here. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { dbUser } = useAuth();
  const schedules = useSchedules();
  const google = useConnectGoogle();
  const { data: hasEmail = false } = useResource(isEmailOn, "");
  const [version, setVersion] = useState(0);
  const { data: managed = NONE } = useResource(
    loadManaged,
    dbUser?.is_site_admin ? "admin" : "",
    version,
  );
  const reload = useCallback(() => setVersion((n) => n + 1), []);

  return (
    <AccountContext.Provider value={{ schedules, google, managed, hasEmail, reload }}>
      {children}
      {schedules.dialog}
      {google.modals}
    </AccountContext.Provider>
  );
}

const nothing = () => undefined;

export const useAccountReload = () => useContext(AccountContext)?.reload ?? nothing;

/** How many requests and how much feedback wait for a site admin, once that is known. */
export const useWaiting = () =>
  useContext(AccountContext)?.managed.find(({ label }) => label === REVIEW)?.waiting;

export const useSubscribe = () => useContext(AccountContext)?.schedules.subscribe ?? nothing;

/** At the bottom of the sidebar. */
export function Account() {
  const account = useContext(AccountContext);
  const { start } = useDraft();
  if (!account) return null;
  const { schedules, google, managed, hasEmail } = account;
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
        <UserMenu managed={managed} onHost={() => start()} hasEmail={hasEmail} google={google} />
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
  const { schedules, google, managed, hasEmail } = account;
  return (
    <UserMenu
      managed={managed}
      onHost={() => start()}
      hasEmail={hasEmail}
      google={google}
      schedules={schedules.items}
    />
  );
}
