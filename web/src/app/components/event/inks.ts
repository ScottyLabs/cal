import type { CSSProperties } from "react";
import { textOn } from "../../utils/orgColors";
import { paperOf, posterStyle } from "../../utils/poster";
import type { Session } from "../../utils/session";
import { posterOf } from "./times";

const asStyle = (paper: string, text: string, shape: string) =>
  ({ "--paper": paper, "--text": text, "--shape": shape }) as CSSProperties;

/** The inks of its poster, for a whole screen about an event. */
export function inksOf(session: Session) {
  if (session.picture) {
    const paper = paperOf(session.picture);
    return asStyle(paper, textOn(paper), textOn(paper));
  }
  const { paper, text, shape } = posterStyle(posterOf(session));
  return asStyle(paper, text, shape);
}
