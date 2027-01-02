"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import WholeScreen from "@components/frame/WholeScreen";
import Horizon from "@components/focus/Horizon";
import Leave from "@components/focus/Leave";
import { campusOn, type Stop, stopsOn, tonightOf } from "@components/focus/stops";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { useWhenFree } from "../hooks/useWhenFree";
import { useNow } from "../hooks/useNow";
import { useWalks } from "../hooks/useWalks";
import { addDays, dayKey, daysFrom, fromKey } from "../utils/days";
import { keyOf } from "../utils/session";
import { askForCourses } from "../utils/setup";
import { walkTo } from "../utils/walk";
import "~/styles/focus.css";

/** In minutes, before something starts: when the walk is not known, and beside the walk. */
const TIME_TO_GO = 10;
/** How many days it looks ahead. */
const AHEAD = 7;
const TO_SPARE = 3;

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

/** The day of the person as a poster, for a screen beside their work. */
export default function FocusPage() {
  const now = useNow();
  const router = useRouter();
  const shape = useShape();
  const whenFree = useWhenFree();

  const today = dayKey(now);
  const { isSignedIn, signIn } = useAuth();
  const { sessions, loading, failed, retry } = useSessions(
    today,
    dayKey(addDays(fromKey(today), AHEAD)),
    { isPublic: true },
  );
  const stops = useMemo(
    () => (isSignedIn ? stopsOn(sessions, today) : campusOn(sessions, today)),
    [isSignedIn, sessions, today],
  );
  // After a Friday that is on Monday.
  const first = useMemo(() => {
    const days = daysFrom(addDays(fromKey(today), 1), AHEAD - 1);
    return days.map((day) => stopsOn(sessions, dayKey(day))[0]).find(Boolean);
  }, [sessions, today]);
  const isBusy = stops.some(({ start, end }) => start <= now && end > now);
  const walks = useWalks(isSignedIn);
  const leaving = (isSignedIn ? stops : []).find(({ key, start }) => {
    const minutes = (start.getTime() - now.getTime()) / 60_000;
    const session = sessions.find((one) => keyOf(one) === key);
    const walk = session && walkTo(session, sessions, walks);
    return minutes > 0 && minutes <= (walk ? walk.minutes + TO_SPARE : TIME_TO_GO);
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
  else if (whenFree === "loading") title = "";
  else if (whenFree === "failed") ask = "Couldn't load your Google events";
  else if (whenFree === "nothing") {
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

  // The server knows neither the clock nor the screen of the person.
  if (!shape) return <main className="h-full bg-canvas" />;
  return (
    <WholeScreen
      back="/"
      instead={
        !isSignedIn && (
          <button type="button" onClick={() => signIn("/focus")}>
            Sign in to see your day
          </button>
        )
      }
    >
      <Horizon
        now={now}
        stops={stops}
        upcoming={first}
        tonight={tonightOf(sessions, now)}
        shape={shape}
        title={title}
        ask={ask}
      />
      {leaving && !isBusy && <Leave stop={leaving} now={now} from={standsAt(leaving)} />}
    </WholeScreen>
  );
}
