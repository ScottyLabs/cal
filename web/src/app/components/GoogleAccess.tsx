import { useSubscribe } from "./frame/Account";
import { textLink } from "./ui/links";

/** What CMU Cal does in a Google account, which has to be that of the university, and the way for every other calendar. `onLeave` closes the dialog that this is in. */
export default function GoogleAccess({ onLeave }: { onLeave?: () => void }) {
  const subscribe = useSubscribe();
  return (
    <>
      <p className="mb-4">Use your Andrew Google account.</p>
      <dl className="space-y-4">
        <div>
          <dt className="font-semibold">Sync to Google Calendar</dt>
          <dd className="mt-0.5 text-muted">
            Adds the classes and events you're going to as a new calendar, CMU Cal. Your other
            calendars won't change.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Show your Google events</dt>
          <dd className="mt-0.5 text-muted">
            Choose which of your calendars to show in CMU Cal. Only you can see their events, and we
            never store them.{" "}
            <a href="/privacy" target="_blank" className={textLink}>
              Privacy
            </a>
          </dd>
        </div>
      </dl>
      <p className="mt-6 border-t border-line pt-4 text-muted">
        Using a personal Gmail, Apple Calendar or Outlook?{" "}
        <button
          type="button"
          className={textLink}
          onClick={() => {
            onLeave?.();
            subscribe();
          }}
        >
          Add to another calendar
        </button>
      </p>
    </>
  );
}
