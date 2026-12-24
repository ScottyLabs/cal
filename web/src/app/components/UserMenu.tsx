"use client";

// Account menu in the navbar.
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useCallback, useState } from "react";
import { FiCalendar, FiLogOut, FiMessageSquare } from "react-icons/fi";
import { GrUserManager } from "react-icons/gr";

import { useAuth } from "~/context/AuthContext";
import FeedbackModal from "./FeedbackModal";

type Props = {
  showAdminDashboard: boolean;
  onOpenAdminDashboard: () => void;
  google?: { label: string; loading: boolean; open: () => void };
};

const ITEM =
  "flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-gray-700 data-[focus]:bg-gray-100 data-[disabled]:opacity-50 dark:text-gray-200 dark:data-[focus]:bg-[#232733]";

function initials(name?: string, email?: string): string {
  const source = [name?.trim(), email?.split("@")[0]].find(Boolean) ?? "?";
  const parts = source.split(/\s+/u).filter(Boolean);
  const letters =
    parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : source.slice(0, 2);
  return letters.toUpperCase();
}

export default function UserMenu({ showAdminDashboard, onOpenAdminDashboard, google }: Props) {
  const { user, signOut } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);

  if (!user) return null;

  return (
    <Menu as="div" className="relative">
      <MenuButton
        aria-label="Account menu"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#C41230] text-xs font-semibold text-white"
      >
        {initials(user.name, user.email)}
      </MenuButton>
      <MenuItems
        modal={false}
        className="absolute right-0 z-50 mt-2 w-64 rounded-lg border border-gray-200 bg-white py-2 shadow-lg focus:outline-none dark:border-[#262A32] dark:bg-[#1C1F26]"
      >
        <div className="px-4 pb-2 text-sm">
          {user.name && <p className="font-medium text-gray-900 dark:text-gray-100">{user.name}</p>}
          {user.email && <p className="truncate text-gray-500 dark:text-gray-400">{user.email}</p>}
        </div>
        <div className="border-t border-gray-100 dark:border-[#262A32]" />
        {showAdminDashboard && (
          <MenuItem as="button" type="button" onClick={onOpenAdminDashboard} className={ITEM}>
            <GrUserManager /> Open Admin Dashboard
          </MenuItem>
        )}
        {google && (
          <MenuItem
            as="button"
            type="button"
            disabled={google.loading}
            onClick={google.open}
            className={ITEM}
          >
            <FiCalendar /> {google.label}
          </MenuItem>
        )}
        <MenuItem as="button" type="button" onClick={() => setFeedbackOpen(true)} className={ITEM}>
          <FiMessageSquare /> Send feedback
        </MenuItem>
        <MenuItem as="button" type="button" onClick={() => void signOut()} className={ITEM}>
          <FiLogOut /> Sign out
        </MenuItem>
      </MenuItems>
      {feedbackOpen && <FeedbackModal onClose={closeFeedback} />}
    </Menu>
  );
}
