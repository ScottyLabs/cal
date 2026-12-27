"use client";

import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useToast } from "~/context/ToastContext";
import ClaimDialog from "./ClaimDialog";
import Button from "./ui/Button";
import Icon from "./ui/Icon";

/** Beside the search for clubs. `term` is what the person looked for. */
export default function AddClub({ term }: { term?: string }) {
  const { isSignedIn } = useAuth();
  const toast = useToast();
  const [isAdding, setIsAdding] = useState(false);

  if (!isSignedIn) return null;
  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        aria-label="Add a club"
        className="max-md:w-10 max-md:px-0"
        onClick={() => setIsAdding(true)}
      >
        <span className="max-md:hidden">Add a club</span>
        <Icon name="plus" size={19} className="md:hidden" />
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
