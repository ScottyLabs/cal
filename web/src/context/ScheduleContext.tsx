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
import { useToast } from "~/context/ToastContext";
import { Course, Club } from "~/app/utils/types";
import { chooseSection, getSchedule } from "~/app/utils/api/schedules";
import { assignOrgColors, savedColors, saveColors } from "~/app/utils/orgColors";
import { addOrgToSchedule, removeOrgFromSchedule, shortName } from "~/app/utils/api/organizations";

/** What `currentScheduleId` is after the last schedule was deleted. */
const NO_SCHEDULE = -1;
const HIDDEN = "hidden";

type Orgs = { courses: Course[]; clubs: Club[] };
type Loaded = Orgs & { chosenId: number | null; id: number | null };

type ScheduleContextType = Orgs & {
  currentScheduleId: number | null;
  setCurrentScheduleId: (id: number | null) => void;
  loading: boolean;
  failed: boolean;
  /** Fetches the current schedule again, showing the old one until the new one is in place. */
  reloadSchedule: () => Promise<void>;
  /** The ids of the courses and clubs that are followed. */
  followed: Set<number>;
  /** The color of each of them, by id. */
  colors: Map<number, string>;
  /** Those the calendar leaves out for now. */
  hidden: Set<number>;
  setHidden: (orgId: number, hidden: boolean) => void;
  /** Both save the change, and undo it and say so when that fails. */
  follow: (orgId: number) => Promise<void>;
  unfollow: (orgId: number) => Promise<void>;
};

export const ScheduleContext = createContext<ScheduleContextType | null>(null);

const NO_ORGS: Orgs = { courses: [], clubs: [] };

async function fetchSchedule(chosenId: number | null) {
  const id = chosenId ?? Number(localStorage.getItem("scheduleId"));
  const schedule = await getSchedule(id || undefined);
  // The remembered schedule can be deleted elsewhere; then the first one opens.
  return id && !schedule.schedule_id ? getSchedule() : schedule;
}

export const ScheduleProvider = ({ children }: { children: ReactNode }) => {
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded>();
  const [loadFailed, setLoadFailed] = useState(false);
  // "schedule/org" of what was removed here, which `loaded` can still hold.
  const [removed, setRemoved] = useState<string[]>([]);
  const [hidden, setHiddenIds] = useState(new Set<number>());
  const chosen = useRef<number | null>(null);
  const latest = useRef<Promise<Loaded | undefined>>(undefined);

  useEffect(() => {
    setHiddenIds(new Set(JSON.parse(localStorage.getItem(HIDDEN) ?? "[]") as number[]));
  }, []);

  const load = useCallback((): Promise<Loaded | undefined> => {
    const id = chosen.current;
    setLoadFailed(false);
    const request: Promise<Loaded | undefined> = fetchSchedule(id).then(
      ({ courses, clubs, schedule_id }) => {
        // Only the last answer counts, whichever comes first.
        if (latest.current !== request) return latest.current;
        const next = { chosenId: id, id: schedule_id ?? null, courses, clubs };
        setLoaded(next);
        return next;
      },
      (error) => {
        if (latest.current !== request) return latest.current;
        console.error("Failed to load the schedule", error);
        setLoadFailed(true);
        toast({
          message: "Could not load your schedule",
          action: { label: "Try again", onClick: () => void load() },
        });
        return undefined;
      },
    );
    latest.current = request;
    return request;
  }, [toast]);

  useEffect(() => {
    if (isSignedIn && chosenId !== NO_SCHEDULE) void load();
  }, [isSignedIn, chosenId, load]);

  const schedule = loaded?.chosenId === chosenId ? loaded : undefined;
  const failed = loadFailed && !schedule;
  const loading = isSignedIn && !schedule && !failed && chosenId !== NO_SCHEDULE;
  const currentScheduleId = schedule ? schedule.id : chosenId;
  const { courses, clubs } = useMemo(() => {
    if (!schedule) return NO_ORGS;
    const kept = (org: Course | Club) => !removed.includes(`${schedule.id}/${org.org_id}`);
    return { courses: schedule.courses.filter(kept), clubs: schedule.clubs.filter(kept) };
  }, [schedule, removed]);

  const setCurrentScheduleId = useCallback((id: number | null) => {
    if (id !== null) localStorage.setItem("scheduleId", String(id));
    chosen.current = id;
    setChosenId(id);
  }, []);

  const reloadSchedule = useCallback(async () => {
    await load();
  }, [load]);

  const followed = useMemo(
    () => new Set([...courses, ...clubs].map((org) => org.org_id)),
    [courses, clubs],
  );

  const colors = useMemo(
    () => (followed.size > 0 ? assignOrgColors([...followed], savedColors()) : new Map()),
    [followed],
  );
  useEffect(() => {
    // Of all schedules, so that a course looks the same in each.
    if (colors.size > 0) saveColors(new Map([...savedColors(), ...colors]));
  }, [colors]);

  const setHidden = useCallback((orgId: number, isHidden: boolean) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (isHidden) next.add(orgId);
      else next.delete(orgId);
      localStorage.setItem(HIDDEN, JSON.stringify([...next]));
      return next;
    });
  }, []);

  const follow = async (orgId: number) => {
    if (!isSignedIn) return signIn();
    if (loading || failed) return;
    // Someone who deleted their last schedule needs a new one first.
    if (!schedule?.id) {
      window.dispatchEvent(new Event("createSchedule"));
      return;
    }
    try {
      await addOrgToSchedule(schedule.id, orgId);
    } catch {
      toast({
        message: "Could not follow it",
        action: { label: "Try again", onClick: () => void follow(orgId) },
      });
      return;
    }
    await load();
    setRemoved((prev) => prev.filter((key) => key !== `${schedule.id}/${orgId}`));
    // It can have been here before, hidden.
    setHidden(orgId, false);
  };

  const unfollow = async (orgId: number) => {
    const org = [...courses, ...clubs].find((candidate) => candidate.org_id === orgId);
    if (!schedule?.id || !org) return;
    const scheduleId = schedule.id;
    const key = `${scheduleId}/${orgId}`;
    const name = shortName(org.name);
    const terms = courses.find((course) => course.org_id === orgId)?.terms ?? [];
    const takeOut = () => setRemoved((prev) => [...prev, key]);
    const putBack = () => setRemoved((prev) => prev.filter((other) => other !== key));

    takeOut();
    const removal = removeOrgFromSchedule(scheduleId, orgId).catch(() => {
      putBack();
      toast({ message: `Could not unfollow ${name}` });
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
        toast({ message: `Could not follow ${name} again` });
        return;
      }
      // Adding another org meanwhile may have loaded the schedule without this one.
      await load();
    };
    toast({ message: `Unfollowed ${name}`, action: { label: "Undo", onClick: () => void undo() } });
    await removal;
    // The calendar can have been loaded while the course or club was still in the schedule.
    await load();
  };

  return (
    <ScheduleContext.Provider
      value={{
        courses,
        clubs,
        currentScheduleId,
        setCurrentScheduleId,
        loading,
        failed,
        reloadSchedule,
        followed,
        colors,
        hidden,
        setHidden,
        follow,
        unfollow,
      }}
    >
      {children}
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
