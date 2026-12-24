import type { Session } from "../../utils/session";
import type { GuestList } from "../../utils/types";

type Guests = GuestList["guests"];

/** One guest a line, in the two columns a spreadsheet makes of it. */
export const toLines = (guests: Guests) =>
  guests.map(({ name, email }) => `${name}\t${email}`).join("\n");

/** People choose their names, and a spreadsheet runs what starts like a formula. */
const cell = (text: string) => `"${text.replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;

export const toCsv = (guests: Guests) =>
  [["Name", "Email"], ...guests.map(({ name, email }) => [name, email])]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");

/** "Game night 2027-02-06.csv" */
export const fileName = ({ title, day }: Session) =>
  `${title.replaceAll(/[^\p{L}\p{N} -]/gu, "").trim()} ${day}.csv`;
