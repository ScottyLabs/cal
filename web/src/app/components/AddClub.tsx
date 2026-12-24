"use client";

import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import ClaimDialog from "./ClaimDialog";

/** The end of a search for clubs. `term` is what the person looked for. */
export default function AddClub({ term }: { term?: string }) {
  const { isSignedIn } = useAuth();
  const [isAdding, setIsAdding] = useState(false);
  const [added, setAdded] = useState("");

  if (!isSignedIn) return null;
  return (
    <div className="py-3 text-muted">
      {added ? (
        <p role="status">Request sent. We'll review {added} soon.</p>
      ) : (
        <p>
          {"Can't find your club? "}
          <button
            type="button"
            className="rounded text-ink underline decoration-line-strong underline-offset-2 hover:decoration-current max-md:py-3"
            onClick={() => setIsAdding(true)}
          >
            Add a club
          </button>
        </p>
      )}
      {isAdding && (
        <ClaimDialog suggestion={term} onSent={setAdded} onClose={() => setIsAdding(false)} />
      )}
    </div>
  );
}
