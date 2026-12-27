"use client";

import { type ReactNode, useState } from "react";
import { Menu, MenuButton, MenuItem as HeadlessItem } from "@headlessui/react";
import { useTheme } from "next-themes";
import { useAuth } from "~/context/AuthContext";
import EmailSettings from "./EmailSettings";
import FeedbackModal from "./FeedbackModal";
import Icon from "./ui/Icon";
import { buttonClass } from "./ui/Button";
import { MenuDivider, MenuItem, MenuItems } from "./ui/Menu";

const THEMES = ["system", "light", "dark"];

/** Every item closes the menu, and the chosen one is marked the next time. */
function ThemeChoice() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="group" aria-label="Theme" className="flex items-center px-2.5">
      <span aria-hidden className="mr-auto">
        Theme
      </span>
      {THEMES.map((option) => (
        <HeadlessItem key={option}>
          <button
            type="button"
            aria-current={theme === option}
            onClick={() => setTheme(option)}
            className="h-10 rounded-control px-2 capitalize text-muted aria-[current=true]:font-semibold aria-[current=true]:text-ink data-[focus]:bg-fill"
          >
            {option}
          </button>
        </HeadlessItem>
      ))}
    </div>
  );
}

type Props = {
  canManage: boolean;
  /** What waits for an answer of this person. */
  requests?: number;
  onHost: () => void;
  /** Whether CMU Cal sends emails. */
  hasEmail?: boolean;
  google: { label: string; loading: boolean; open: () => void };
  /** On a phone, which has no sidebar: the items of the schedules. The theme is then here too. */
  schedules?: ReactNode;
};

export default function UserMenu({
  canManage,
  requests = 0,
  onHost,
  hasEmail = false,
  google,
  schedules,
}: Props) {
  const { user, signOut } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);

  if (!user) return null;
  const waiting = requests > 0 && `${requests} to review`;

  return (
    <Menu>
      {schedules ? (
        <MenuButton
          aria-label={["Account", waiting].filter(Boolean).join(", ")}
          className={`relative ${buttonClass({ variant: "quiet", size: "icon" })}`}
        >
          <Icon name="people" size={19} />
          {waiting && <span className="absolute right-1 top-1.5 h-2 w-2 rounded-full bg-now" />}
        </MenuButton>
      ) : (
        <MenuButton className="flex-shrink-0 rounded text-12 text-faint hover:text-ink">
          Account
          {waiting && (
            <>
              <b aria-hidden className="ml-1.5 font-semibold text-now">
                {requests}
              </b>
              <span className="sr-only">, {waiting}</span>
            </>
          )}
        </MenuButton>
      )}
      <MenuItems>
        <div className="w-60">
          <div className="break-words px-2.5 py-1.5">
            {user.name && <p className="font-semibold">{user.name}</p>}
            <p className="text-muted">{user.email?.replace(/@andrew\.cmu\.edu$/u, "")}</p>
          </div>
          <MenuDivider />
          {schedules && (
            <>
              {schedules}
              <MenuDivider />
            </>
          )}
          {!google.loading && <MenuItem onClick={google.open}>{google.label}</MenuItem>}
          {hasEmail && <MenuItem onClick={() => setEmailOpen(true)}>Email</MenuItem>}
          <MenuItem onClick={onHost}>Host an event</MenuItem>
          {schedules ? (
            <MenuItem href="/focus">Focus</MenuItem>
          ) : (
            <MenuItem href="/screen">Campus screen</MenuItem>
          )}
          {canManage && (
            <MenuItem href="/manager">
              Manage clubs and courses
              {waiting && (
                <span className="font-semibold text-now">
                  <span aria-hidden>{requests}</span>
                  <span className="sr-only">, {waiting}</span>
                </span>
              )}
            </MenuItem>
          )}
          <MenuItem onClick={() => setFeedbackOpen(true)}>Send feedback</MenuItem>
          <MenuDivider />
          {schedules && <ThemeChoice />}
          <MenuItem onClick={() => void signOut()}>Sign out</MenuItem>
        </div>
      </MenuItems>
      {emailOpen && <EmailSettings onClose={() => setEmailOpen(false)} />}
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </Menu>
  );
}
