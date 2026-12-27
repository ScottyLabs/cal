"use client";

import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useResource } from "../../hooks/useResource";
import { getMyOrganizations } from "../../utils/api/organizations";
import { getMyEmails } from "../../utils/api/users";
import type { Org } from "../../utils/types";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { useConnectGoogle } from "../useConnectGoogle";
import { useSchedules } from "../useSchedules";
import UserMenu from "../UserMenu";

type AccountContextType = {
  schedules: ReturnType<typeof useSchedules>;
  google: ReturnType<typeof useConnectGoogle>;
  managed: Org[];
  /** It is not known yet what they manage. */
  isWaiting: boolean;
  hasEmail: boolean;
  /** After what they can manage changed. */
  reload: () => void;
};

const NONE: Org[] = [];

const isEmailOn = async () => (await getMyEmails()).is_on;

/** Null for someone who is not signed in. */
const AccountContext = createContext<AccountContextType | null>(null);

/** The person's schedules and settings, whose menu is in another place on a phone. Their dialogs are here. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const schedules = useSchedules();
  const google = useConnectGoogle();
  const { data: hasEmail = false } = useResource(isEmailOn, "");
  const [version, setVersion] = useState(0);
  const { data: managed, error } = useResource(getMyOrganizations, "", version);
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  const isWaiting = !managed && !error;

  return (
    <AccountContext.Provider
      value={{ schedules, google, managed: managed ?? NONE, isWaiting, hasEmail, reload }}
    >
      {children}
      {schedules.dialog}
      {google.modals}
    </AccountContext.Provider>
  );
}

const nothing = () => undefined;

export const useAccountReload = () => useContext(AccountContext)?.reload ?? nothing;

export const useSubscribe = () => useContext(AccountContext)?.schedules.subscribe ?? nothing;

/** The courses and clubs that the person helps to run. */
export function useManaged() {
  const { managed = NONE, isWaiting = false } = useContext(AccountContext) ?? {};
  return { managed, isWaiting };
}

/** At the foot of the sidebar: who is signed in and the semester that is shown, which open the menu. */
export function Account() {
  const account = useContext(AccountContext);
  const { user } = useAuth();
  if (!account || !user) return null;
  const { term } = account.schedules;
  const name = user.name || user.email;
  return (
    <div className="flex-shrink-0 border-t border-line-strong pt-1.5">
      <UserMenu {...account} to="top start">
        <MenuButton
          aria-label={["Account", name, term].filter(Boolean).join(", ")}
          className="-mx-1.5 flex h-9 w-[calc(100%+12px)] items-center gap-2 rounded-control px-1.5 text-left hover:bg-fill data-[open]:bg-fill"
        >
          <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
          <span className="flex-shrink-0 text-12 text-muted">{term}</span>
          <Icon name="more" className="text-muted" />
        </MenuButton>
      </UserMenu>
    </div>
  );
}

/** For the end of the title row of a page. Shows nothing beside a sidebar, which has the same. */
export function PhoneAccount() {
  const account = useContext(AccountContext);
  const isMobile = useIsMobile();
  if (!account || !isMobile) return null;
  return (
    <UserMenu {...account}>
      <MenuButton aria-label="Account" className={buttonClass({ variant: "quiet", size: "icon" })}>
        <Icon name="people" size={19} />
      </MenuButton>
    </UserMenu>
  );
}
