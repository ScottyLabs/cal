"use client";

import { useCallback, useState } from "react";
import { Menu, MenuButton, MenuItem as HeadlessItem } from "@headlessui/react";
import { useTheme } from "next-themes";

import { useAuth } from "~/context/AuthContext";
import FeedbackModal from "./FeedbackModal";
import { MenuItem, MenuItems } from "./ui/Menu";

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
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);

  if (!user) return null;

  return (
    <Menu>
      <MenuButton
        aria-label="Account"
        className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full md:h-8 md:w-8"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-fill-strong text-xs font-medium text-ink">
          {initials(user.name, user.email)}
        </span>
      </MenuButton>
      <MenuItems>
        <div className="w-64">
          <div className="break-words px-3 py-2 text-sm">
            {user.name && <p className="font-medium">{user.name}</p>}
            <p className="text-muted">{user.email?.replace(/@andrew\.cmu\.edu$/u, "")}</p>
          </div>
          <div className="my-1 border-t border-line" />
          {!google.loading && <MenuItem onClick={google.open}>{google.label}</MenuItem>}
          <MenuItem onClick={onUpload}>Upload events</MenuItem>
          {canManage && <MenuItem href="/manager">Manage clubs</MenuItem>}
          <MenuItem onClick={() => setFeedbackOpen(true)}>Send feedback</MenuItem>
          <div className="my-1 border-t border-line" />
          <div role="group" aria-label="Theme" className="flex items-center gap-1 px-3 py-1">
            <span aria-hidden className="mr-auto text-sm">
              Theme
            </span>
            {THEMES.map((option) => (
              <HeadlessItem key={option}>
                <button
                  type="button"
                  aria-current={theme === option}
                  onClick={() => setTheme(option)}
                  className="h-8 rounded-lg px-2 text-[13px] capitalize text-muted aria-[current=true]:bg-fill-strong aria-[current=true]:text-ink data-[focus]:bg-fill data-[focus]:text-ink max-md:h-11"
                >
                  {option}
                </button>
              </HeadlessItem>
            ))}
          </div>
          <div className="my-1 border-t border-line" />
          <MenuItem onClick={() => void signOut()}>Sign out</MenuItem>
        </div>
      </MenuItems>
      {feedbackOpen && <FeedbackModal onClose={closeFeedback} />}
    </Menu>
  );
}
