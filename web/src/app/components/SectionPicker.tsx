"use client";

import { type CSSProperties, useMemo } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useChooseSection } from "../hooks/useChooseSection";
import { useOrgColors } from "../hooks/useOrgColors";
import { useShowClasses } from "../hooks/useShowClasses";
import { addDays, fromKey, startOfWeek } from "../utils/days";
import { NO_ORG_COLOR } from "../utils/orgColors";
import { sectionName, semesterName, timetablesOf } from "../utils/sections";
import { startOf } from "../utils/session";
import type { ClassSection, CourseTerm } from "../utils/types";

type Term = Pick<CourseTerm, "semester" | "sections">;

const PILL =
  "inline-flex h-8 min-w-9 items-center justify-center rounded-lg border px-2.5 text-[13px] font-medium max-md:h-11 max-md:min-w-11";
const CHOSEN =
  "border-[color:var(--org)] bg-[color:color-mix(in_srgb,var(--org)_18%,rgb(var(--surface)))]";

/** Every section of a course by the days and times it meets. Choosing one is for the whole semester. */
export default function SectionPicker({ orgId, terms }: { orgId: number; terms: Term[] }) {
  const { choose, chosenIn } = useChooseSection(orgId);
  const color = useOrgColors().get(orgId) ?? NO_ORG_COLOR;

  return (
    <div style={{ "--org": color } as CSSProperties}>
      {terms.map(({ semester, sections }) => (
        <TermSections
          key={semester}
          orgId={orgId}
          semester={semester}
          sections={sections}
          chosen={chosenIn(semester)}
          onChoose={(name) => choose(semester, name)}
          canLeave={terms.length > 1}
        />
      ))}
    </div>
  );
}

type TermSectionsProps = Term & {
  orgId: number;
  chosen: string[];
  onChoose: (name: string | null) => void;
  /** With several semesters, a course can be taken in one and not in the other. */
  canLeave: boolean;
};

function TermSections({
  orgId,
  semester,
  sections,
  chosen,
  onChoose,
  canLeave,
}: TermSectionsProps) {
  const { courses } = useSchedule();
  const { day, ranges, point } = useCalendar();
  const show = useShowClasses();
  const saved = courses
    .find((course) => course.org_id === orgId)
    ?.terms.find((term) => term.semester === semester);
  // Pointing at a section draws all of this again.
  const timetables = useMemo(
    () =>
      timetablesOf(
        sections,
        courses.filter((course) => course.org_id !== orgId),
      ),
    [sections, courses, orgId],
  );

  /** Highlights its first class in the week the calendar shows. */
  const pointAt = (name: string) => {
    const week = startOfWeek(fromKey(day));
    const session = Object.values(ranges)
      .flatMap((range) => range.sessions ?? [])
      .find(
        (other) =>
          other.host_id === orgId &&
          other.semester === semester &&
          other.section === name &&
          startOf(other) >= week &&
          startOf(other) < addDays(week, 7),
      );
    point(session ?? null);
  };

  const pick = (section: ClassSection) => {
    if (chosen.includes(section.name)) return;
    onChoose(section.name);
    show([section]);
  };

  return (
    <section className="mt-5 first:mt-0">
      <h2 className="text-sm font-medium text-muted">{semesterName(semester)}</h2>
      {saved?.missing.map((name) => (
        <p key={name} className="mt-1 text-[13px] text-muted">
          {sectionName(name)} is no longer offered
        </p>
      ))}
      {timetables.map(({ title, isChoice, isOfOneLecture, days }) => (
        <div key={title}>
          <h3 className="mt-3 text-sm font-medium">{title}</h3>
          {days.map(({ name: dayNames, times }) => (
            <div key={dayNames}>
              <p className="pb-0.5 pt-2 text-[13px] text-muted">{dayNames}</p>
              <ul>
                {times.map(({ hours, notes, label, sections: options }) => (
                  <li
                    key={options[0]!.name}
                    className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-2 py-1 text-[13px]"
                  >
                    <div>
                      {hours}
                      {notes.map((note) => (
                        <span key={note} className="block text-muted">
                          {note}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {options.map((section) => {
                        const { name } = section;
                        const isChosen = chosen.includes(name);
                        // A lecture that comes with every recitation is nothing to choose.
                        if (!isChoice) {
                          return (
                            <span
                              key={name}
                              className={`${PILL} ${isChosen ? CHOSEN : "border-transparent"}`}
                            >
                              {name}
                            </span>
                          );
                        }
                        return (
                          <button
                            key={name}
                            type="button"
                            aria-pressed={isChosen}
                            aria-label={`${sectionName(name)}, ${label}`}
                            className={`${PILL} transition-colors ${isChosen ? CHOSEN : "border-line hover:bg-fill"}`}
                            onClick={() => pick(section)}
                            onMouseEnter={() => pointAt(name)}
                            onMouseLeave={() => point(null)}
                            onFocus={() => pointAt(name)}
                            onBlur={() => point(null)}
                          >
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {isOfOneLecture && (
            <p className="mt-2 text-[13px] text-muted">
              Each recitation belongs to one lecture. SIO shows which.
            </p>
          )}
        </div>
      ))}
      {saved && canLeave && (
        <button
          type="button"
          aria-pressed={chosen.length === 0 && !saved.needs}
          className={`${PILL} mt-3 border-line transition-colors hover:bg-fill aria-pressed:bg-fill-strong`}
          onClick={() => onChoose(null)}
        >
          Not taking
        </button>
      )}
    </section>
  );
}
