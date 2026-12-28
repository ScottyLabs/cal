import { type ReactNode, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useToast } from "~/context/ToastContext";
import { useData } from "../../data/useData";
import { fetchGuests } from "../../utils/api/events";
import { campusNow } from "../../utils/clock";
import type { EventPage, GuestList as Guests, Question } from "../../utils/types";
import { endOf } from "../../utils/session";
import { MenuItem, MenuItems } from "../ui/Menu";
import { LoadError, Skeleton } from "../ui/States";
import { countChoices, fileName, toCsv, toLines } from "./guests";
import { quietLink } from "../ui/links";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import More from "../ui/More";
import Part from "../ui/Part";
import { Rows } from "../ui/Row";
import MessageGuests from "./MessageGuests";
import type { EventData } from "./useEvent";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** More would be too thin to tell apart. */
const MOST_MARKS = 60;

/** One mark for each spot: filled when it is taken, and an outlined one for everyone who waits. */
function Marks({ taken, spots, waiting }: { taken: number; spots: number; waiting: number }) {
  const parts = [
    { name: "taken", count: taken, look: "bg-ink" },
    { name: "free", count: spots - taken, look: "bg-fill-strong" },
    { name: "waiting", count: waiting, look: "shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.3)]" },
  ].filter(({ count }) => count > 0);
  const isDrawnOut = spots + waiting <= MOST_MARKS;
  return (
    <div aria-hidden className="mt-2.5 flex h-[18px] gap-[2px]">
      {parts.flatMap(({ name, count, look }) =>
        isDrawnOut ? (
          Array.from({ length: count }, (_, i) => (
            <span key={`${name}/${i}`} data-mark={name} className={`flex-1 ${look}`} />
          ))
        ) : (
          <span
            key={name}
            data-mark={name}
            className={`min-w-[3px] basis-0 ${look}`}
            style={{ flexGrow: count }}
          />
        ),
      )}
    </div>
  );
}

/** What was said to each question. With several, each says which one it is about. */
function Said({ questions, answers }: { questions: Question[]; answers: (string | null)[] }) {
  return questions.map(
    ({ id, text }, i) =>
      answers[i] && (
        <p key={id} className="break-words text-muted">
          {questions.length > 1 && <span className="text-faint">{text} </span>}
          {answers[i]}
        </p>
      ),
  );
}

const SHOWN = 4;

function Names({ guests, questions }: Pick<Guests, "guests" | "questions">) {
  const [isAll, setIsAll] = useState(false);
  const shown = isAll ? guests : guests.slice(0, SHOWN);
  return (
    <>
      <Rows>
        {shown.map(({ name, email, answers }) => (
          <li key={email} className="[&>p:last-child]:pb-2">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-semibold">{name}</span>
              <a
                href={`mailto:${email}`}
                className={`${quietLink} !block min-w-0 truncate py-[7px] max-md:py-2.5`}
              >
                {email}
              </a>
            </div>
            <Said questions={questions} answers={answers} />
          </li>
        ))}
      </Rows>
      <More count={guests.length - shown.length} onClick={() => setIsAll(true)} />
    </>
  );
}

/** Who signed up for this date, for the people who hold it. */
export default function GuestList({
  event: { session },
  page: { spots, first_time: firstTime },
  children,
}: {
  event: EventData;
  page: EventPage;
  /** What comes after it, which waits until it is known how long it is. */
  children: ReactNode;
}) {
  const toast = useToast();
  const { event_id: id, day } = session;
  const { data, error, retry } = useData(`guests/${id}/${day}`, () => fetchGuests(id, day));
  if (error) {
    return (
      <>
        <section aria-label="Guest list" className="mt-7">
          <LoadError onRetry={retry}>Couldn't load the guest list.</LoadError>
        </section>
        {children}
      </>
    );
  }
  if (!data) return <Skeleton className="mt-7 h-[34px] w-44" />;

  const { guests, questions, has_email: hasEmail } = data;
  const coming = guests.filter(({ waiting }) => !waiting);
  const inLine = guests.filter(({ waiting }) => waiting);
  const counts = questions.map(
    (question, i) =>
      question.choices &&
      countChoices(
        question,
        coming.map(({ answers }) => answers[i] ?? null),
      ),
  );
  const count = [
    `${spots === null ? "" : `of ${spots} `}signed up`,
    ...(inLine.length > 0 ? [`${inLine.length} on the waitlist`] : []),
    ...(firstTime ? [`${firstTime} for the first time`] : []),
  ].join(", ");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toLines(guests));
      toast({ message: "Guest list copied" });
    } catch (error) {
      console.error("Failed to copy the guest list", error);
      toast({ message: "Couldn't copy the list. Download it instead." });
    }
  };

  return (
    <>
      <section aria-label="Guest list" className="mt-7">
        <p className="flex items-baseline gap-2">
          <span className="num text-40 leading-[34px] compressed">{coming.length}</span>
          <span className="min-w-0 text-14 leading-[18px]">{count}</span>
        </p>
        {spots !== null && <Marks taken={coming.length} spots={spots} waiting={inLine.length} />}
        {guests.length > 0 && (
          <div className="mt-3.5 flex items-center">
            {endOf(session) > campusNow() && (
              <MessageGuests session={session} guests={guests} hasEmail={hasEmail} />
            )}
            <Menu>
              <MenuButton
                aria-label="Guest list options"
                className={`${buttonClass({ variant: "faint", size: "icon" })} -mr-2 ml-auto`}
              >
                <Icon name="more" />
              </MenuButton>
              <MenuItems>
                <MenuItem onClick={() => void copy()}>Copy list</MenuItem>
                <MenuItem onClick={() => download(fileName(session), toCsv(guests, questions))}>
                  Download list
                </MenuItem>
              </MenuItems>
            </Menu>
          </div>
        )}
        {coming.length > 0 && (
          <div className="mt-3 space-y-2">
            <div className="empty:hidden">
              <Said questions={questions} answers={counts} />
            </div>
            <Names guests={coming} questions={questions} />
          </div>
        )}
        {inLine.length > 0 && (
          <Part title="Waitlist">
            <Names guests={inLine} questions={questions} />
          </Part>
        )}
      </section>
      {children}
    </>
  );
}
