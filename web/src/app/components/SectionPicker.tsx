import type { ReactNode } from "react";
import { FiCheck, FiChevronDown } from "react-icons/fi";
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { useChooseSection } from "../hooks/useChooseSection";
import {
  byCampus,
  formatMeeting,
  sectionDates,
  sectionName,
  semesterName,
} from "../utils/sections";
import type { ClassSection, Course, CourseTerm } from "../utils/types";
import { buttonClass } from "./ui/Button";

const NOT_TAKING = "";

const choicesOf = (sections: ClassSection[]) =>
  byCampus(sections).flatMap((campus) => campus.choosable.map(({ name }) => name));

function pickerLabel({ sections, chosen, needs }: CourseTerm) {
  const choices = choicesOf(sections);
  const picked = chosen.filter((name) => choices.includes(name)).map(sectionName);
  if (needs) return [...picked, `${picked.length ? "choose" : "Choose"} ${needs}`].join(", ");
  return picked.join(", ") || "Not taking";
}

type SectionPickerProps = {
  scheduleId: number;
  course: Pick<Course, "org_id" | "name" | "terms">;
  /** Called once the choice is saved, to load the schedule again. */
  onChange: () => void | Promise<void>;
};

/** Chooses the section of a course in each semester it is offered. Renders nothing when there is no choice to make. */
export default function SectionPicker({ scheduleId, course, onChange }: SectionPickerProps) {
  const { choose, saving } = useChooseSection(scheduleId, course.org_id, onChange);
  const severalTerms = course.terms.length > 1;

  return course.terms.map((term) => {
    const { semester, sections, chosen, needs, missing } = term;
    const taking = chosen.length > 0 || needs !== null;
    if (!severalTerms && !needs && taking && choicesOf(sections).length === 1) return null;

    const selected = taking ? chosen : [NOT_TAKING];
    const campuses = byCampus(sections);
    const label = pickerLabel(term);

    return (
      <div key={semester} className="w-full min-w-0">
        {missing.map((name) => (
          <p key={name} className="text-[13px] text-muted">
            {sectionName(name)} is no longer offered
          </p>
        ))}
        {/* A lecture and a section can both be chosen, so the value is a list of names. */}
        <Listbox
          value={selected.join()}
          by={(a: string, b: string) => a.split(",").some((name) => b.split(",").includes(name))}
          disabled={saving}
          onChange={(name) => {
            if (!selected.includes(name)) void choose(semester, name || null);
          }}
        >
          <ListboxButton
            aria-label={`${course.name.split(" ")[0]}, ${semesterName(semester)}: ${label}`}
            className={`${buttonClass({ variant: needs ? "neutral" : "quiet", size: "sm" })} max-w-full max-md:h-11 ${needs ? "" : "-ml-3"}`}
          >
            <span className="truncate">
              {severalTerms && `${semesterName(semester)}: `}
              {label}
            </span>
            <FiChevronDown aria-hidden size={16} className="flex-shrink-0" />
          </ListboxButton>
          <ListboxOptions
            anchor={{ to: "bottom start", gap: 6, padding: 8 }}
            className="z-50 w-72 rounded-xl border border-line bg-raised p-1 shadow-float outline-none focus-visible:ring-0 focus-visible:ring-offset-0 [--anchor-max-height:22rem]"
          >
            <p className="px-3 pb-1 pt-2 text-[13px] font-medium text-muted">
              {semesterName(semester)}
            </p>
            {campuses.map((campus) => (
              <div key={campus.name} role="group" aria-label={campus.name}>
                {campuses.length > 1 && (
                  <p className="px-3 pb-1 pt-2 text-[13px] text-muted">{campus.name}</p>
                )}
                {campus.choosable.map((section) => (
                  <Option key={section.name} name={section.name}>
                    <span className="w-10 flex-shrink-0">{section.name}</span>
                    <span className="min-w-0 flex-1 text-[13px] text-muted">
                      {section.meetings.map((meeting) => (
                        <span key={meeting.start_datetime} className="block">
                          {formatMeeting(meeting, section.event_timezone)}
                        </span>
                      ))}
                      {sectionDates(section, sections)}
                    </span>
                  </Option>
                ))}
              </div>
            ))}
            {(severalTerms || !taking) && (
              <div className="mt-1 border-t border-line pt-1">
                <Option name={NOT_TAKING}>
                  <span className="flex-1">Not taking</span>
                </Option>
              </div>
            )}
          </ListboxOptions>
        </Listbox>
      </div>
    );
  });
}

function Option({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ListboxOption
      value={name}
      className="group flex cursor-pointer items-baseline gap-2 rounded-lg px-3 py-2 text-sm data-[focus]:bg-fill max-md:min-h-11"
    >
      {children}
      <FiCheck
        aria-hidden
        size={16}
        className="invisible flex-shrink-0 self-center group-data-[selected]:visible"
      />
    </ListboxOption>
  );
}
