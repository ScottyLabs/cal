"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type Detail,
  drawWeek,
  HEIGHT,
  WEEK_INKS,
  weekOf,
  WIDTH,
} from "@components/week/weekPoster";
import Button from "@components/ui/Button";
import Icon from "@components/ui/Icon";
import { LoadError } from "@components/ui/States";
import Switch from "@components/ui/Switch";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useToast } from "~/context/ToastContext";
import { useRemembered } from "../hooks/useRemembered";
import { periodTitle } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { semesterName } from "../utils/sections";
import { addDays, dayKey, daysFrom, fromKey, startOfWeek } from "../utils/days";

const DETAILS: [Detail, string][] = [
  ["all", "Everything"],
  ["numbers", "Names only"],
  ["none", "Colors only"],
];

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

/** The week that the calendar shows, as a poster to save or send. */
export default function WeekPage() {
  const { day } = useCalendar();
  const { courses } = useSchedule();
  const { user } = useAuth();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ink, setInk] = useRemembered("week.ink", 0);
  const [detail, setDetail] = useRemembered<Detail>("week.detail", "all");
  const [withName, setWithName] = useRemembered("week.name", true);
  const [withEvents, setWithEvents] = useRemembered("week.events", true);
  const [hasFont, setHasFont] = useState(false);
  const [verb, setVerb] = useState("save");
  const sunday = startOfWeek(fromKey(day || dayKey(campusNow())));
  const start = dayKey(sunday);
  const { sessions, loading, failed, retry } = useSessions(
    day && start,
    dayKey(addDays(sunday, 7)),
  );

  const week = useMemo(
    () => weekOf(daysFrom(fromKey(start), 7), sessions, withEvents),
    [start, sessions, withEvents],
  );
  const semester = courses
    .flatMap(({ terms }) => terms)
    .find(({ sections }) =>
      sections.some(({ first_day, last_day }) => first_day <= start && last_day >= start),
    )?.semester;
  const title = semester ? semesterName(semester) : periodTitle(sunday, addDays(sunday, 7))[0];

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
    drawWeek(context, week, { title, name, ink, detail, font });
  }, [week, title, name, ink, detail, hasFont, loading]);

  const share = async () => {
    try {
      await send(canvas.current!);
    } catch (error) {
      console.error("Failed to save the picture", error);
      toast({ message: `Couldn't ${verb} the image. Try again.` });
    }
  };

  return (
    <div className="relative flex h-full flex-col px-10 max-md:block max-md:overflow-y-auto max-md:px-[18px]">
      <div className="-mx-3 flex h-[60px] flex-shrink-0 items-center max-md:h-14">
        <Link
          href="/"
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-[11px] font-medium hover:bg-fill"
        >
          <Icon name="left" />
          Calendar
        </Link>
      </div>
      {failed && <LoadError onRetry={retry}>Couldn't load your week.</LoadError>}
      <div className="flex min-h-0 flex-1 justify-center gap-16 pb-10 max-lg:gap-8 max-md:block max-md:pb-7">
        <div className="flex min-w-0 justify-center">
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            role="img"
            aria-label="Poster of your week"
            className="aspect-[4/5] max-h-full max-w-full self-start rounded bg-fill"
          />
        </div>
        <div className="flex w-[300px] flex-shrink-0 flex-col justify-end max-xl:justify-start max-lg:w-[240px] max-md:w-auto">
          <h1 className="narrow mb-[22px] text-40 font-bold leading-[42px] tracking-tighter max-md:mb-3 max-md:mt-[22px] max-md:text-28 max-md:leading-8">
            Share your week
          </h1>
          <div role="group" aria-label="Details" className="mb-4 flex gap-1">
            {DETAILS.map(([value, label]) => (
              <Button
                key={value}
                variant={detail === value ? "primary" : "quiet"}
                aria-pressed={detail === value}
                onClick={() => setDetail(value)}
              >
                {label}
              </Button>
            ))}
          </div>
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
            {WEEK_INKS.map(([paper, , colors], index) => (
              <button
                key={paper}
                type="button"
                aria-label={`Color ${index + 1}`}
                aria-pressed={index === ink}
                className="flex h-[52px] flex-1 items-end justify-center gap-[3px] rounded pb-[9px] shadow-outline ring-ink ring-offset-2 ring-offset-surface aria-pressed:ring-2"
                style={{ background: paper }}
                onClick={() => setInk(index)}
              >
                {colors.slice(0, 3).map((color, bar) => (
                  <span
                    key={color}
                    className={`w-[7px] ${bar === 1 ? "h-[25px]" : "h-4"}`}
                    style={{ background: color }}
                  />
                ))}
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            size="lg"
            className="mt-[18px]"
            disabled={loading || failed}
            onClick={() => void share()}
          >
            {verb === "share" ? "Share image" : "Save image"}
          </Button>
        </div>
      </div>
    </div>
  );
}
