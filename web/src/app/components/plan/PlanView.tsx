"use client";

import { useEffect, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import { signInUrl, useAuth } from "~/context/AuthContext";
import { shortName } from "../../utils/api/organizations";
import type { PlanAbout } from "../../utils/api/plans";
import { zoneName } from "../../utils/dateService";
import { zoneCity } from "../../utils/clock";
import { fromKey } from "../../utils/days";
import { pathOf, planPath } from "../../utils/open";
import { placeText } from "../../utils/places";
import { howOf, rangeOf } from "../../utils/plan";
import { clockOf } from "../../utils/when";
import { buttonClass } from "../ui/Button";
import { LoadError, Skeleton } from "../ui/States";
import Answer from "./Answer";
import Answers from "./Answers";
import Hours from "./Hours";
import { usePlan } from "./usePlan";

/** Letters in a title, up to which it is so large. */
const SIZES = [
  { most: 18, look: "text-[clamp(52px,7.1vw,92px)] leading-[0.87]" },
  { most: 36, look: "text-[clamp(40px,4.9vw,64px)] leading-[0.92]" },
  { most: Infinity, look: "text-[clamp(28px,3.1vw,40px)] leading-[1]" },
];

function Head({ about, isYours }: { about: PlanAbout; isYours: boolean }) {
  const { title, asks, host, location, description, timezone, first_day: day } = about;
  const isElsewhere = zoneName(fromKey(day), timezone) !== zoneName(fromKey(day));
  const what = [
    howOf(about, timezone),
    `${about.repeats ? "starting " : ""}${rangeOf(about)}`,
    ...(isElsewhere ? [`${zoneCity(timezone)} time`] : []),
  ].join(", ");
  const place = placeText(location);
  const below = isYours ? place : [what, place].filter(Boolean).join(", ");
  const { look } = SIZES.find(({ most }) => title.length <= most)!;
  return (
    <header className="flex-shrink-0">
      <p className="text-muted">
        {isYours
          ? `Find a time, ${what}`
          : `${asks}${host ? ` from ${shortName(host)}` : ""} wants to find a time`}
      </p>
      <h1 className={`num mt-2 break-words tracking-tighter compressed ${look}`}>{title}</h1>
      {below && <p className="mt-2">{below}</p>}
      {description && (
        <p className="mt-2 max-w-[70ch] whitespace-pre-line break-words text-muted">
          {description}
        </p>
      )}
    </header>
  );
}

/** Someone who is not signed in learns who asks, and what for. */
function SignIn({ token, about }: { token: string; about: PlanAbout }) {
  return (
    <>
      <aside className="plan-aside md:order-2">
        <h2 className="heading">When are you free?</h2>
        <p className="mt-2 text-muted">
          Sign in to respond. Once you add your courses, your classes are filled in.
        </p>
        <div className="mt-4 flex">
          <a
            href={signInUrl(planPath(token))}
            className={`${buttonClass({ variant: "primary", size: "lg" })} flex-1`}
          >
            Sign in with CMU
          </a>
        </div>
      </aside>
      <div aria-hidden className="plan-days max-md:hidden">
        <Hours when={about} isLow>
          {() => <div className="h-full bg-fill" />}
        </Hours>
      </div>
    </>
  );
}

/** An event that has no time yet: who asks, when everyone is free, and in the end the time. */
export default function PlanView({ token }: { token: string }) {
  const { isSignedIn } = useAuth();
  const router = useRouter();
  const { about, plan, error, reload } = usePlan(token);
  const [isEditing, setIsEditing] = useState<boolean>();
  const eventId = about?.event_id;
  const key = about?.event_key;

  useEffect(() => {
    if (eventId) router.replace(pathOf({ kind: "event", id: eventId, key })!);
  }, [eventId, key, router]);

  if (error === "missing") notFound();
  if (!about && error) {
    return (
      <div className="px-[30px] pt-6 max-md:px-[18px]">
        <LoadError onRetry={() => void reload()}>Couldn't load this page.</LoadError>
      </div>
    );
  }
  const isOver = !!about && about.last_day < clockOf(new Date().toISOString(), about.timezone).date;
  if (!about || eventId || (isSignedIn && !plan && !isOver)) {
    return (
      <div aria-busy className="space-y-4 px-[30px] pt-6 max-md:px-[18px]">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-16 w-80" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const isAnswering = isEditing ?? plan?.you.marked === null;
  return (
    <article className="plan">
      <div className="plan-head">
        <Head about={about} isYours={!!plan?.is_yours} />
      </div>
      {isOver && !plan && <p className="plan-aside">These days have passed.</p>}
      {!isSignedIn && !isOver && <SignIn token={token} about={about} />}
      {plan && isAnswering && (
        <Answer token={token} plan={plan} reload={reload} onDone={() => setIsEditing(false)} />
      )}
      {plan && !isAnswering && (
        <Answers token={token} plan={plan} reload={reload} onEdit={() => setIsEditing(true)} />
      )}
    </article>
  );
}
