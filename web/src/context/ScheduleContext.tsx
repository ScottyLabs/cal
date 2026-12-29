"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "~/context/AuthContext";
import { changed, propose } from "~/app/data/store";
import { useData } from "~/app/data/useData";
import { useToast } from "~/context/ToastContext";
import type { Club, Course, CoursesClubsResponse } from "~/app/utils/types";
import { chooseSection, getSchedule } from "~/app/utils/api/schedules";
import { FollowedColors } from "~/app/hooks/useHostColor";
import { assignOrgColors, savedColors, saveColors } from "~/app/utils/orgColors";
import { addOrgToSchedule, removeOrgFromSchedule, shortName } from "~/app/utils/api/organizations";

type Orgs = { courses: Course[]; clubs: Club[] };
type Setup = NonNullable<CoursesClubsResponse["setup"]> | null;

type Semesters = NonNullable<CoursesClubsResponse["semesters"]>;

type ScheduleContextType = Orgs & {
  currentScheduleId: number | null;
  /** "Spring 2027" */
  term?: string;
  /** All that they have a schedule for, newest first, also while another one loads. */
  semesters: Semesters;
  /** Shows the schedule of another semester, until they are back at today or open the app anew. A reload of the calendar keeps it. Null is that of this one. */
  setChosenId: (id: number | null) => void;
  /** The one that was chosen here, or null for that of this semester, which the API knows. Nobody has to wait for `currentScheduleId` to ask about it. */
  chosenId: number | null;
  /** What the account still asks them, see useSetup. */
  setup: Setup;
  loading: boolean;
  failed: boolean;
  /** Fetches the current schedule again, showing the old one until the new one is in place. */
  reloadSchedule: () => Promise<void>;
  /** The ids of the courses and clubs that are followed. */
  followed: Set<number>;
  /** Both save the change, and undo it and say so when that fails. */
  follow: (orgId: number) => Promise<void>;
  unfollow: (orgId: number) => Promise<void>;
};

const ScheduleContext = createContext<ScheduleContextType | null>(null);

/** Where the schedules are in the store. */
export const SCHEDULE = "schedule/";
/** What follows from it: what is on, and when they are free. */
export const FROM_SCHEDULE = ["calendar/", "plan/"];
const NO_ORGS: Orgs = { courses: [], clubs: [] };

/** What the calendar calls it in its address, beside the day. */
export const SEMESTER = "semester";

function semesterInAddress() {
  if (typeof window === "undefined" || window.location.pathname !== "/") return null;
  return Number(new URLSearchParams(window.location.search).get(SEMESTER)) || null;
}

type Change = (orgs: Orgs) => Orgs;

/** Changes the courses and clubs of one schedule. The store can have those of other semesters. */
export const inSchedule = (id: number, change: Change) => (schedule: CoursesClubsResponse) =>
  schedule.schedule_id === id ? { ...schedule, ...change(schedule) } : schedule;

export const ScheduleProvider = ({ children }: { children: ReactNode }) => {
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();
  const [chosenId, setChosenId] = useState<number | null>(semesterInAddress);
  const {
    data: schedule,
    error,
    retry,
  } = useData(isSignedIn ? `${SCHEDULE}${chosenId ?? ""}` : "", () =>
    getSchedule(chosenId ?? undefined),
  );
  const failed = !!error;
  // An old address can have one that is gone, and the answer is that of this semester.
  const isGone = !!schedule && chosenId !== null && schedule.schedule_id !== chosenId;
  useEffect(() => {
    if (isGone) setChosenId(null);
  }, [isGone]);
  useEffect(() => {
    if (!failed) return;
    toast({
      message: "Couldn't load your schedule",
      action: { label: "Try again", onClick: retry },
    });
  }, [failed, retry, toast]);

  const loading = isSignedIn && !schedule && !failed;
  const currentScheduleId = schedule ? (schedule.schedule_id ?? null) : chosenId;
  const { courses, clubs } = schedule ?? NO_ORGS;
  const semesters = useRef<Semesters>([]);
  semesters.current = schedule?.semesters ?? semesters.current;

  const reloadSchedule = useCallback(async () => {
    void changed(...FROM_SCHEDULE);
    if (await changed(SCHEDULE)) return;
    toast({
      message: "Couldn't load your schedule",
      action: { label: "Try again", onClick: () => void reloadSchedule() },
    });
  }, [toast]);

  const followed = useMemo(
    () => new Set([...courses.filter(({ isNew }) => !isNew), ...clubs].map(({ org_id }) => org_id)),
    [courses, clubs],
  );

  const colors = useMemo(
    () =>
      followed.size > 0 ? assignOrgColors([...followed], savedColors()) : new Map<number, string>(),
    [followed],
  );
  useEffect(() => {
    // Of all schedules, so that a course looks the same in each.
    if (colors.size > 0) saveColors(new Map([...savedColors(), ...colors]));
  }, [colors]);

  const follow = async (orgId: number) => {
    if (!isSignedIn) return signIn();
    if (!schedule?.schedule_id) return;
    try {
      await addOrgToSchedule(schedule.schedule_id, orgId);
    } catch {
      toast({
        message: "Couldn't save your change",
        action: { label: "Try again", onClick: () => void follow(orgId) },
      });
      return;
    }
    await reloadSchedule();
  };

  const unfollow = async (orgId: number) => {
    const org = [...courses, ...clubs].find((candidate) => candidate.org_id === orgId);
    if (!schedule?.schedule_id || !org) return;
    const scheduleId = schedule.schedule_id;
    const name = shortName(org.name);
    const terms = courses.find((course) => course.org_id === orgId)?.terms ?? [];
    const isIt = ({ org_id }: Course | Club) => org_id === orgId;
    const without = <T extends Course | Club>(orgs: T[]) => orgs.filter((other) => !isIt(other));
    const withIt = <T extends Course | Club>(orgs: T[], before: T[]) => {
      const at = before.findIndex(isIt);
      return at < 0 || orgs.some(isIt) ? orgs : orgs.toSpliced(at, 0, before[at]!);
    };

    const undo = async () => {
      const takeBack = inSchedule(scheduleId, (now) => ({
        courses: withIt(now.courses, courses),
        clubs: withIt(now.clubs, clubs),
      }));
      const save = async () => {
        await addOrgToSchedule(scheduleId, orgId);
        for (const { semester, chosen, needs } of terms) {
          // Nothing chosen and nothing to choose is a semester it is not taken in.
          const sections = chosen.length === 0 && !needs ? [null] : chosen;
          for (const section of sections) await chooseSection(scheduleId, orgId, semester, section);
        }
      };
      await propose(SCHEDULE, takeBack, save, FROM_SCHEDULE).catch(() =>
        toast({ message: `Couldn't undo. Follow ${name} again.` }),
      );
    };
    toast({ message: `Unfollowed ${name}`, action: { label: "Undo", onClick: () => void undo() } });
    const takeOut = inSchedule(scheduleId, (now) => ({
      courses: without(now.courses),
      clubs: without(now.clubs),
    }));
    const save = () => removeOrgFromSchedule(scheduleId, orgId);
    await propose(SCHEDULE, takeOut, save, FROM_SCHEDULE).catch(() =>
      toast({ message: `Couldn't unfollow ${name}. Try again.` }),
    );
  };

  return (
    <ScheduleContext.Provider
      value={{
        courses,
        clubs,
        currentScheduleId,
        term: schedule?.name,
        semesters: semesters.current,
        setChosenId,
        chosenId,
        setup: schedule?.setup ?? null,
        loading,
        failed,
        reloadSchedule,
        followed,
        follow,
        unfollow,
      }}
    >
      <FollowedColors.Provider value={colors}>{children}</FollowedColors.Provider>
    </ScheduleContext.Provider>
  );
};

export const useSchedule = () => {
  const context = useContext(ScheduleContext);
  if (!context) {
    throw new Error("useSchedule must be used within a ScheduleProvider");
  }
  return context;
};
