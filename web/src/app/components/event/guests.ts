import { formatStart } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import type { Session } from "../../utils/session";
import type { GuestList, Question, Said } from "../../utils/types";

type Guests = GuestList["guests"];

/** What someone said to one question, as a list. */
export const picksOf = (said?: Said | null) => (said ? [said].flat() : []);

const hasWaitlist = (guests: Guests) => guests.some(({ waiting }) => waiting);
const hasCheckIns = (guests: Guests) => guests.some(({ here }) => here);

/** People choose their names and answers, and a spreadsheet runs what starts like a formula. */
const plain = (text: string) => text.replace(/^(?=[=+\-@\t\r])/, "'");

/** Name and email, once there is a waitlist, who is on it, the answer to each question, and once someone was checked in, when. */
const rowsOf = (guests: Guests) =>
  guests.map(({ name, email, waiting, answers, here }) => [
    name,
    email,
    ...(hasWaitlist(guests) ? [waiting ? "On the waitlist" : "Signed up"] : []),
    ...answers.map((answer) => picksOf(answer).join(", ").replaceAll(/\s+/g, " ")),
    ...(hasCheckIns(guests) ? [here ? formatStart(onCampus(here)) : ""] : []),
  ]);

/** "Vegetarian 4, Vegan 1": how many chose each, in the order of the choices, and then what was one before. Of a question without choices, how many answered. */
export function countAnswers({ choices }: Question, answers: (Said | null)[]) {
  const said = answers.flatMap(picksOf);
  if (!choices) return said.length > 0 && `${said.length} answer${said.length === 1 ? "" : "s"}`;
  return [...new Set([...choices, ...said])]
    .map((choice) => [choice, said.filter((answer) => answer === choice).length] as const)
    .filter(([, count]) => count > 0)
    .map(([choice, count]) => `${choice} ${count}`)
    .join(", ");
}

function tableOf(guests: Guests, questions: Question[]) {
  const status = hasWaitlist(guests) ? ["Status"] : [];
  const checkedIn = hasCheckIns(guests) ? ["Checked in"] : [];
  const head = ["Name", "Email", ...status, ...questions.map(({ text }) => text), ...checkedIn];
  return [head, ...rowsOf(guests)];
}

/** One guest a line, in the columns a spreadsheet makes of it. */
export const toLines = (guests: Guests, questions: Question[]) =>
  tableOf(guests, questions)
    .map((row) => row.map(plain).join("\t"))
    .join("\n");

const cell = (text: string) => `"${plain(text).replaceAll('"', '""')}"`;

export const toCsv = (guests: Guests, questions: Question[]) =>
  tableOf(guests, questions)
    .map((row) => row.map(cell).join(","))
    .join("\r\n");

/** "Game night 2027-02-06.csv" */
export const fileName = ({ title, day }: Session) =>
  `${title.replaceAll(/[^\p{L}\p{N} -]/gu, "").trim()} ${day}.csv`;
