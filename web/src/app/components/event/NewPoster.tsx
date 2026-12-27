/** An empty poster, where the next event goes. */
export default function NewPoster({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="New event"
      className="group block w-full rounded text-left"
      onClick={onClick}
    >
      <span className="poster bg-surface text-ink shadow-outline transition-colors group-hover:bg-fill">
        <span className="poster-date !text-20">
          New
          <span className="block">event</span>
        </span>
      </span>
    </button>
  );
}
