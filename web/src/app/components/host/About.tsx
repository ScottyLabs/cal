"use client";

import { type ReactNode, useCallback, useState } from "react";
import { namesOf } from "../../clubs/search";
import type { CourseSummary, OrgSummary } from "../../utils/types";
import OpenLink from "../OpenLink";
import { buttonClass } from "../ui/Button";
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
          className={`${quietLink} mt-1 text-14 leading-5`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

type Props = {
  org: OrgSummary;
  /** The first thing there is to read, because nothing is planned: on a page large. */
  lead?: Size;
  /** After its links: what its people can do. */
  children?: ReactNode;
};

/** What a club says about itself, and where to read more. */
export default function About({ org, lead, children }: Props) {
  const { description, website, type, tags, is_open } = org;
  // Campus groups and departments are not something to join.
  const joinUrl = type === "CLUB" && org.join_url;

  const links = [
    ...(joinUrl ? [["Join on TartanConnect", joinUrl]] : []),
    ...(website ? [["Website", website]] : []),
  ];
  const isLarge = lead === "page";

  return (
    <div className="text-14 leading-5 text-muted">
      {is_open && <p className="mb-2 font-semibold text-ink">Open to non-members</p>}
      <div
        className={`${lead ? "text-ink" : ""} ${isLarge ? "text-20 leading-[29px] max-md:text-17 max-md:leading-[25px]" : ""}`}
      >
        {description && <Folded text={description} />}
        {!description && lead && <p className="text-faint">No description yet</p>}
      </div>
      {(links.length > 0 || children) && (
        <div className={`flex flex-wrap ${lead ? "mt-5 gap-2" : "mt-2 gap-x-4 gap-y-2"}`}>
          {links.map(([name, href]) => (
            <a
              key={name}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={lead ? buttonClass({ variant: "outline" }) : quietLink}
            >
              {name}
            </a>
          ))}
          {children}
        </div>
      )}
      {tags.length > 0 && (
        <p className={`text-faint first:mt-0 ${lead ? "mt-5" : "mt-3"}`}>
          {namesOf(tags).join(", ")}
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
