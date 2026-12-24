"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { Menu, MenuButton } from "@headlessui/react";
import { FiCheck, FiChevronDown, FiMinus, FiMoreHorizontal } from "react-icons/fi";
import { useUser } from "~/context/UserContext";
import { shortName } from "../utils/api/organizations";
import type { Organization } from "../utils/types";
import OrgName from "./OrgName";
import Button, { buttonClass } from "./ui/Button";
import { MenuItem, MenuItems } from "./ui/Menu";

const TAP_TARGET = "max-md:h-11 max-md:w-10";

type CheckboxProps = {
  color: string;
  checked: boolean;
  mixed?: boolean;
  onChange: () => void;
  label?: string;
  children?: ReactNode;
};

function Checkbox({ color, checked, mixed = false, onChange, label, children }: CheckboxProps) {
  const mark = "pointer-events-none absolute inset-0 m-auto hidden text-white";
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 pr-3 text-sm md:min-h-9">
      <span className="relative flex h-4 w-4 flex-shrink-0" style={{ color }}>
        <input
          type="checkbox"
          aria-label={label}
          checked={checked}
          ref={(input) => {
            if (input) input.indeterminate = mixed;
          }}
          onChange={onChange}
          className="peer h-4 w-4 cursor-pointer appearance-none rounded border-[1.5px] border-current checked:bg-current indeterminate:bg-current"
        />
        <FiCheck aria-hidden size={12} strokeWidth={3.5} className={`${mark} peer-checked:block`} />
        <FiMinus
          aria-hidden
          size={12}
          strokeWidth={3.5}
          className={`${mark} peer-indeterminate:block`}
        />
      </span>
      {children}
    </label>
  );
}

/** A course or club in the schedule. Its checkbox shows or hides its events, in the color they have on the calendar. */
export default function OrgRow({
  org,
  href,
  color,
  children,
}: {
  org: Organization;
  href: string;
  color: string;
  /** Under the name. */
  children?: ReactNode;
}) {
  const { visibleCategories, setCategoriesVisible, removeOrg } = useUser();
  const [open, setOpen] = useState(false);
  const categoriesId = useId();

  // Every course has a "Lectures" category, most of them empty.
  const categories = org.categories.filter(({ name }) => org.events[name]?.length);
  const shown = categories.filter(({ id }) => visibleCategories.has(id)).length;
  const allShown = shown === categories.length;
  const name = shortName(org.name);

  return (
    <li>
      <div className="flex items-start">
        {categories.length > 0 ? (
          <Checkbox
            color={color}
            label={`Show ${name} on the calendar`}
            checked={allShown}
            mixed={shown > 0 && !allShown}
            onChange={() =>
              setCategoriesVisible(
                categories.map(({ id }) => id),
                !allShown,
              )
            }
          />
        ) : (
          <span className="flex h-11 w-7 flex-shrink-0 items-center pl-1 md:h-9">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1 py-3 text-sm md:py-2">
          <Link href={href} title={org.name} className="line-clamp-2 hover:underline">
            <OrgName name={org.name} />
          </Link>
          {children ??
            (categories.length === 0 && <p className="text-[13px] text-muted">No events yet</p>)}
        </div>
        <div className="-mr-2 ml-1 flex h-11 items-center md:h-9">
          {categories.length > 1 && (
            <Button
              variant="quiet"
              size="icon"
              className={TAP_TARGET}
              aria-label={`Kinds of events in ${name}`}
              aria-expanded={open}
              aria-controls={categoriesId}
              onClick={() => setOpen(!open)}
            >
              <FiChevronDown size={16} className={`transition ${open ? "rotate-180" : ""}`} />
            </Button>
          )}
          <Menu>
            <MenuButton
              aria-label={`More options for ${name}`}
              className={`${buttonClass({ variant: "quiet", size: "icon" })} ${TAP_TARGET}`}
            >
              <FiMoreHorizontal size={16} />
            </MenuButton>
            <MenuItems>
              <MenuItem href={href}>Open page</MenuItem>
              <MenuItem danger onClick={() => void removeOrg(org.org_id)}>
                Remove
              </MenuItem>
            </MenuItems>
          </Menu>
        </div>
      </div>
      {open && (
        <ul id={categoriesId} className="pb-2 pl-7">
          {categories.map((category) => {
            const visible = visibleCategories.has(category.id);
            return (
              <li key={category.id}>
                <Checkbox
                  color={color}
                  checked={visible}
                  onChange={() => setCategoriesVisible([category.id], !visible)}
                >
                  {category.name}
                </Checkbox>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
