import type { ReactNode } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { FiMoreHorizontal } from "react-icons/fi";
import { buttonClass } from "@components/ui/Button";
import { MenuItems } from "@components/ui/Menu";
import type { Org } from "../utils/types";

export const count = (n: number, noun: string, nouns = `${noun}s`) =>
  `${n} ${n === 1 ? noun : nouns}`;

/** "a, b and c" */
export const list = (items: string[]) => new Intl.ListFormat("en-GB").format(items);

export const kindOf = ({ type }: Org) => (type === "COURSE" ? "course" : "club");

type SectionProps = { title: string; hint?: string; action?: ReactNode; children: ReactNode };

export function Section({ title, hint, action, children }: SectionProps) {
  return (
    <section className="mt-9">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <h2 className="text-[15px] font-bold">{title}</h2>
        {action}
      </div>
      {hint && <p className="text-muted">{hint}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line border-y border-line empty:hidden">{children}</ul>;
}

/** `menu` holds the MenuItems of the row; `name` is what they act on. */
export function Row({
  name,
  menu,
  children,
}: {
  name: string;
  menu?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex min-h-11 items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {menu && (
        <Menu>
          <MenuButton
            aria-label={`Options for ${name}`}
            className={`${buttonClass({ variant: "quiet", size: "icon" })} -mr-2`}
          >
            <FiMoreHorizontal aria-hidden size={16} />
          </MenuButton>
          <MenuItems>{menu}</MenuItems>
        </Menu>
      )}
    </li>
  );
}
