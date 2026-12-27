"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Horizon from "@components/focus/Horizon";
import Leave from "@components/focus/Leave";
import { campusOn, type Stop, stopsOn, tonightOf } from "@components/focus/stops";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { useAwake } from "../hooks/useAwake";
import { useKnowsWhenFree } from "../hooks/useKnowsWhenFree";
import { useNow } from "../hooks/useNow";
import { addDays, dayKey, fromKey } from "../utils/days";
import { askForCourses } from "../utils/setup";
import "~/styles/focus.css";

/** In minutes, before something starts. */
const TIME_TO_GO = 10;
const IDLE = 3000;

/** The middle of its building, in percent of the width. */
function standsAt({ key }: Stop) {
  const box = document.querySelector(`[data-stop="${key}"]`)?.getBoundingClientRect();
  return box ? ((box.left + box.width / 2) / window.innerWidth) * 100 : 50;
}

function useShape() {
  const [shape, setShape] = useState<number>();
  useEffect(() => {
    const measure = () => setShape(window.innerWidth / window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return shape;
}

/** Whether the mouse was moved, or the screen touched, just now. */
function useIsTouched() {
  const [isTouched, setIsTouched] = useState(true);
  useEffect(() => {
    let timer = setTimeout(() => setIsTouched(false), IDLE);
    const onMove = () => {
      setIsTouched(true);
      clearTimeout(timer);
      timer = setTimeout(() => setIsTouched(false), IDLE);
    };
    const kinds = ["pointermove", "pointerdown", "keydown"];
    kinds.forEach((kind) => document.addEventListener(kind, onMove));
    return () => {
      clearTimeout(timer);
      kinds.forEach((kind) => document.removeEventListener(kind, onMove));
    };
  }, []);
  return isTouched;
}

/** The day of the person as a poster, for a screen beside their work. */
export default function FocusPage() {
  const now = useNow();
  const router = useRouter();
  const shape = useShape();
  const isTouched = useIsTouched();
  const knowsWhenFree = useKnowsWhenFree();
  useAwake();

  const today = dayKey(now);
  const tomorrow = dayKey(addDays(fromKey(today), 1));
  const { isSignedIn, signIn } = useAuth();
  const { sessions, loading, failed, retry } = useSessions(
    today,
    dayKey(addDays(fromKey(today), 2)),
    { isPublic: true },
  );
  const stops = useMemo(
    () => (isSignedIn ? stopsOn(sessions, today) : campusOn(sessions, today)),
    [isSignedIn, sessions, today],
  );
  const first = useMemo(() => stopsOn(sessions, tomorrow)[0], [sessions, tomorrow]);
  const isBusy = stops.some(({ start, end }) => start <= now && end > now);
  const leaving = (isSignedIn ? stops : []).find(({ start }) => {
    const minutes = (start.getTime() - now.getTime()) / 60_000;
    return minutes > 0 && minutes <= TIME_TO_GO;
  });

  // Nobody is there to press "Try again".
  useEffect(() => {
    if (failed) retry();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- each half minute
  }, [now]);

  let title;
  let ask;
  if (!isSignedIn) title = "On campus today";
  // Without an answer the day only looks free.
  else if (sessions.length === 0 && (loading || failed))
    title = failed ? "Couldn't load your day" : "";
  else if (!knowsWhenFree) {
    ask = (
      <button
        type="button"
        onClick={() => {
          askForCourses("/");
          router.push("/");
        }}
      >
        Add your courses
      </button>
    );
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // In full screen the browser takes the first one for itself.
      if (e.key === "Escape") router.push("/");
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router]);

  // The server knows neither the clock nor the screen of the person.
  if (!shape) return <main className="h-full bg-canvas" />;
  return (
    <div className={`h-full ${isTouched ? "" : "cursor-none"}`}>
      <Horizon
        now={now}
        stops={stops}
        tomorrow={first}
        tonight={tonightOf(sessions, now)}
        shape={shape}
        title={title}
        ask={ask}
      />
      {leaving && !isBusy && <Leave stop={leaving} now={now} from={standsAt(leaving)} />}
      <div className={`focus-controls ${isTouched ? "" : "is-idle"}`}>
        {/* An iPhone has none. */}
        {document.fullscreenEnabled && (
          <button
            type="button"
            onClick={() =>
              void (document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen())
            }
          >
            Full screen
          </button>
        )}
        <button type="button" onClick={() => (isSignedIn ? router.push("/") : signIn("/focus"))}>
          {isSignedIn ? "Close" : "Sign in to see your day"}
        </button>
      </div>
    </div>
  );
}
