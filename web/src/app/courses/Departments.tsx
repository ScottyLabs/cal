import { COLUMNS } from "@components/list/LongList";
import ListSection from "@components/list/ListSection";
import { groupBy } from "../utils/helpers";
import type { ListedCourse } from "../utils/types";
import DepartmentLink from "./DepartmentLink";
import { departmentOf, DEPARTMENTS } from "./departmentNames";

export default function Departments({ courses }: { courses: ListedCourse[] }) {
  return (
    <ListSection title="Departments" className="pb-10 pt-3.5 max-md:pb-[30px] max-md:pt-[18px]">
      <ul className={COLUMNS}>
        {groupBy(courses, ({ number }) => departmentOf(number)).map((listed) => {
          const code = departmentOf(listed[0]!.number);
          return (
            <li key={code}>
              <DepartmentLink
                code={code}
                className="group grid grid-cols-[42px_minmax(0,1fr)_auto] items-baseline border-t border-line pb-[9px] pt-2 font-[550]"
              >
                <span className="num text-[25px] leading-[26px] group-hover:text-now">{code}</span>
                {DEPARTMENTS[code] ?? ""}
                <span className="col-start-3 font-normal text-faint">{listed.length}</span>
              </DepartmentLink>
            </li>
          );
        })}
      </ul>
    </ListSection>
  );
}
