"use client";

import { useCallback, useState } from "react";
import type { OrgSummary } from "../../utils/types";
import type { Size } from "./HostWeek";

const LINK = "font-medium text-ink underline-offset-[3px] hover:underline max-md:py-3";

/** What a club says about itself, folded after some lines, and where to read more. */
export default function About({ org, size }: { org: OrgSummary; size: Size }) {
  const { description, website, type, tags, is_open } = org;
  const [isLong, setIsLong] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (element) setIsLong(element.scrollHeight > element.clientHeight);
  }, []);
  // Campus groups and departments are not something to join.
  const joinUrl = type === "CLUB" && org.join_url;

  return (
    <div className="text-14 leading-5 text-muted">
      {is_open && <p className="mb-2 font-semibold text-ink">Open to non-members</p>}
      {description && (
        <p
          ref={measure}
          className={`whitespace-pre-line break-words [text-wrap:pretty] ${isOpen ? "" : "line-clamp-[10]"}`}
        >
          {/* Folded, an empty line would be one less to read. */}
          {isOpen ? description : description.replaceAll(/\n\s*\n/gu, "\n")}
        </p>
      )}
      {isLong && (
        <button
          type="button"
          aria-expanded={isOpen}
          className={`rounded ${LINK}`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? "Show less" : "Show more"}
        </button>
      )}
      {size === "page" && tags.length > 0 && <p className="mt-2 text-faint">{tags.join(", ")}</p>}
      {(website || joinUrl) && (
        <p className="mt-2 flex flex-wrap gap-x-4">
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer" className={LINK}>
              Website
            </a>
          )}
          {joinUrl && (
            <a href={joinUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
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
