"use client";

import { useCallback, useState } from "react";
import type { CourseSummary, OrgSummary } from "../../utils/types";
import OpenLink from "../OpenLink";
import { quietLink, textLink } from "../ui/links";
import type { Size } from "./HostWeek";

/** Text that is folded after some lines. */
function Folded({ text }: { text: string }) {
  const [isLong, setIsLong] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (element) setIsLong(element.scrollHeight > element.clientHeight);
  }, []);

  return (
    <>
      <p
        ref={measure}
        className={`whitespace-pre-line break-words [text-wrap:pretty] ${isOpen ? "" : "line-clamp-[10]"}`}
      >
        {/* Folded, an empty line would be one less to read. */}
        {isOpen ? text : text.replaceAll(/\n\s*\n/gu, "\n")}
      </p>
      {isLong && (
        <button
          type="button"
          aria-expanded={isOpen}
          className={`${quietLink} mt-1`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

/** What a club says about itself, and where to read more. */
export default function About({ org, size }: { org: OrgSummary; size: Size }) {
  const { description, website, type, tags, is_open } = org;
  // Campus groups and departments are not something to join.
  const joinUrl = type === "CLUB" && org.join_url;

  return (
    <div className="text-14 leading-5 text-muted">
      {is_open && <p className="mb-2 font-semibold text-ink">Open to non-members</p>}
      {description && <Folded text={description} />}
      {size === "page" && tags.length > 0 && <p className="mt-2 text-faint">{tags.join(", ")}</p>}
      {(website || joinUrl) && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer" className={quietLink}>
              Website
            </a>
          )}
          {joinUrl && (
            <a href={joinUrl} target="_blank" rel="noopener noreferrer" className={quietLink}>
              Join on TartanConnect
            </a>
          )}
        </p>
      )}
    </div>
  );
}

export const hasAbout = ({ description, website, tags, type, join_url, is_open }: OrgSummary) =>
  is_open || !!description || !!website || tags.length > 0 || (type === "CLUB" && !!join_url);

/** "15-112 or 02-120", with a link to each course that has a page here. */
function Needed({ label, courses, known }: { label: string; courses: string; known: string[] }) {
  if (!courses) return null;
  return (
    <p>
      {label}:{" "}
      {courses.split(/(\d\d-\d{3})/).map((part, index) =>
        known.includes(part) ? (
          <OpenLink key={index} to={{ kind: "course", number: part }} className={textLink}>
            {part}
          </OpenLink>
        ) : (
          part
        ),
      )}
    </p>
  );
}

/** What a course is about, as CMU Courses says it, and its own website. */
export function CourseAbout({ course }: { course: CourseSummary }) {
  const { number, website, about } = course;
  return (
    <div className="text-14 leading-5 text-muted">
      {about && (
        <>
          {about.description && <Folded text={about.description} />}
          <div className="mt-2 first:mt-0">
            {about.units && <p>{about.units}</p>}
            <Needed label="Prerequisites" courses={about.prerequisites} known={about.known} />
            <Needed label="Corequisites" courses={about.corequisites} known={about.known} />
          </div>
        </>
      )}
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-2 first:mt-0">
        {website && (
          <a href={website} target="_blank" rel="noopener noreferrer" className={quietLink}>
            Course website
          </a>
        )}
        {about && (
          <a
            href={`https://cmucourses.com/course/${number}`}
            target="_blank"
            rel="noopener noreferrer"
            className={quietLink}
          >
            View on CMU Courses
          </a>
        )}
      </p>
    </div>
  );
}
