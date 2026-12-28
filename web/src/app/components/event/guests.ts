import type { Session } from "../../utils/session";
import type { GuestList, Question } from "../../utils/types";

type Guests = GuestList["guests"];

const hasWaitlist = (guests: Guests) => guests.some(({ waiting }) => waiting);

/** Name and email, once there is a waitlist, who is on it, and the answer to each question. */
const rowsOf = (guests: Guests) =>
  guests.map(({ name, email, waiting, answers }) => [
    name,
    email,
    ...(hasWaitlist(guests) ? [waiting ? "On the waitlist" : "Signed up"] : []),
    ...answers.map((answer) => (answer ?? "").replaceAll(/\s+/g, " ")),
  ]);

/** "Vegetarian 4, Vegan 1": how many chose each, in the order of the choices, and then what was one before. */
export function countChoices({ choices }: Question, answers: (string | null)[]) {
  const said = answers.filter((answer) => answer !== null);
  return [...new Set([...(choices ?? []), ...said])]
    .map((choice) => [choice, said.filter((answer) => answer === choice).length] as const)
    .filter(([, count]) => count > 0)
    .map(([choice, count]) => `${choice} ${count}`)
    .join(", ");
}

/** One guest a line, in the columns a spreadsheet makes of it. */
export const toLines = (guests: Guests) =>
  rowsOf(guests)
    .map((row) => row.join("\t"))
    .join("\n");

/** People choose their names, and a spreadsheet runs what starts like a formula. */
const cell = (text: string) => `"${text.replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;

export function toCsv(guests: Guests, questions: Question[]) {
  const status = hasWaitlist(guests) ? ["Status"] : [];
  const head = ["Name", "Email", ...status, ...questions.map(({ text }) => text)];
  return [head, ...rowsOf(guests)].map((row) => row.map(cell).join(",")).join("\r\n");
}

/** "Game night 2027-02-06.csv" */
export const fileName = ({ title, day }: Session) =>
  `${title.replaceAll(/[^\p{L}\p{N} -]/gu, "").trim()} ${day}.csv`;
