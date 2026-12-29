import { inTab } from "./kept";
import type { Session } from "./session";

const KEY = "go";
const nameOf = ({ event_id: id, day }: Session) => `${id}/${day}`;
let wanted: string | null | undefined;

/** Call it before they sign in, for what they pressed "Go" on. */
export const rememberGo = (session: Session) => inTab.set(KEY, nameOf(session));

/** The ref of a button that goes: whoever wanted to before they signed in has the keyboard on it. They still decide. */
export const focusIfWanted = (session: Session) => (button: HTMLButtonElement | null) => {
  if (wanted === undefined) wanted = inTab.get(KEY);
  if (!button || wanted !== nameOf(session)) return;
  wanted = null;
  inTab.remove(KEY);
  button.focus();
};
