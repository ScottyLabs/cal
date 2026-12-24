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
import { getSchedule } from "~/app/utils/api/schedules";
import { addOrgToSchedule, removeOrgFromSchedule, shortName } from "~/app/utils/api/organizations";

/** What `currentScheduleId` is after the last schedule was deleted. */
const NO_SCHEDULE = -1;

type Orgs = { courses: Course[]; clubs: Club[] };
type Loaded = Orgs & { chosenId: number | null; id: number | null };

type UserContextType = Orgs & {
  currentScheduleId: number | null;
  setCurrentScheduleId: (id: number | null) => void;
  loading: boolean;
  failed: boolean;
  /** Fetches the current schedule again, showing the old one until the new one is in place. */
  reloadSchedule: () => Promise<void>;
  visibleCategories: Set<number>;
  setCategoriesVisible: (categoryIds: number[], visible: boolean) => void;
  /** Both save the change, and undo it and say so when that fails. */
  addOrg: (orgId: number) => Promise<void>;
  removeOrg: (orgId: number) => Promise<void>;
};

export const UserContext = createContext<UserContextType | null>(null);

const NO_ORGS: Orgs = { courses: [], clubs: [] };

async function fetchSchedule(chosenId: number | null) {
  const id = chosenId ?? Number(localStorage.getItem("scheduleId"));
  const schedule = await getSchedule(id || undefined);
  // The remembered schedule can be deleted elsewhere; then the first one opens.
  return id && !schedule.schedule_id ? getSchedule() : schedule;
}

export const UserProvider = ({ children }: { children: ReactNode }) => {
  const { isSignedIn } = useAuth();
  const toast = useToast();
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded>();
  const [loadFailed, setLoadFailed] = useState(false);
  // "schedule/org" of what was removed here, which `loaded` can still hold.
  const [removed, setRemoved] = useState<string[]>([]);
  // By schedule. Hidden rather than visible ones, so that categories added later or on another device show up.
  const [hidden, setHidden] = useState<Record<string, number[]>>({});
  const chosen = useRef<number | null>(null);
  const latest = useRef<Promise<Loaded | undefined>>(undefined);

  useEffect(() => {
    setHidden(JSON.parse(localStorage.getItem("hiddenCategories") ?? "{}"));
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
  const loading = !schedule && !failed && chosenId !== NO_SCHEDULE;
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

  const visibleCategories = useMemo(() => {
    const ids = [...courses, ...clubs].flatMap((org) => org.categories.map(({ id }) => id));
    const hiddenIds = hidden[String(currentScheduleId)] ?? [];
    return new Set(ids.filter((id) => !hiddenIds.includes(id)));
  }, [courses, clubs, hidden, currentScheduleId]);

  const setCategoriesVisible = useCallback(
    (categoryIds: number[], visible: boolean) => {
      const key = String(currentScheduleId);
      setHidden((prev) => {
        const others = (prev[key] ?? []).filter((id) => !categoryIds.includes(id));
        const next = { ...prev, [key]: visible ? others : [...others, ...categoryIds] };
        localStorage.setItem("hiddenCategories", JSON.stringify(next));
        return next;
      });
    },
    [currentScheduleId],
  );

  const addOrg = async (orgId: number) => {
    if (!schedule?.id) return;
    try {
      await addOrgToSchedule(schedule.id, orgId);
    } catch {
      toast({
        message: "Could not add to your schedule",
        action: { label: "Try again", onClick: () => void addOrg(orgId) },
      });
      return;
    }
    const fresh = await load();
    setRemoved((prev) => prev.filter((key) => key !== `${schedule.id}/${orgId}`));
    const added = [...(fresh?.courses ?? []), ...(fresh?.clubs ?? [])].find(
      (org) => org.org_id === orgId,
    );
    // It can have been here before, hidden.
    if (added)
      setCategoriesVisible(
        added.categories.map(({ id }) => id),
        true,
      );
  };

  const removeOrg = async (orgId: number) => {
    const org = [...courses, ...clubs].find((candidate) => candidate.org_id === orgId);
    if (!schedule?.id || !org) return;
    const scheduleId = schedule.id;
    const key = `${scheduleId}/${orgId}`;
    const name = shortName(org.name);
    const takeOut = () => setRemoved((prev) => [...prev, key]);
    const putBack = () => setRemoved((prev) => prev.filter((other) => other !== key));

    takeOut();
    const removal = removeOrgFromSchedule(scheduleId, orgId).catch(() => {
      putBack();
      toast({ message: `Could not remove ${name}` });
    });
    const undo = async () => {
      putBack();
      await removal;
      try {
        await addOrgToSchedule(scheduleId, orgId);
      } catch {
        takeOut();
        toast({ message: `Could not add ${name} back` });
        return;
      }
      // Adding another org meanwhile may have loaded the schedule without this one.
      await load();
    };
    toast({ message: `Removed ${name}`, action: { label: "Undo", onClick: () => void undo() } });
    await removal;
  };

  return (
    <UserContext.Provider
      value={{
        courses,
        clubs,
        currentScheduleId,
        setCurrentScheduleId,
        loading,
        failed,
        reloadSchedule,
        visibleCategories,
        setCategoriesVisible,
        addOrg,
        removeOrg,
      }}
    >
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
};
