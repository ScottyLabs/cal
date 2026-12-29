"use client";

import { useMemo, useRef, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useChooseSection } from "../../hooks/useChooseSection";
import { useShowClasses } from "../../hooks/useShowClasses";
import { shortName } from "../../utils/api/organizations";
import { formatDay } from "../../utils/calendarUtils";
import {
  busyIn,
  daysOffWith,
  type CourseWeek,
  type Kind,
  helpKinds,
  helpOnDays,
  inWeek,
  otherZone,
  overlapsOf,
  type Slot,
  weeksOf,
} from "../../utils/courseWeek";
import { finalsOf } from "../../utils/academicDates";
import { campusNow, CLOCK } from "../../utils/clock";
import { addDays, dayKey, fromKey, startOfWeek } from "../../utils/days";
import { haveLectures, sectionName, semesterName, timeTba, weekWith } from "../../utils/sections";
import { isHeldBy, startOf } from "../../utils/session";
import type { FinalExam, HelpHours, OpenCourse } from "../../utils/types";
import Button from "../ui/Button";
import { quietLink } from "../ui/links";
import Part from "../ui/Part";
import ExamFact from "./ExamFact";
import HelpFacts from "./HelpFacts";
import type { Size } from "./HostWeek";
import KindFact, { type Instead } from "./KindFact";
import SectionMap from "./SectionMap";
import SlotOptions from "./SlotOptions";
import { point } from "../../hooks/usePointed";

type Props = {
  course: OpenCourse;
  size: Size;
  exams?: FinalExam[];
  /** The semesters whose exams are not known yet. */
  examsUnknown?: string[];
  /** Office hours and tutoring of a normal week, where the course is all there is to see. */
  help?: HelpHours[];
  /** The button above it asks for a section already. */
  isAskedAbove?: boolean;
};

/** Every section of a course, as weeks to choose in: one for each semester, and for another campus when asked. */
export default function Sections(props: Props) {
  const { course, size, exams, examsUnknown, help, isAskedAbove } = props;
  const { terms } = course;
  const { chosenIn } = useChooseSection(course);
  // The same ones as long as the course is the same, because an open slot is one of them.
  const byTerm = useMemo(
    () => terms.map(({ semester, sections }) => ({ semester, weeks: weeksOf(sections) })),
    [terms],
  );
  const [asked, setAsked] = useState<string[]>([]);

  return byTerm.flatMap(({ semester, weeks }, index) => {
    const chosen = chosenIn(semester);
    const isYours = ({ kinds }: CourseWeek) =>
      kinds.some((kind) => kind.sections.some(({ name }) => chosen.includes(name)));
    const count = ({ kinds }: CourseWeek) => kinds.flatMap((kind) => kind.sections).length;
    const [main, ...elsewhere] = [...weeks].sort(
      (a, b) => Number(isYours(b)) - Number(isYours(a)) || count(b) - count(a),
    );
    if (!main) return [];
    const shown = [main, ...elsewhere.filter(({ campus }) => asked.includes(campus))];
    return [
      ...shown.map((week) => {
        const name = [terms.length > 1 && semesterName(semester), week !== main && week.campus];
        return (
          <Week
            key={`${semester} ${week.campus}`}
            course={course}
            semester={semester}
            week={week}
            size={size}
            name={name.filter(Boolean).join(", ") || undefined}
            exams={exams?.filter(
              (exam) => exam.semester === semester && exam.campus.startsWith(week.campus),
            )}
            isExamUnknown={examsUnknown?.includes(semester)}
            help={index === 0 && week === main ? help : undefined}
            canLeave={week === main}
            isAskedAbove={isAskedAbove}
          />
        );
      }),
      ...elsewhere
        .filter((week) => !shown.includes(week))
        .map(({ campus }) => (
          <button
            key={`${semester} ${campus}`}
            type="button"
            className={`${quietLink} !flex mt-3.5 w-fit`}
            onClick={() => setAsked([...asked, campus])}
          >
            Sections in {campus}
          </button>
        )),
    ];
  });
}

type WeekProps = {
  course: OpenCourse;
  semester: string;
  week: CourseWeek;
  size: Size;
  /** "Spring 2027" or "Doha", where it is not the only one. */
  name?: string;
  exams?: FinalExam[];
  isExamUnknown?: boolean;
  help?: HelpHours[];
  /** Someone can follow a course that they do not take that semester, such as its staff. */
  canLeave: boolean;
  isAskedAbove?: boolean;
};

function Week(props: WeekProps) {
  const { course, semester, week, size, name, exams, help, canLeave, isAskedAbove } = props;
  const { isExamUnknown } = props;
  const { isSignedIn } = useAuth();
  const { courses } = useSchedule();
  const { day, known, academicDates } = useCalendar();
  const { choose, chosenIn } = useChooseSection(course);
  const orgId = course.org_id;
  const show = useShowClasses();
  const [asked, setAsked] = useState<Slot>();
  const opener = useRef<HTMLElement | null>(null);
  const isPage = size === "page";

  const chosen = chosenIn(semester);
  const saved = courses
    .find(({ org_id }) => org_id === orgId)
    ?.terms.find((term) => term.semester === semester);
  const all = week.kinds.flatMap(({ sections }) => sections);
  // Pointing at a section draws all of this again.
  const overlaps = useMemo(() => {
    const others = courses.filter(({ org_id }) => org_id !== orgId);
    const sections = week.kinds.flatMap((kind) => kind.sections);
    return new Map(sections.map((section) => [section.name, overlapsOf(section, others)]));
  }, [week, courses, orgId]);

  // This week, or the first with classes.
  const now = campusNow();
  const later = weekWith(all, dayKey(now));
  const isNow = !later && all.some(({ last_day }) => last_day >= dayKey(startOfWeek(now)));
  const sunday = startOfWeek(later ?? now);
  const when = isNow ? "This week" : isPage ? `Week of ${formatDay(sunday)}` : undefined;
  // Without a week of its own, a map is of every week.
  const { sessions } = useSessions(when ? dayKey(sunday) : "", dayKey(addDays(sunday, 7)));
  const busy = busyIn(
    week.timezone,
    sessions.filter((session) => isPage && !isHeldBy(session, orgId)),
  );
  const isYours = inWeek(
    sessions.filter((session) => session.host_id === orgId && session.semester === semester),
    chosen,
    week.timezone,
  );
  const insteadOf = (kind: Kind): Instead[] =>
    week.slots.flatMap((slot) =>
      slot.sections
        .filter(
          (section) =>
            kind.sections.includes(section) &&
            !chosen.includes(section.name) &&
            isYours(section.name, slot),
        )
        .map(({ name, meetings }) => {
          const { day, start, end } = slot;
          const room = meetings.find(({ days }) => days.includes(day))?.room ?? null;
          return { name, day, start, end, room, when: when! };
        }),
    );

  const helpHere = (help ?? []).filter(({ timezone }) => timezone === week.timezone);
  const isOfficeHours = helpKinds(helpHere).every(({ label }) => label === "Office hours");
  const choices = week.kinds.filter(({ isChoice }) => isChoice);
  // They have no place in the week above.
  const untimed = choices.flatMap(({ sections }) =>
    sections.filter(({ meetings }) => meetings.length === 0),
  );
  const isUndecided = ({ sections, isChoice }: Kind) =>
    isChoice && !sections.some((section) => chosen.includes(section.name));
  const isLeft = !!saved && chosen.length === 0 && !saved.needs;
  const isOpen = isSignedIn && !isLeft && week.kinds.some(isUndecided);
  const [missing, ...more] = week.kinds.filter(isUndecided);
  const what = missing && more.length === 0 ? missing.name.toLowerCase() : "section";
  const ask = isAskedAbove ? undefined : `Choose your ${what}`;
  const title = name ?? (isOpen && all.length > 1 ? ask : "All sections");
  // Beside sections of this mini there can be some of the next one.
  const saturday = dayKey(addDays(sunday, 6));
  const isAllNow = all.every((s) => s.first_day <= saturday && s.last_day >= dayKey(sunday));
  const isOfWeek = isPage || isAllNow || !isNow;
  const about = (isOfWeek && when) || (name ? undefined : semesterName(semester));
  // The map still has its sections, to choose among them.
  const off = when && week.timezone === CLOCK ? daysOffWith(week, sunday, academicDates) : "";
  // The hours are on the clock of the campus, which can be another one than that of the person looking.
  const note = [about, off && `no classes ${off}`, otherZone(week.timezone)]
    .filter(Boolean)
    .join(", ");
  const own = all.filter((section) => chosen.includes(section.name));
  const finals =
    isExamUnknown && week.timezone === CLOCK
      ? finalsOf(own.length > 0 ? own : all, academicDates)
      : undefined;
  const count = (kind: string) =>
    week.kinds.find((other) => other.name === kind)?.sections.length ?? 0;

  /** Highlights its classes in the week the calendar shows. */
  const pointAt = (slot?: Slot) => {
    if (!slot || !day) return point();
    const start = startOfWeek(fromKey(day));
    const names = new Set(slot.sections.map((section) => section.name));
    const classes = known.filter(
      (other) =>
        other.host_id === orgId &&
        other.semester === semester &&
        names.has(other.section!) &&
        startOf(other) >= start &&
        startOf(other) < addDays(start, 7),
    );
    point(...classes);
  };

  const asks = (slot: Slot) => {
    const { sections } = slot;
    return (
      !isSignedIn ||
      sections.length > 1 ||
      chosen.includes(sections[0]!.name) ||
      isYours(sections[0]!.name, slot) ||
      overlaps.get(sections[0]!.name)!.length > 0
    );
  };

  const close = () => {
    setAsked(undefined);
    opener.current?.focus({ preventScroll: true });
  };

  const pick = (name: string) => {
    void choose(semester, name);
    if (isSignedIn) show(all.filter((section) => section.name === name));
  };

  return (
    <Part title={isPage && !name && isNow && note === when ? undefined : title} note={note}>
      <div className={isPage ? "host-columns" : ""}>
        <div className="min-w-0">
          {saved?.missing.map((gone) => (
            <p key={gone} className="mb-3 text-now">
              {sectionName(gone, haveLectures(saved.sections))} is no longer offered
            </p>
          ))}
          <div className="relative">
            <SectionMap
              orgId={orgId}
              week={week}
              size={size}
              sunday={isPage ? sunday : undefined}
              isYours={isYours}
              overlaps={overlaps}
              help={helpOnDays(helpHere)}
              helpLabel={isOfficeHours ? "OH" : "Help"}
              busy={busy}
              asked={asked}
              asks={asks}
              onPick={(slot, block) => {
                opener.current = block;
                if (!asks(slot)) pick(slot.sections[0]!.name);
                setAsked(asks(slot) && asked !== slot ? slot : undefined);
              }}
              onPoint={pointAt}
            />
            {asked && (
              <SlotOptions
                slot={asked}
                week={week}
                chosen={chosen}
                isGoing={isYours}
                overlaps={overlaps}
                beside={isPage ? opener.current! : undefined}
                onChoose={(name) => {
                  pick(name);
                  close();
                }}
                onClose={close}
              />
            )}
          </div>
        </div>
        <div className={isPage ? "host-aside" : "mt-3.5 grid gap-0.5"}>
          {untimed.map((section) => {
            const label = `${sectionName(section.name, haveLectures(all))}${timeTba(section)}`;
            const isYours = chosen.includes(section.name);
            return (
              <p key={section.name} className="flex items-center justify-between gap-3 py-1">
                {label}
                <Button
                  variant={isYours ? "quiet" : "outline"}
                  size="sm"
                  aria-pressed={isYours}
                  aria-label={`${isYours ? "Your section" : "Choose"}: ${label}`}
                  onClick={() => !isYours && pick(section.name)}
                >
                  {isYours ? "Yours" : "Choose"}
                </Button>
              </p>
            );
          })}
          {week.kinds
            .filter((kind) => !((isAskedAbove || isLeft) && isUndecided(kind)))
            .map((kind) => (
              <KindFact
                key={kind.name}
                size={size}
                number={shortName(course.name)}
                kind={kind}
                week={week}
                chosen={chosen}
                overlaps={overlaps}
                instead={insteadOf(kind)}
              />
            ))}
          {help && <HelpFacts courseId={orgId} size={size} help={help} />}
          {exams && (
            <ExamFact size={size} exams={exams} week={week} chosen={chosen} finals={finals} />
          )}
        </div>
      </div>
      {isOpen && count("Lecture") > 1 && count("Recitation") > 1 && (
        <p className="mt-3 text-faint">
          Your recitation depends on your lecture. Check SIO before you choose.
        </p>
      )}
      {saved && canLeave && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3 aria-pressed:bg-fill-strong"
          aria-pressed={isLeft}
          aria-label={name && `Not taking it in ${name}`}
          onClick={() => void (isLeft || choose(semester, null))}
        >
          Not taking it
        </Button>
      )}
    </Part>
  );
}
