"use client";

import type { ReactNode } from "react";
import { Menu } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useUpdates } from "~/context/UpdatesContext";
import { useNextTheme } from "../hooks/useNextTheme";
import { shortName } from "../utils/api/organizations";
import { FIND_PATH, managePath, pathOf } from "../utils/open";
import type { Org } from "../utils/types";
import HostMark from "./host/HostMark";
import Icon from "./ui/Icon";
import { MenuGroup, MenuItem, MenuItems } from "./ui/Menu";
import type { useConnectGoogle } from "./useConnectGoogle";
import type { useSchedules } from "./useSchedules";

/** Each press is the next one, and the menu stays. */
function ThemeItem() {
  const { theme, next } = useNextTheme();
  return (
    <MenuItem
      note={theme}
      onClick={(e) => {
        e.preventDefault();
        next();
      }}
    >
      Theme
    </MenuItem>
  );
}

export type Dialog = "email" | "feedback" | "delete";

type Props = {
  schedules: Pick<
    ReturnType<typeof useSchedules>,
    "semesters" | "currentId" | "choose" | "subscribe" | "isShared"
  >;
  google: Pick<ReturnType<typeof useConnectGoogle>, "label" | "isConnected" | "open">;
  /** The courses and clubs they help to run. */
  managed: Org[];
  /** Whether CMU Cal sends emails, so that there is something to choose. */
  hasEmail: boolean;
  /** Opens what is asked there. */
  onAsk: (dialog: Dialog) => void;
  /** The `MenuButton`. */
  children: ReactNode;
  /** Where the menu opens, see MenuItems. */
  to?: "top start";
};

/** Everything about the person that is not on a page: the same on a phone and a computer. */
export default function UserMenu(props: Props) {
  const { schedules, google, managed, hasEmail, onAsk, children, to } = props;
  const { user, dbUser, signOut } = useAuth();
  const { semesters, currentId, choose, subscribe, isShared } = schedules;
  const { waiting } = useUpdates();
  const isAdmin = !!dbUser?.is_site_admin;
  const ownHost = dbUser?.host_id;

  if (!user) return null;
  return (
    <Menu>
      {children}
      <MenuItems to={to}>
        <div className="w-64 text-14 leading-5 max-md:w-72">
          {semesters.length > 1 && (
            <MenuGroup>
              {semesters.map(({ id, name }) => (
                <MenuItem
                  key={id}
                  onClick={() => choose(id)}
                  note={
                    id === currentId && (
                      <>
                        <Icon name="check" className="text-ink" />
                        <span className="sr-only">, selected</span>
                      </>
                    )
                  }
                >
                  <span className={id === currentId ? "" : "text-muted"}>{name}</span>
                </MenuItem>
              ))}
            </MenuGroup>
          )}
          <MenuGroup title="Your week">
            <MenuItem href={FIND_PATH}>Find a time</MenuItem>
            <MenuItem href="/week">Share your week</MenuItem>
            <MenuItem onClick={google.open} note={google.isConnected && "Connected"}>
              {google.label}
            </MenuItem>
            <MenuItem onClick={subscribe} note={isShared && "On"}>
              Add to another calendar
            </MenuItem>
          </MenuGroup>
          {(managed.length > 0 || isAdmin || ownHost) && (
            <MenuGroup title="You manage">
              {ownHost && (
                <MenuItem href={pathOf({ kind: "club", id: ownHost })!}>Your events</MenuItem>
              )}
              {managed.map((host) => (
                <MenuItem key={host.id} href={managePath(host)}>
                  <HostMark {...host} size={20} />
                  {shortName(host.name) === host.name && (
                    <span className="truncate">{host.name}</span>
                  )}
                </MenuItem>
              ))}
              {isAdmin && (
                <MenuItem href="/manager" note={waiting || undefined}>
                  Requests and feedback
                </MenuItem>
              )}
            </MenuGroup>
          )}
          <MenuGroup>
            {hasEmail && <MenuItem onClick={() => onAsk("email")}>Email</MenuItem>}
            <ThemeItem />
            <MenuItem onClick={() => onAsk("feedback")}>Send feedback</MenuItem>
            <MenuItem href="/privacy">Privacy</MenuItem>
          </MenuGroup>
          <MenuGroup>
            <MenuItem
              onClick={() => void signOut()}
              note={user.email?.replace(/@andrew\.cmu\.edu$/u, "")}
            >
              Sign out
            </MenuItem>
            <MenuItem onClick={() => onAsk("delete")}>
              <span className="text-muted">Delete account</span>
            </MenuItem>
          </MenuGroup>
        </div>
      </MenuItems>
    </Menu>
  );
}
