"use client";

import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useToast } from "~/context/ToastContext";
import ClaimDialog from "./ClaimDialog";
import Button from "./ui/Button";

/** Beside the search for clubs. `term` is what the person looked for. */
export default function AddClub({ term, className }: { term?: string; className?: string }) {
  const { isSignedIn } = useAuth();
  const toast = useToast();
  const [isAdding, setIsAdding] = useState(false);

  if (!isSignedIn) return null;
  return (
    <>
      <Button variant="quiet" size="sm" className={className} onClick={() => setIsAdding(true)}>
        Add a club
      </Button>
      {isAdding && (
        <ClaimDialog
          suggestion={term}
          onSent={(name) => toast({ message: `Request sent. We'll review ${name} soon.` })}
          onClose={() => setIsAdding(false)}
        />
      )}
    </>
  );
}
