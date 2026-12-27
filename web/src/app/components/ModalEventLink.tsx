"use client";

import { type FormEvent, useEffect, useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { linkProblem } from "../utils/api/api";
import { getImport, linkCalendar, previewCalendar } from "../utils/api/linkedCalendars";
import { feedUrl } from "../utils/calendarLink";
import type { CalendarPreview, CategoryOrg } from "../utils/types";
import HostFields, { defaultCategory } from "./HostFields";
import Modal from "./Modal";
import Button from "./ui/Button";
import Field, { inputClass } from "./ui/Field";

type Props = {
  categories: CategoryOrg[];
  selectedCategory?: CategoryOrg;
  /** Its website can be linked too. */
  isCourse?: boolean;
  onClose: () => void;
};

type Step =
  | { name: "link"; error?: string }
  | { name: "checking" }
  | { name: "found"; found: CalendarPreview; error?: string }
  | { name: "importing"; found: CalendarPreview; sourceId?: number }
  | { name: "done"; events: number };

const count = (events: number) => `${events} ${events === 1 ? "event" : "events"}`;

/** Copies the events of a public calendar: paste a link, see what is in it, import. */
export default function ModalEventLink({ categories, selectedCategory, isCourse, onClose }: Props) {
  const [category, setCategory] = useState(selectedCategory ?? defaultCategory(categories));
  const [link, setLink] = useState("");
  const [step, setStep] = useState<Step>({ name: "link" });
  const [showErrors, setShowErrors] = useState(false);
  const { refresh } = useCalendar();

  const calendar = () => ({ url: feedUrl(link), category_id: category!.id });

  const look = async (e: FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (!category || !link.trim()) return;
    setStep({ name: "checking" });
    try {
      const found = await previewCalendar(Number(category.org_id), calendar());
      setStep(
        found.events
          ? { name: "found", found }
          : { name: "link", error: "This calendar has no recent or upcoming events." },
      );
    } catch (err) {
      console.error("Failed to read the calendar:", err);
      setStep({
        name: "link",
        error: linkProblem(err) ?? "Couldn't load this calendar. Try again.",
      });
    }
  };

  const start = async (found: CalendarPreview) => {
    setStep({ name: "importing", found });
    try {
      const { id } = await linkCalendar(Number(category!.org_id), {
        ...calendar(),
        reading: found.reading,
      });
      setStep({ name: "importing", found, sourceId: id });
    } catch (err) {
      console.error("Failed to start the import:", err);
      setStep({ name: "found", found, error: "Couldn't import events. Try again." });
    }
  };

  useEffect(() => {
    if (step.name !== "importing" || !step.sourceId) return;
    const { found, sourceId } = step;
    const timer = setInterval(() => {
      getImport(Number(category!.org_id), sourceId)
        .then(({ status, events }) => {
          if (status === "ok") {
            setStep({ name: "done", events });
            refresh();
          }
          if (status === "error") {
            setStep({ name: "found", found, error: "Import failed. No events were added." });
          }
        })
        // The import goes on without us, so ask again.
        .catch((err) => console.error("Failed to check the import:", err));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, category, refresh]);

  const isOnly = categories.filter(({ org_id }) => org_id === category?.org_id).length === 1;
  const place =
    category && [category.organization_name, ...(isOnly ? [] : [category.name])].join(", ");
  const enteringLink = step.name === "link" || step.name === "checking";
  const linkError =
    step.name === "link" && showErrors
      ? (step.error ?? (link.trim() ? undefined : "Enter a calendar link."))
      : undefined;

  const footer = enteringLink ? (
    <>
      <Button onClick={onClose}>Cancel</Button>
      <Button
        variant="primary"
        type="submit"
        form="import-form"
        disabled={step.name === "checking"}
      >
        {step.name === "checking" ? "Loading..." : "Find events"}
      </Button>
    </>
  ) : step.name === "done" ? (
    <Button variant="primary" onClick={onClose}>
      Done
    </Button>
  ) : (
    <>
      <Button disabled={step.name === "importing"} onClick={() => setStep({ name: "link" })}>
        Back
      </Button>
      <Button
        variant="primary"
        disabled={step.name === "importing"}
        onClick={() => void start(step.found)}
      >
        {step.name === "importing" ? "Importing..." : `Import ${count(step.found.events)}`}
      </Button>
    </>
  );

  return (
    <Modal show onClose={onClose} title="Link a calendar" footer={footer}>
      {enteringLink ? (
        <form
          id="import-form"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => void look(e)}
        >
          <p className="text-muted">
            {isCourse
              ? "Import office hours from your course website, or events from a public calendar. Changes sync every few hours."
              : "Import events from a public calendar. Changes sync every few hours."}
          </p>
          <Field
            label={isCourse ? "Website or calendar link" : "Calendar link"}
            error={linkError}
            hint={
              isCourse
                ? "Use the page that lists your office hours."
                : "In your Google Calendar settings, turn on Make available to public, then copy the calendar link."
            }
          >
            {(control) => (
              <input
                {...control}
                data-autofocus
                type="url"
                className={inputClass}
                placeholder={
                  isCourse ? "https://www.cs.cmu.edu/~..." : "https://calendar.google.com/..."
                }
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setShowErrors(false);
                }}
              />
            )}
          </Field>
          <HostFields
            categories={categories}
            value={category}
            onChange={setCategory}
            error={showErrors && !category ? "Select a host." : undefined}
          />
        </form>
      ) : (
        <div role="status" className="flex flex-col gap-1">
          {step.name === "done" ? (
            <p>
              {count(step.events)} added to {place}.
            </p>
          ) : (
            <>
              <p className="text-15 font-semibold">{step.found.name || "Your calendar"}</p>
              {step.found.lines.length > 0 && (
                <ul className="mb-1">
                  {step.found.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              <p>
                {count(step.found.events)}
                {step.found.lines.length === 0 &&
                  step.found.titles.length > 0 &&
                  `: ${step.found.titles.join(", ")}`}
                {step.found.lines.length === 0 &&
                  step.found.events > step.found.titles.length &&
                  "..."}
              </p>
              {step.found.too_old > 0 && (
                <p className="text-muted">
                  {count(step.found.too_old)} older than a year will be skipped.
                </p>
              )}
              {step.found.unreadable > 0 && (
                <p className="text-muted">{count(step.found.unreadable)} can't be imported.</p>
              )}
              <p className="text-muted">Adding to {place}</p>
              {step.name === "importing" && (
                <p className="text-muted">You can close this window. The import will continue.</p>
              )}
              {step.name === "found" && step.error && (
                <p role="alert" className="mt-2 text-now">
                  {step.error}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
