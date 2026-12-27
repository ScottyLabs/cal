import type { Session } from "../../utils/session";
import type { GuestList } from "../../utils/types";

type Guests = GuestList["guests"];

/** Name and email, and once there is a waitlist, who is on it. */
function rowsOf(guests: Guests) {
  const hasWaitlist = guests.some(({ waiting }) => waiting);
  return guests.map(({ name, email, waiting }) => [
    name,
    email,
    ...(hasWaitlist ? [waiting ? "On the waitlist" : "Signed up"] : []),
  ]);
}

/** One guest a line, in the columns a spreadsheet makes of it. */
export const toLines = (guests: Guests) =>
  rowsOf(guests)
    .map((row) => row.join("\t"))
    .join("\n");

/** People choose their names, and a spreadsheet runs what starts like a formula. */
const cell = (text: string) => `"${text.replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;

export function toCsv(guests: Guests) {
  const rows = rowsOf(guests);
  return [["Name", "Email", "Status"].slice(0, rows[0]?.length ?? 2), ...rows]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}

/** "Game night 2027-02-06.csv" */
export const fileName = ({ title, day }: Session) =>
  `${title.replaceAll(/[^\p{L}\p{N} -]/gu, "").trim()} ${day}.csv`;
