"use client";

import { changed } from "../../data/store";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useToast } from "~/context/ToastContext";
import { useKeyboard } from "../../hooks/useKeyboard";
import type { EventType } from "../../types/EventType";
import { ApiError, tooOften } from "../../utils/api/api";
import { createEvent, savePicture, updateEvent } from "../../utils/api/events";
import { createPlan } from "../../utils/api/plans";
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
import { placeOf } from "../../utils/places";
import PlaceField from "../place/PlaceField";
import Button from "../ui/Button";
import DraftAbout from "./DraftAbout";
import { saveCohost } from "./DraftCohost";
import DraftHosts, { useLogo } from "./DraftHosts";
import DraftLine, { type LineState } from "./DraftLine";
import DraftPoster from "./DraftPoster";
import DraftRepeat from "./DraftRepeat";
import DraftWhen from "./DraftWhen";
import DraftWho from "./DraftWho";
import Fact from "../ui/Fact";
import PanelBody, { PanelFooter } from "../ui/PanelBody";
import PosterMark from "./PosterMark";
import SaveDates, { hasToAsk } from "./SaveDates";
import { titleSize } from "./titleSize";

const TAKEN = "This event already has a date on that day. Choose another day.";
const EXISTS = "An event with this name, time and location already exists.";

/** The API says no to these for a reason that the person can do something about. */
const REASONS: Record<number, string> = {
  409: "You can't add sign-ups once people are going. Choose another option to save.",
};

type Host = { id: number; name: string };

/** A person who hosts has no mark. */
function hostOf(draft: Draft, event?: EventType): Host | undefined {
  if (draft.category) {
    return { id: Number(draft.category.org_id), name: draft.category.organization_name };
  }
  if (draft.category !== null && event?.org && event.org_type !== "PERSON") {
    return { id: Number(event.org_id), name: event.org };
  }
}

/** The lines of the form, with what can be wrong in each. */
const LINES = {
  when: ["when"],
  where: ["location"],
  who: ["spots", "closes", "questions", "link"],
  repeats: ["repeat"],
  about: ["description"],
} satisfies Record<string, (keyof ReturnType<typeof check>)[]>;
type Line = keyof typeof LINES;

/** Said above the button that publishes it. */
function whoSees({ find, isListed }: Draft, isPerson: boolean) {
  if (find) {
    return "People with the link can see your name and when you're free, but not your classes.";
  }
  const what = `this event${isPerson ? " and your name" : ""}`;
  return isListed ? `Anyone can see ${what}.` : `Only people with the link can see ${what}.`;
}

/** Who has it from now on, so that the host knows whether there is still something to do. */
function published({ isListed }: Draft, followers = 0) {
  if (!isListed) return "Published. Share the link with your guests.";
  if (followers === 0) return "Published. People can find it under Events.";
  return `Published. ${followers} follower${followers === 1 ? " sees" : "s see"} it on their calendar.`;
}

type FormProps = { draft: Draft; first: Draft; event?: EventType };

function DraftForm({ draft, first, event }: FormProps) {
  const { change, done } = useDraft();
  const { refresh, goTo } = useCalendar();
  const toast = useToast();
  const router = useRouter();
  const formId = useId();
  const keyboard = useKeyboard();
  const form = useRef<HTMLFormElement>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [status, setStatus] = useState<"writing" | "saving" | { problem: string }>("writing");

  const isNew = !event;
  const source = event && sourceOf(event);
  const host = hostOf(draft, event);
  const logo = useLogo(host?.id ?? 0);
  const errors = check(draft, first, isNew);
  const shown: Partial<typeof errors> = showErrors ? errors : {};

  // One at a time, and with it those where something is wrong. These stay open once it is put right.
  const [opened, setOpened] = useState<Line[]>(first.find ? ["when"] : []);
  const isWrong = (line: Line) => LINES[line].some((name) => shown[name]);
  const wrong = (Object.keys(LINES) as Line[]).filter(isWrong);
  if (wrong.some((line) => !opened.includes(line))) {
    setOpened([...new Set([...opened, ...wrong])]);
  }
  const lineOf = (line: Line): LineState => ({
    isOpen: opened.includes(line),
    hasError: isWrong(line),
    onToggle: (isOpen) => setOpened(isOpen ? [line] : []),
  });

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

  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);
  /** Goes to what was made of it, unless the person left meanwhile. */
  const finish = (path: string) => {
    if (isGone.current) return;
    done();
    // Back would lead to a form with nothing in it.
    router.replace(path);
  };

  const save = async (message: string, dates?: Dates) => {
    setIsAsking(false);
    setStatus("saving");
    try {
      if (draft.find) {
        const { token } = await createPlan(toPlan(draft));
        void changed("me/plans");
        return finish(planPath(token));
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
          let what = "Event saved, but we couldn't remove the co-host.";
          if (cohost) what = `Event saved, but we couldn't invite ${cohost.name}.`;
          toast({ message: `${what} ${tooOften(error) ?? "Edit the event to try again."}` });
        });
      }
      if (isNew) toast({ message: published(draft, "followers" in saved ? saved.followers : 0) });
      refresh();
      finish(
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
      let reason = tooOften(error) ?? REASONS[code];
      if (answer?.error?.includes("already exists")) reason = EXISTS;
      if (answer?.error?.includes("already on that day")) reason = TAKEN;
      const what = draft.find ? "create the link" : `${isNew ? "publish" : "save"} the event`;
      setStatus({ problem: reason ?? `Couldn't ${what}. Try again.` });
    }
  };

  // Until it has a time, its poster keeps the one that it began with.
  const poster = posterOf(
    (draft.find ? !errors.when : isTimed(draft))
      ? draft
      : { ...first, title: draft.title, poster: draft.poster, picture: draft.picture },
  );
  const location = draft.location.trim();
  const { detail } = placeOf(location);

  const problem = typeof status === "object" && status.problem;
  const footer = (
    <PanelFooter
      note={
        problem ? (
          <span role="alert" className="text-now">
            {problem}
          </span>
        ) : (
          <span className="text-muted">{whoSees(draft, !host)}</span>
        )
      }
    >
      <Button
        variant="primary"
        size="lg"
        type="submit"
        form={formId}
        className="flex-1"
        disabled={status === "saving"}
      >
        {draft.find ? "Create link" : isNew ? "Publish" : "Save"}
      </Button>
    </PanelFooter>
  );

  return (
    <div className="h-full" style={{ paddingBottom: keyboard }}>
      <PanelBody footer={footer}>
        <form
          id={formId}
          ref={form}
          noValidate
          // What is typed now would not be saved.
          inert={status === "saving"}
          className="pt-[3px]"
          onSubmit={submit}
        >
          <DraftPoster
            draft={draft}
            poster={poster}
            isNew={isNew}
            mark={host && <PosterMark {...host} logo={logo} />}
          >
            <textarea
              rows={1}
              aria-label="Event name"
              aria-invalid={shown.title ? true : undefined}
              aria-describedby={shown.title && "draft-title"}
              placeholder="Event name"
              autoFocus={isNew}
              autoComplete="off"
              // Clear of the button that closes the panel.
              className={`title block w-[calc(100%-24px)] max-md:w-[calc(100%-36px)] resize-none rounded bg-transparent [field-sizing:content] placeholder:text-faint ${titleSize(draft.title)}`}
              value={draft.title}
              // It can be several lines high, but it is one line of text.
              onChange={(e) => change({ title: e.target.value.replaceAll("\n", " ") })}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            />
            {shown.title && (
              <p id="draft-title" className="mt-1 text-now">
                {shown.title}
              </p>
            )}
            <DraftHosts draft={draft} event={event} host={host} onChange={change} />
          </DraftPoster>
          {source && (
            <p className="mt-3 text-muted">
              {`This event comes from ${source}. If you edit its details here, it will stop updating from there, and stay here if it's removed there.`}
            </p>
          )}

          <div className="mt-5 grid gap-[15px]">
            <DraftWhen
              draft={draft}
              first={first}
              eventId={event?.id}
              isOneDate={!!event?.day}
              error={shown.when}
              line={lineOf("when")}
              onChange={change}
            />
            <DraftLine
              {...lineOf("where")}
              icon="pin"
              label="Location"
              text={location && lineOf("where").isOpen ? "Location" : location || "Add a location"}
              isSet={!!location}
              notes={!lineOf("where").isOpen && detail && <p>{detail}</p>}
            >
              <PlaceField
                value={draft.location}
                error={shown.location}
                onChange={(location) => change({ location })}
                onDone={() => setOpened([])}
              />
            </DraftLine>
            {draft.find ? (
              <Fact icon="people" title="Only people with the link" />
            ) : (
              <DraftWho
                draft={draft}
                first={first}
                isNew={isNew}
                going={event?.tells?.later}
                errors={shown}
                line={lineOf("who")}
                onChange={change}
              />
            )}
            <DraftRepeat
              draft={draft}
              first={first}
              error={shown.repeat}
              line={lineOf("repeats")}
              onChange={change}
            />
            <DraftAbout
              draft={draft}
              error={shown.description}
              line={lineOf("about")}
              onChange={change}
            />
          </div>
        </form>
        {event && isAsking && (
          <SaveDates
            draft={draft}
            first={first}
            event={event}
            onSave={(message, dates) => void save(message, dates)}
            onClose={() => setIsAsking(false)}
          />
        )}
      </PanelBody>
    </div>
  );
}

/** An event being written: its poster as it will be, and beside it its place in the week. */
export default function DraftPanel() {
  const { writing } = useDraft();
  if (!writing) return null;
  const { id, day } = writing.event ?? {};
  return <DraftForm key={id ? `${id}/${day}` : writing.number} {...writing} />;
}
