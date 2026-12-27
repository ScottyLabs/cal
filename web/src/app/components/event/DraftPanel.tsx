"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useToast } from "~/context/ToastContext";
import type { EventType } from "../../types/EventType";
import { ApiError, statusOf } from "../../utils/api/api";
import { createEvent, savePicture, updateEvent } from "../../utils/api/events";
import { createPlan } from "../../utils/api/plans";
import { formatLongDay } from "../../utils/calendarUtils";
import type { Dates } from "../../utils/dates";
import { fromKey } from "../../utils/days";
import { sourceOf } from "../../utils/event";
import {
  check,
  type Draft,
  isRepeating,
  isTimed,
  posterOf,
  toCreate,
  toPlan,
  toUpdate,
  toUpdateOne,
} from "../../utils/draft";
import { pathOf, planPath } from "../../utils/open";
import { anotherPoster } from "../../utils/poster";
import PlaceField from "../place/PlaceField";
import Button from "../ui/Button";
import { MAIN } from "./Answer";
import CancelEvent from "./CancelEvent";
import DraftCohost, { saveCohost } from "./DraftCohost";
import DraftFollowers from "./DraftFollowers";
import DraftHosts, { CategoryChoice, HostName } from "./DraftHosts";
import DraftOptions from "./DraftOptions";
import DraftWhen from "./DraftWhen";
import DraftWho from "./DraftWho";
import { Fact } from "./Facts";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import SaveDates, { hasToAsk } from "./SaveDates";
import UploadPoster from "./UploadPoster";

const TAKEN = "This event already has a date on that day. Choose another day.";
const EXISTS = "An event with this name, time and location already exists.";

/** The API says no to these for a reason that the person can do something about. */
const REASONS: Record<number, string> = {
  409: "You can't add sign-ups once people are going. Choose another option to save.",
  429: "You've reached the limit of 10 events a day. Try again tomorrow.",
};

type Host = { id: number; name: string };

/** A person who hosts has no mark. */
function hostOf(draft: Draft, event?: EventType): Host | undefined {
  if (draft.category) {
    return { id: Number(draft.category.org_id), name: draft.category.organization_name };
  }
  if (event?.org && event.org_type !== "PERSON") {
    return { id: Number(event.org_id), name: event.org };
  }
}

type FormProps = { draft: Draft; first: Draft; event?: EventType };

function DraftForm({ draft, first, event }: FormProps) {
  const { change, done, block, freeTimes } = useDraft();
  const { refresh, goTo } = useCalendar();
  const { clubs } = useSchedule();
  const toast = useToast();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [status, setStatus] = useState<"writing" | "saving" | { problem: string }>("writing");

  const isNew = !event;
  const source = event && sourceOf(event);
  const host = hostOf(draft, event);
  const errors = check(draft, first, isNew);
  const shown: Partial<typeof errors> = showErrors ? errors : {};
  const startDate = draft.find?.first_day ?? draft.when.startDate;

  // The calendar beside it shows that day.
  useEffect(() => {
    // While a year is typed, it is the year 2 first.
    if (startDate >= "2000") goTo(fromKey(startDate));
  }, [startDate, goTo]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (Object.values(errors).some(Boolean)) {
      flushSync(() => setShowErrors(true));
      form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
      return;
    }
    if (event && hasToAsk(draft, first, event)) setIsAsking(true);
    // What is the same for every date of a series is still measured from the one that is edited.
    else void save("", event?.day ? { from: event.day, only: false } : undefined);
  };

  /** Gives the event that was edited, or the one that goes on from there. */
  const update = async ({ id }: EventType, message: string, dates?: Dates) => {
    const changes = dates?.only ? toUpdateOne(draft, first) : toUpdate(draft, first);
    const said = message.trim();
    return updateEvent(id, {
      ...changes,
      ...(dates && { dates }),
      ...(said && { message: said }),
    });
  };

  const save = async (message: string, dates?: Dates) => {
    setIsAsking(false);
    setStatus("saving");
    try {
      if (draft.find) {
        const { token } = await createPlan(toPlan(draft));
        done();
        router.replace(planPath(token));
        return;
      }
      const saved = event
        ? await update(event, message, dates)
        : await createEvent(toCreate(draft));
      const id = "id" in saved ? saved.id : saved.event_id;
      if ((draft.picture ?? null) !== (first.picture ?? null)) {
        // The event itself is saved by now.
        await savePicture(id, draft.picture ?? null).catch((error) => {
          console.error("Failed to save the poster", error);
          toast({
            message: "Event saved, but the poster didn't upload. Edit the event to try again.",
          });
        });
      }
      const { cohost } = draft;
      if (JSON.stringify(cohost ?? null) !== JSON.stringify(first.cohost ?? null)) {
        await saveCohost(id, cohost).catch((error) => {
          console.error("Failed to save the second host", error);
          let what = "we couldn't remove the co-host. Edit the event to try again.";
          if (cohost) what = `we couldn't invite ${cohost.name}. Edit the event to try again.`;
          if (statusOf(error) === 429) what = "you've invited 10 hosts today. Try again tomorrow.";
          toast({ message: `Event saved, but ${what}` });
        });
      }
      done();
      refresh();
      // Back would lead to a form with nothing in it.
      router.replace(
        pathOf({
          kind: "event",
          id,
          key: saved.key,
          day: isRepeating(draft) ? startDate : undefined,
        })!,
      );
    } catch (error) {
      console.error("Failed to save the event", error);
      const { status: code = 0, answer } = error instanceof ApiError ? error : new ApiError();
      let reason = REASONS[code];
      if (answer?.error?.includes("already exists")) reason = EXISTS;
      if (answer?.error?.includes("already on that day")) reason = TAKEN;
      const what = draft.find ? "create the link" : `${isNew ? "publish" : "save"} the event`;
      if (draft.find && code === 429) reason = "You've created 20 links today. Try again tomorrow.";
      setStatus({ problem: reason ?? `Couldn't ${what}. Try again.` });
    }
  };

  // Until it has a time, its poster keeps the one that it began with.
  const poster = posterOf(
    (draft.find ? !errors.when : isTimed(draft))
      ? draft
      : { ...first, title: draft.title, poster: draft.poster, picture: draft.picture },
  );

  // Its own poster can come once it is an event.
  const hasPicture = !!draft.picture && !draft.find;

  return (
    <form ref={form} noValidate className="pt-1" onSubmit={submit}>
      <div className="flex items-end gap-3.5">
        <div className="w-[190px] min-w-0 max-md:w-[150px]">
          <Poster
            event={poster}
            mark={
              host && (
                <PosterMark {...host} logo={clubs.find((club) => club.org_id === host.id)?.logo} />
              )
            }
          />
        </div>
        <div className="flex min-w-0 flex-col items-start gap-2">
          {!draft.find && <UploadPoster draft={draft} isNew={isNew} />}
          <Button
            variant="outline"
            className="whitespace-nowrap"
            onClick={() =>
              change(hasPicture ? { picture: null } : { poster: anotherPoster(poster) })
            }
          >
            {hasPicture ? "Remove poster" : "Shuffle poster"}
          </Button>
        </div>
      </div>
      <textarea
        rows={1}
        aria-label="Event name"
        aria-invalid={shown.title ? true : undefined}
        aria-describedby={shown.title && "draft-title"}
        placeholder="Event name"
        autoFocus={isNew}
        autoComplete="off"
        className="title mb-0.5 mt-4 block w-full resize-none rounded bg-transparent !leading-[30px] [field-sizing:content] placeholder:text-faint"
        value={draft.title}
        // It can be several lines high, but it is one line of text.
        onChange={(e) => change({ title: e.target.value.replaceAll("\n", " ") })}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      {shown.title && (
        <p id="draft-title" className="text-now">
          {shown.title}
        </p>
      )}
      {isNew ? (
        <DraftHosts value={draft.category} onChange={(category) => change({ category })} />
      ) : (
        host && (
          <>
            <p className="flex h-[30px] items-center gap-[7px] pt-1.5 font-semibold">
              <HostName {...host} />
            </p>
            <CategoryChoice
              value={draft.category?.id ?? Number(event.category_id)}
              onChange={(category) => change({ category })}
            />
          </>
        )
      )}
      {!draft.find && (
        <DraftCohost
          value={draft.cohost}
          hostId={host?.id}
          onChange={(cohost) => change({ cohost })}
        />
      )}
      {event?.day && (
        <p className="mt-2 text-muted">You're editing {formatLongDay(fromKey(event.day))}.</p>
      )}
      {event && source && (
        <p className="mt-2 text-muted">
          {`This event comes from ${source}. If you edit its details here, it will stop updating from ${source}.`}
        </p>
      )}

      <div className="mt-4 grid gap-[11px]">
        <DraftWhen draft={draft} eventId={event?.id} error={shown.when} onChange={change} />
        {freeTimes && block && (
          <DraftFollowers times={freeTimes} start={block.start} end={block.end} />
        )}
        <PlaceField
          value={draft.location}
          error={shown.location}
          onChange={(location) => change({ location })}
        />
        {draft.find ? (
          <Fact icon="people">
            <b className="font-semibold text-ink">Only people with the link</b>
          </Fact>
        ) : (
          <DraftWho
            draft={draft}
            first={first}
            isNew={isNew}
            errors={{ spots: shown.spots, closes: shown.closes, link: shown.link }}
            onChange={change}
          />
        )}
      </div>

      <DraftOptions draft={draft} first={first} errors={shown} onChange={change} />
      <div className="mt-1.5 flex">
        <Button
          variant="primary"
          size="lg"
          type="submit"
          className={MAIN}
          disabled={status === "saving"}
        >
          {draft.find ? "Create link" : isNew ? "Publish" : "Save"}
        </Button>
      </div>
      {draft.find && (
        <p className="mt-2 text-faint">
          People with the link can see your name and when you're free, but not your classes.
        </p>
      )}
      {isNew && !host && !draft.find && (
        <p className="mt-2 text-faint">
          {draft.isListed ? "Anyone" : "Anyone with the link"} can see this event and your name.
        </p>
      )}
      {typeof status === "object" && (
        <p role="alert" className="mt-2 text-now">
          {status.problem}
        </p>
      )}
      {event && <CancelEvent event={event} />}
      {event && isAsking && (
        <SaveDates
          draft={draft}
          first={first}
          event={event}
          onSave={(message, dates) => void save(message, dates)}
          onClose={() => setIsAsking(false)}
        />
      )}
    </form>
  );
}

/** An event being written: its poster as it will be, and beside it its place in the week. */
export default function DraftPanel() {
  const { writing } = useDraft();
  if (!writing) return null;
  const { id, day } = writing.event ?? {};
  return <DraftForm key={id ? `${id}/${day}` : "new"} {...writing} />;
}
