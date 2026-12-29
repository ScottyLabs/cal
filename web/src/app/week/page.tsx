"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { type Detail, drawWeek, HEIGHT, PAPERS, weekOf, WIDTH } from "@components/week/weekPoster";
import Button, { buttonClass } from "@components/ui/Button";
import Icon from "@components/ui/Icon";
import OneOf from "@components/ui/OneOf";
import { Empty, LoadError } from "@components/ui/States";
import Switch from "@components/ui/Switch";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { Arrows } from "@components/calendar/CalendarBar";
import { useToast } from "~/context/ToastContext";
import { useHostColor } from "../hooks/useHostColor";
import { useWhenFree } from "../hooks/useWhenFree";
import { useRemembered } from "../hooks/useRemembered";
import { formatLongDay } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { addDays, dayKey, daysFrom, fromKey, startOfWeek } from "../utils/days";
import { onPaper, PALETTE } from "../utils/orgColors";
import type { Session } from "../utils/session";
import { nextWeekOf } from "../utils/sections";
import { askForCourses } from "../utils/setup";

const DETAILS: Record<Detail, string> = {
  all: "Everything",
  numbers: "Names only",
  none: "Colors only",
};

function Option({ title, children }: { title: string; children: string }) {
  return (
    <span className="py-2.5">
      <b className="block font-semibold">{title}</b>
      <span className="text-muted">{children}</span>
    </span>
  );
}

/** Whether this is a phone that has a sheet to send a picture with. Else it is saved. */
const canSend = (file: File) =>
  matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [file] });

/** Sends the picture, or saves it. */
async function send(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error("The canvas gave no picture");
  const file = new File([blob], "my-week.png", { type: "image/png" });
  if (canSend(file)) {
    // It also fails when the person closes the sheet.
    await navigator.share({ files: [file] }).catch(() => undefined);
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(link.href);
}

const Heading = () => (
  <h1 className="narrow mb-[22px] text-40 font-bold md:-mt-2 leading-[42px] tracking-tighter max-md:mb-3 max-md:mt-[22px] max-md:text-28 max-md:leading-8">
    Share your week
  </h1>
);

/** The Sunday of the week to share: that of the calendar, or when nothing of theirs is on then, as before a semester, the next one with classes. */
function useSunday() {
  const { day } = useCalendar();
  const { courses, loading: isStarting } = useSchedule();
  const [chosen, setChosen] = useState<Date>();
  const first = startOfWeek(fromKey(day || dayKey(campusNow())));
  const { sessions, loading } = useSessions(day && dayKey(first), dayKey(addDays(first, 7)));
  const isEmpty = !loading && !hasAnything(first, sessions);
  const sunday = chosen ?? (isEmpty ? nextWeekOf(courses, first) : undefined) ?? first;
  return { sunday, isKnown: !!chosen || (!!day && !loading && !isStarting), setSunday: setChosen };
}

const hasAnything = (sunday: Date, sessions: Session[]) =>
  weekOf(daysFrom(sunday, 7), sessions, true).days.some(({ blocks }) => blocks[0]);

/** Their week as a poster, to save or send. */
export default function WeekPage() {
  const { sunday, isKnown, setSunday } = useSunday();
  const { user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const whenFree = useWhenFree();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paper, setPaper] = useRemembered("week.paper", 0);
  const [detail, setDetail] = useRemembered<Detail>("week.detail", "all");
  const [withName, setWithName] = useRemembered("week.name", true);
  const [withEvents, setWithEvents] = useRemembered("week.events", true);
  const [hasFont, setHasFont] = useState(false);
  const [verb, setVerb] = useState("save");
  const start = dayKey(sunday);
  const found = useSessions(isKnown ? start : "", dayKey(addDays(sunday, 7)));
  const { sessions, failed, retry } = found;
  const loading = !isKnown || found.loading;

  const week = useMemo(
    () => weekOf(daysFrom(fromKey(start), 7), sessions, withEvents),
    [start, sessions, withEvents],
  );
  const hasSunday = week.days[0]?.name === "Sun";
  const firstDay = formatLongDay(addDays(sunday, hasSunday ? 0 : 1)).replace(/^\w+, /, "");
  const title = `Week of ${firstDay}`;
  const hasSomething = useMemo(() => hasAnything(fromKey(start), sessions), [start, sessions]);
  const colorOf = useHostColor();
  const isThis = start === dayKey(startOfWeek(campusNow()));

  const name = withName ? user?.name : undefined;

  useEffect(() => {
    if (canSend(new File([], "my-week.png", { type: "image/png" }))) setVerb("share");
  }, []);

  // A canvas does not wait for its font.
  useEffect(() => {
    void document.fonts.ready.then(() => setHasFont(true));
  }, []);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context || !hasFont || loading) return;
    const font = getComputedStyle(canvas.current!).fontFamily;
    drawWeek(context, week, { title, name, paper, colorOf, detail, font });
  }, [week, title, name, paper, colorOf, detail, hasFont, loading]);

  const share = async () => {
    try {
      await send(canvas.current!);
    } catch (error) {
      console.error("Failed to save the picture", error);
      toast({ message: `Couldn't ${verb} the image. Try again.` });
    }
  };

  let nothing: ReactNode;
  if (failed) nothing = <LoadError onRetry={retry}>Couldn't load your week.</LoadError>;
  else if (!loading && !hasSomething) {
    nothing = (
      <Empty
        action={
          whenFree === "nothing" && (
            <Button
              onClick={() => {
                askForCourses("/");
                router.push("/");
              }}
            >
              Add your courses
            </Button>
          )
        }
      >
        Nothing on your calendar {isThis ? "this week" : `in the week of ${firstDay}`}
      </Empty>
    );
  }

  return (
    <div className="relative flex h-full flex-col px-10 max-md:block max-md:overflow-y-auto max-md:px-[18px]">
      <div className="-mx-3 flex h-[60px] flex-shrink-0 items-center max-md:h-14">
        <Link href="/" className={buttonClass({ variant: "quiet", size: "sm" })}>
          <Icon name="left" />
          Calendar
        </Link>
        <span className="ml-auto flex">
          <Arrows view="week" onStep={(way) => setSunday(addDays(sunday, way * 7))} />
        </span>
      </div>
      {nothing ? (
        <div key="nothing" className="mx-auto w-full max-w-[460px] pt-3">
          <Heading />
          {nothing}
        </div>
      ) : (
        <div
          key="poster"
          className="flex min-h-0 flex-1 justify-center gap-16 pb-10 max-lg:gap-8 max-md:block max-md:pb-7"
        >
          <div className="flex min-w-0 justify-center">
            <canvas
              ref={canvas}
              width={WIDTH}
              height={HEIGHT}
              role="img"
              aria-label="Poster of your week"
              className={`aspect-[4/5] max-h-full max-w-full self-start rounded bg-fill ${loading ? "arrives" : ""}`}
            />
          </div>
          {/* A week without anything has its heading elsewhere. */}
          <div
            className={`flex w-[300px] flex-shrink-0 flex-col max-lg:w-[240px] max-md:w-auto ${loading ? "invisible" : ""}`}
          >
            <Heading />
            <OneOf
              label="Details"
              options={DETAILS}
              value={detail}
              onChange={setDetail}
              className="mb-2.5 gap-4"
            />
            {user?.name && (
              <div className="border-t border-line">
                <Switch
                  label={<Option title="Your name">{user.name}</Option>}
                  checked={withName}
                  onChange={setWithName}
                />
              </div>
            )}
            <div className="border-t border-line">
              <Switch
                label={<Option title="Events">Club and campus events</Option>}
                checked={withEvents}
                onChange={setWithEvents}
              />
            </div>
            <div role="group" aria-label="Color" className="flex gap-2 border-t border-line pt-4">
              {PAPERS.map(([color], index) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Color ${index + 1}`}
                  aria-pressed={index === paper}
                  className="flex h-[52px] flex-1 items-end justify-center gap-[3px] rounded pb-[9px] shadow-outline ring-ink ring-offset-2 ring-offset-surface aria-pressed:ring-2"
                  style={{ background: color }}
                  onClick={() => setPaper(index)}
                >
                  {[PALETTE[0], PALETTE[2], PALETTE[5]].map((ink, bar) => (
                    <span
                      key={ink}
                      className={`w-[7px] ${bar === 1 ? "h-[25px]" : "h-4"}`}
                      style={{ background: onPaper(ink, color) }}
                    />
                  ))}
                </button>
              ))}
            </div>
            <Button variant="primary" size="lg" className="mt-[18px]" onClick={() => void share()}>
              {verb === "share" ? "Share image" : "Save image"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
