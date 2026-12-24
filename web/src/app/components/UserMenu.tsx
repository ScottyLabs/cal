"use client";

import { useState } from "react";
import { Menu, MenuButton, MenuItem as HeadlessItem } from "@headlessui/react";
import { useTheme } from "next-themes";
import { useAuth } from "~/context/AuthContext";
import FeedbackModal from "./FeedbackModal";
import { MenuDivider, MenuItem, MenuItems } from "./ui/Menu";

const THEMES = ["system", "light", "dark"];

type Props = {
  canManage: boolean;
  onUpload: () => void;
  google: { label: string; loading: boolean; open: () => void };
};

function initials(name?: string, email?: string): string {
  const source = [name?.trim(), email?.split("@")[0]].find(Boolean) ?? "?";
  const parts = source.split(/\s+/u).filter(Boolean);
  const letters =
    parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : source.slice(0, 2);
  return letters.toUpperCase();
}

export default function UserMenu({ canManage, onUpload, google }: Props) {
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  if (!user) return null;

  return (
    <Menu>
      <MenuButton
        aria-label="Account"
        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full max-md:h-11 max-md:w-11"
      >
        <span className="num flex h-[30px] w-[30px] items-center justify-center rounded-full bg-fill-strong text-[13px]">
          {initials(user.name, user.email)}
        </span>
      </MenuButton>
      <MenuItems>
        <div className="w-60">
          <div className="break-words px-2.5 py-1.5">
            {user.name && <p className="font-semibold">{user.name}</p>}
            <p className="text-muted">{user.email?.replace(/@andrew\.cmu\.edu$/u, "")}</p>
          </div>
          <MenuDivider />
          {!google.loading && <MenuItem onClick={google.open}>{google.label}</MenuItem>}
          <MenuItem onClick={onUpload}>Upload events</MenuItem>
          {canManage && <MenuItem href="/manager">Manage clubs and courses</MenuItem>}
          <MenuItem onClick={() => setFeedbackOpen(true)}>Send feedback</MenuItem>
          <MenuDivider />
          <div role="group" aria-label="Theme" className="flex items-center px-2.5 py-0.5">
            <span aria-hidden className="mr-auto">
              Theme
            </span>
            {THEMES.map((option) => (
              <HeadlessItem key={option}>
                <button
                  type="button"
                  aria-current={theme === option}
                  onClick={() => setTheme(option)}
                  className="h-7 rounded-[7px] px-2 capitalize text-muted aria-[current=true]:bg-fill-strong aria-[current=true]:text-ink data-[focus]:bg-fill data-[focus]:text-ink max-md:h-11"
                >
                  {option}
                </button>
              </HeadlessItem>
            ))}
          </div>
          <MenuDivider />
          <MenuItem onClick={() => void signOut()}>Sign out</MenuItem>
        </div>
      </MenuItems>
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </Menu>
  );
}
