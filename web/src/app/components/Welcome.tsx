"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { signInUrl } from "~/context/AuthContext";
import { useResource } from "../hooks/useResource";
import { fetchCampusWeek } from "../utils/api/events";
import { getCourse, getOrgSummary } from "../utils/api/organizations";
import CampusWeek from "./CampusWeek";
import { buttonClass } from "./ui/Button";

const LOGIN_ERRORS: Record<string, string> = {
  access_denied: "Sign-in was cancelled.",
  expired: "That sign-in took too long. Please try again.",
};

/** The name of the page at `path`, or null for one that needs no introduction. */
async function pageName(path: string) {
  const [, page, id] = path.split("/");
  if (page === "explore") return "Explore";
  if (!id) return null;
  if (page === "orgs") return (await getOrgSummary(id)).name;
  if (page === "courses") {
    const course = await getCourse(id);
    return `${course.number} ${course.name}`;
  }
  return null;
}

export default function Welcome() {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams());
  const reason = params.get("login_error");
  params.delete("login_error");
  const returnTo = pathname + (params.size > 0 ? `?${params}` : "");
  const { data: destination } = useResource(pageName, pathname);
  const { data: week, error } = useResource(fetchCampusWeek, "campus");
  // Nothing to show is no reason to look broken: signing in still works.
  const hasWeek = !error && week?.events.length !== 0;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto md:flex md:overflow-hidden">
      <section className="flex flex-shrink-0 flex-col px-4 pb-10 pt-12 md:w-[400px] md:overflow-y-auto md:px-10 md:pb-6 md:pt-[16vh]">
        <h1 className="text-balance text-[32px] font-medium leading-tight tracking-tight">
          Find your people at CMU
        </h1>
        <p className="mt-4 text-base text-muted">
          See what clubs and classes are doing, who is behind it, and what fits your week. All on
          one calendar.
        </p>
        {destination && (
          <p className="mt-8 text-sm">
            Sign in to open <span className="font-medium">{destination}</span>
          </p>
        )}
        <a
          href={signInUrl(returnTo)}
          className={`${buttonClass({ variant: "primary" })} !h-11 self-start !px-5 ${destination ? "mt-3" : "mt-8"}`}
        >
          Sign in with CMU
        </a>
        {reason && (
          <p role="alert" className="mt-3 text-sm text-danger-text">
            {LOGIN_ERRORS[reason] ?? "Sign-in failed. Please try again."}
          </p>
        )}
        <p className="mt-auto hidden pt-10 text-[13px] text-muted md:block">
          Made by students in{" "}
          <a href="https://scottylabs.org" className="underline underline-offset-2">
            ScottyLabs
          </a>
        </p>
      </section>
      {hasWeek && <CampusWeek week={week} />}
    </main>
  );
}
