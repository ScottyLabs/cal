"use client";

import { type ReactNode, useState } from "react";
import { Menu } from "@headlessui/react";
import { useTheme } from "next-themes";
import { useAuth } from "~/context/AuthContext";
import { useUpdates } from "~/context/UpdatesContext";
import { shortName } from "../utils/api/organizations";
import { FIND_PATH, managePath } from "../utils/open";
import type { Org } from "../utils/types";
import DeleteAccount from "./DeleteAccount";
import EmailSettings from "./EmailSettings";
import FeedbackModal from "./FeedbackModal";
import HostMark from "./host/HostMark";
import Icon from "./ui/Icon";
import { MenuGroup, MenuItem, MenuItems } from "./ui/Menu";
import type { useConnectGoogle } from "./useConnectGoogle";
import type { useSchedules } from "./useSchedules";

const THEMES: Record<string, string> = { system: "System", light: "Light", dark: "Dark" };

/** Each press is the next one, and the menu stays. After that of the system comes the one that looks different. */
function ThemeItem() {
  const { theme = "system", systemTheme, setTheme } = useTheme();
  const order = systemTheme === "dark" ? ["system", "light", "dark"] : ["system", "dark", "light"];
  return (
    <MenuItem
      note={THEMES[theme]}
      onClick={(e) => {
        e.preventDefault();
        setTheme(order[(order.indexOf(theme) + 1) % order.length]!);
      }}
    >
      Theme
    </MenuItem>
  );
}

type Props = {
  schedules: Pick<
    ReturnType<typeof useSchedules>,
    "semesters" | "currentId" | "choose" | "subscribe"
  >;
  google: Pick<ReturnType<typeof useConnectGoogle>, "label" | "isConnected" | "open">;
  /** The courses and clubs they help to run. */
  managed: Org[];
  /** Whether CMU Cal sends emails, so that there is something to choose. */
  hasEmail: boolean;
  /** The `MenuButton`. */
  children: ReactNode;
  /** Where the menu opens, see MenuItems. */
  to?: "top start";
};

/** Everything about the person that is not on a page: the same on a phone and a computer. */
export default function UserMenu(props: Props) {
  const { schedules, google, managed, hasEmail, children, to } = props;
  const { user, dbUser, signOut } = useAuth();
  const [dialog, setDialog] = useState<"email" | "feedback" | "delete">();
  const close = () => setDialog(undefined);
  const { semesters, currentId, choose, subscribe } = schedules;
  const { waiting } = useUpdates();
  const isAdmin = !!dbUser?.is_site_admin;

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
            <MenuItem onClick={subscribe}>Add to another calendar</MenuItem>
          </MenuGroup>
          {(managed.length > 0 || isAdmin) && (
            <MenuGroup title="You manage">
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
            {hasEmail && <MenuItem onClick={() => setDialog("email")}>Email</MenuItem>}
            <ThemeItem />
            <MenuItem onClick={() => setDialog("feedback")}>Send feedback</MenuItem>
          </MenuGroup>
          <MenuGroup>
            <MenuItem
              onClick={() => void signOut()}
              note={user.email?.replace(/@andrew\.cmu\.edu$/u, "")}
            >
              Sign out
            </MenuItem>
            <MenuItem onClick={() => setDialog("delete")}>
              <span className="text-muted">Delete account</span>
            </MenuItem>
          </MenuGroup>
        </div>
      </MenuItems>
      {dialog === "email" && <EmailSettings onClose={close} />}
      {dialog === "feedback" && <FeedbackModal onClose={close} />}
      {dialog === "delete" && <DeleteAccount hasGoogle={google.isConnected} onClose={close} />}
    </Menu>
  );
}
