"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Modal from "~/app/components/Modal";
import Button from "~/app/components/ui/Button";
import { useFreeTimes } from "~/app/hooks/useFreeTimes";
import { useOpen } from "~/app/hooks/useOpen";
import type { EventType } from "~/app/types/EventType";
import { fetchEvent } from "~/app/utils/api/events";
import { getMyCategories } from "~/app/utils/api/users";
import type { FreeTimes } from "~/app/utils/api/organizations";
import {
  blockOf,
  type Draft,
  draftAgain,
  draftOf,
  hasChanges,
  isTimed,
  newDraft,
  type Times,
} from "~/app/utils/draft";
import { newWhen } from "~/app/utils/plan";
import { inTab } from "~/app/utils/kept";
import { askBefore, leave } from "~/app/utils/leaving";
import { fromParam } from "~/app/utils/open";
import type { PosterEvent } from "~/app/utils/poster";
import type { CategoryOrg } from "~/app/utils/types";
import { whenBetween } from "~/app/utils/when";
import { moveDays } from "~/app/utils/recurrence";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";

export type Writing = {
  draft: Draft;
  /** As it was when it was opened. */
  first: Draft;
  /** The one that is edited, if it is not a new one. */
  event?: EventType;
  /** Whether it was started for a host, or one was suggested. */
  hasHost?: boolean;
  /** Another number for each new event, whose form then begins anew. */
  number?: number;
};

type DraftContextType = {
  writing?: Writing;
  /** Where the event being written would be on the calendar, once it has a time. */
  block?: PosterEvent;
  /** When the followers of its host are free that week. */
  freeTimes?: FreeTimes;
  /** Opens a new event, hosted by the person, or in this category of a club or course. */
  start: (category?: CategoryOrg) => void;
  /** Puts the event being written at this time, or opens a new one there. */
  place: (times: Times) => void;
  /** Opens an event to change it, on this day (YYYY-MM-DD) if it repeats. */
  edit: (eventId: number, day: string) => Promise<void>;
  /** Opens a new event that is the same as this one, on other dates. */
  copy: (eventId: number) => Promise<void>;
  change: (change: Partial<Draft>) => void;
  /** Hosts a new event as the club that the person runs, once that is known. They may still choose another. */
  suggestHost: (category: CategoryOrg) => void;
  /** Forgets what was written, because it is saved. */
  done: () => void;
};

const DraftContext = createContext<DraftContextType | null>(null);

function readKept(key: string): Writing | undefined {
  const text = inTab.get(key);
  if (!text) return;
  const kept = JSON.parse(text) as Writing;
  // An earlier version of the app can have written it.
  const whole = (draft: Draft) => ({ ...newDraft(), ...draft });
  return { ...kept, draft: whole(kept.draft), first: whole(kept.first) };
}

const isChanged = ({ draft, first, event }: Writing) => hasChanges(draft, first, !event);

let last = 0;
const asNew = (draft: Draft): Writing => ({ draft, first: draft, number: ++last });
/** Something with friends, more than of a club. */
const newPlan = (): Writing => ({ ...asNew({ ...newDraft(), find: newWhen() }), hasHost: true });

/** The event being written. It is in the panel and on the calendar at once, and is not lost without asking. */
export function DraftProvider({ children }: { children: ReactNode }) {
  const { open, show } = useOpen();
  const toast = useToast();
  const [writing, setWriting] = useState<Writing>();
  const [asking, setAsking] = useState<{ go: () => void }>();
  const isOpen = open?.kind === "draft";
  const isFinding = isOpen && !!open.find;
  const { user, dbUser } = useAuth();
  const kept = `event:${user?.sub ?? ""}`;
  const isAdmin = !!dbUser?.is_site_admin;
  const isUnsaved = !!writing && isChanged(writing);
  const unsaved = useRef(false);
  unsaved.current = isUnsaved;

  const start = useCallback(
    (category?: CategoryOrg) =>
      leave(() => {
        setWriting({ ...asNew(newDraft(undefined, category)), hasHost: !!category });
        show({ kind: "draft" });
      }),
    [show],
  );

  const place = useCallback(
    (times: Times) => {
      setWriting((prev) => {
        if (!isOpen || !prev) return asNew(newDraft(times));
        const { draft } = prev;
        const when = whenBetween(times.start, times.end, draft.timeZone);
        const repeat = draft.repeat && moveDays(draft.repeat, draft.when.startDate, when.startDate);
        return { ...prev, draft: { ...draft, when, find: undefined, repeat } };
      });
      show({ kind: "draft" });
    },
    [isOpen, show],
  );

  const openEvent = useCallback(
    async (read: () => Promise<Writing>) => {
      try {
        const next = await read();
        leave(() => {
          setWriting(next);
          show({ kind: "draft" });
        });
      } catch (error) {
        console.error("Failed to load the event", error);
        toast({ message: "Couldn't open the event. Try again." });
      }
    },
    [show, toast],
  );

  const edit = useCallback(
    (eventId: number, day: string) =>
      openEvent(async () => {
        const found = await fetchEvent(eventId, day);
        const event = found.recurrence_rule ? { ...found, day } : found;
        const draft = draftOf(event);
        return { draft, first: draft, event };
      }),
    [openEvent],
  );

  const copy = useCallback(
    (eventId: number) =>
      openEvent(async () => {
        const [event, mine] = await Promise.all([fetchEvent(eventId), getMyCategories()]);
        const draft = draftAgain(event, mine, isAdmin);
        // Its poster and second host are not those of the new one until it is saved.
        const first = { ...draft, picture: undefined, cohost: undefined };
        return { ...asNew(draft), first, hasHost: true };
      }),
    [openEvent, isAdmin],
  );

  const change = useCallback(
    (next: Partial<Draft>) =>
      setWriting((prev) => prev && { ...prev, draft: { ...prev.draft, ...next } }),
    [],
  );

  const suggestHost = useCallback(
    (category: CategoryOrg) =>
      setWriting((prev) => {
        if (!prev || prev.event || prev.hasHost) return prev;
        const { draft, first } = prev;
        return {
          ...prev,
          draft: { ...draft, category },
          first: { ...first, category },
          hasHost: true,
        };
      }),
    [],
  );

  const done = useCallback(() => {
    unsaved.current = false;
    setWriting(undefined);
  }, []);

  // The session can end while someone writes. After signing in again, and after a reload, it is still there, until it is closed.
  const wasWriting = useRef(false);
  useEffect(() => {
    if (writing) inTab.set(kept, JSON.stringify(writing));
    else if (wasWriting.current) inTab.remove(kept);
    wasWriting.current = !!writing;
  }, [kept, writing]);

  // Opened by its address, there is nothing yet. After it was left, there is nothing any more.
  useEffect(() => {
    const begin = () => (isFinding ? newPlan() : asNew(newDraft()));
    if (isOpen) {
      setWriting((prev) => {
        const there = prev ?? readKept(kept);
        if (!there || (isFinding && !there.draft.find && !isChanged(there))) return begin();
        return there;
      });
    } else if (!unsaved.current) setWriting(undefined);
  }, [isOpen, isFinding, kept]);

  useEffect(() => {
    if (!isUnsaved) return;
    const ask = (go: () => void) => setAsking({ go });
    const stopAsking = askBefore(ask);

    // Links to other pages do not go through `leave`.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      const isElsewhere =
        !link || link.target || link.origin !== window.location.origin || e.metaKey || e.ctrlKey;
      if (isElsewhere || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      ask(() => link.click());
    };
    // The browser has gone back already, so return before asking.
    const onBack = () => {
      if (fromParam(new URLSearchParams(window.location.search).get("open"))?.kind === "draft")
        return;
      window.history.forward();
      ask(() => window.history.back());
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onBack);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      stopAsking();
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [isUnsaved]);

  const discard = () => {
    const { go } = asking!;
    setAsking(undefined);
    done();
    // Once nothing listens any more.
    setTimeout(go);
  };

  const block = useMemo(
    () => (isOpen && writing && isTimed(writing.draft) ? blockOf(writing.draft) : undefined),
    [isOpen, writing],
  );
  const freeTimes = useFreeTimes(isOpen ? writing : undefined);
  const value = useMemo(
    () => ({
      writing,
      block,
      freeTimes,
      start,
      place,
      edit,
      copy,
      change,
      suggestHost,
      done,
    }),
    [writing, block, freeTimes, start, place, edit, copy, change, suggestHost, done],
  );

  return (
    <DraftContext.Provider value={value}>
      {children}
      <Modal
        show={!!asking}
        onClose={() => setAsking(undefined)}
        title={writing?.event ? "Discard changes?" : "Discard event?"}
        footer={
          <>
            <Button autoFocus onClick={() => setAsking(undefined)}>
              Keep editing
            </Button>
            <Button variant="danger" onClick={discard}>
              Discard
            </Button>
          </>
        }
      >
        <p className="text-muted">Your changes won't be saved.</p>
      </Modal>
    </DraftContext.Provider>
  );
}

export function useDraft() {
  const context = useContext(DraftContext);
  if (!context) throw new Error("useDraft must be used within a DraftProvider");
  return context;
}
