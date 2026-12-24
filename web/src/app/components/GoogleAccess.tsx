/** What CMU Cal does in a Google account. */
export default function GoogleAccess() {
  return (
    <dl className="space-y-4">
      <div>
        <dt className="font-semibold">What it writes</dt>
        <dd className="mt-0.5 text-muted">
          What you go to is copied to a new calendar named CMUCal and kept up to date there. Your
          other calendars are never changed.
        </dd>
      </div>
      <div>
        <dt className="font-semibold">What it reads</dt>
        <dd className="mt-0.5 text-muted">
          Events in the calendars you choose, to show them next to your classes. Only you see them,
          and they are not saved.
        </dd>
      </div>
    </dl>
  );
}
