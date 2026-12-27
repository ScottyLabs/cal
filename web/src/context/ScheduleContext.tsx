"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "~/context/AuthContext";
import { changed } from "~/app/data/store";
import { STEADY, useData } from "~/app/data/useData";
import { useToast } from "~/context/ToastContext";
import type { Club, Course, CoursesClubsResponse } from "~/app/utils/types";
import { chooseSection, getSchedule } from "~/app/utils/api/schedules";
import { FollowedColors } from "~/app/hooks/useHostColor";
import { assignOrgColors, savedColors, saveColors } from "~/app/utils/orgColors";
import { addOrgToSchedule, removeOrgFromSchedule, shortName } from "~/app/utils/api/organizations";

type Orgs = { courses: Course[]; clubs: Club[] };
type Setup = NonNullable<CoursesClubsResponse["setup"]> | null;

type ScheduleContextType = Orgs & {
  currentScheduleId: number | null;
  /** "Spring 2027" */
  term?: string;
  /** Shows the schedule of another semester, until the app is opened again. */
  setCurrentScheduleId: (id: number) => void;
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

export const ScheduleContext = createContext<ScheduleContextType | null>(null);

/** Where the schedules are in the store. */
export const SCHEDULE = "schedule/";
const NO_ORGS: Orgs = { courses: [], clubs: [] };

export const ScheduleProvider = ({ children }: { children: ReactNode }) => {
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();
  const [chosenId, setChosenId] = useState<number | null>(null);
  // "schedule/org" of what was removed here, which the answer can still hold.
  const [removed, setRemoved] = useState<string[]>([]);
  const {
    data: schedule,
    error,
    retry,
  } = useData(
    isSignedIn ? `${SCHEDULE}${chosenId ?? ""}` : "",
    () => getSchedule(chosenId ?? undefined),
    STEADY,
  );
  const failed = !!error;
  useEffect(() => {
    if (!failed) return;
    toast({
      message: "Couldn't load your schedule",
      action: { label: "Try again", onClick: retry },
    });
  }, [failed, retry, toast]);

  const loading = isSignedIn && !schedule && !failed;
  const currentScheduleId = schedule ? (schedule.schedule_id ?? null) : chosenId;
  const { courses, clubs } = useMemo(() => {
    if (!schedule) return NO_ORGS;
    const kept = (org: Course | Club) => !removed.includes(`${schedule.schedule_id}/${org.org_id}`);
    return { courses: schedule.courses.filter(kept), clubs: schedule.clubs.filter(kept) };
  }, [schedule, removed]);

  const setCurrentScheduleId = useCallback((id: number) => {
    setChosenId(id);
  }, []);

  const reloadSchedule = useCallback(async () => {
    // What is on, and when they are free, follows from it.
    void changed("calendar/", "plan/");
    if (await changed(SCHEDULE)) return;
    toast({
      message: "Couldn't load your schedule",
      action: { label: "Try again", onClick: () => void reloadSchedule() },
    });
  }, [toast]);

  const followed = useMemo(
    () => new Set([...courses, ...clubs].map((org) => org.org_id)),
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
    setRemoved((prev) => prev.filter((key) => key !== `${schedule.schedule_id}/${orgId}`));
  };

  const unfollow = async (orgId: number) => {
    const org = [...courses, ...clubs].find((candidate) => candidate.org_id === orgId);
    if (!schedule?.schedule_id || !org) return;
    const scheduleId = schedule.schedule_id;
    const key = `${scheduleId}/${orgId}`;
    const name = shortName(org.name);
    const terms = courses.find((course) => course.org_id === orgId)?.terms ?? [];
    const takeOut = () => setRemoved((prev) => [...prev, key]);
    const putBack = () => setRemoved((prev) => prev.filter((other) => other !== key));

    takeOut();
    const removal = removeOrgFromSchedule(scheduleId, orgId).catch(() => {
      putBack();
      toast({ message: `Couldn't unfollow ${name}. Try again.` });
    });
    const undo = async () => {
      putBack();
      await removal;
      try {
        await addOrgToSchedule(scheduleId, orgId);
        for (const { semester, chosen, needs } of terms) {
          // Nothing chosen and nothing to choose is a semester it is not taken in.
          const sections = chosen.length === 0 && !needs ? [null] : chosen;
          for (const section of sections) await chooseSection(scheduleId, orgId, semester, section);
        }
      } catch {
        takeOut();
        toast({ message: `Couldn't undo. Follow ${name} again.` });
        return;
      }
      // Adding another org meanwhile may have loaded the schedule without this one.
      await reloadSchedule();
    };
    toast({ message: `Unfollowed ${name}`, action: { label: "Undo", onClick: () => void undo() } });
    await removal;
    // The calendar can have been loaded while the course or club was still in the schedule.
    await reloadSchedule();
    // It can come back by itself, when a section of it is chosen.
    putBack();
  };

  return (
    <ScheduleContext.Provider
      value={{
        courses,
        clubs,
        currentScheduleId,
        term: schedule?.name,
        setCurrentScheduleId,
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
