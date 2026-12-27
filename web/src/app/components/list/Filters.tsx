import type { ComponentProps, ReactNode } from "react";
import OneOf from "../ui/OneOf";

type Props<T extends string> = Omit<ComponentProps<typeof OneOf<T>>, "className">;

/** Several groups of them stand in one row. On a phone it scrolls sideways. */
export const FilterRow = ({ children }: { children: ReactNode }) => (
  <div className="no-scrollbar -mt-2 flex gap-x-[30px] overflow-x-auto px-[22px] pb-1 text-14 max-md:px-[18px] max-md:text-15">
    {children}
  </div>
);

/** Ways to narrow a list, the one for everything first. */
export default function Filters<T extends string>(props: Props<T>) {
  return (
    <FilterRow>
      <OneOf {...props} className="gap-x-[18px]" />
    </FilterRow>
  );
}
