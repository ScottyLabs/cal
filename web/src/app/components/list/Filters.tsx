import type { ComponentProps } from "react";
import OneOf from "../ui/OneOf";

type Props<T extends string> = Omit<ComponentProps<typeof OneOf<T>>, "className">;

/** Ways to narrow a list, the one for everything first. On a phone they scroll sideways. */
export default function Filters<T extends string>(props: Props<T>) {
  return (
    <OneOf
      {...props}
      className="no-scrollbar -mt-2 gap-x-[18px] overflow-x-auto px-[22px] pb-1 text-14 max-md:px-[18px] max-md:text-15"
    />
  );
}
