"use client";

import { useCallback, useEffect, useState } from "react";
import { getAdminCategories } from "../utils/api/users";
import type { CategoryOrg } from "../utils/types";
import Modal from "./Modal";
import ModalEventForm from "./ModalEventForm";
import ModalEventLink from "./ModalEventLink";
import Button, { buttonClass } from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";

const REQUEST_ACCESS_URL = "https://forms.gle/DaaShMuQpbYiSNLn6";

type Props = {
  /** Import a calendar from its link instead of filling in one event. */
  fromLink: boolean;
  selectedCategory?: CategoryOrg;
  onClose: () => void;
};

/** Loads where this person may post, then lets them. */
export default function ModalUploadOne({ fromLink, selectedCategory, onClose }: Props) {
  const [categories, setCategories] = useState<CategoryOrg[]>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setCategories(await getAdminCategories());
    } catch (err) {
      console.error("Failed to load categories:", err);
      setFailed(true);
    }
  }, []);

  useEffect(() => void load(), [load]);

  if (categories?.length) {
    const Form = fromLink ? ModalEventLink : ModalEventForm;
    return <Form categories={categories} selectedCategory={selectedCategory} onClose={onClose} />;
  }

  if (categories) {
    return (
      <Modal
        show
        onClose={onClose}
        title="Add event"
        footer={
          <>
            <Button onClick={onClose}>Close</Button>
            <a
              href={REQUEST_ACCESS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "primary" })}
            >
              Request access
            </a>
          </>
        }
      >
        <p className="text-sm">
          Events are added by the people who run a club or course, and your account is not linked to
          one yet. If you run one, tell us which and we will link it to you.
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      show
      onClose={onClose}
      title="Add event"
      footer={failed ? undefined : <Button onClick={onClose}>Cancel</Button>}
    >
      {failed ? (
        <LoadError onRetry={() => void load()}>Your clubs could not be loaded.</LoadError>
      ) : (
        <div role="status" aria-label="Loading your clubs" className="flex flex-col gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="py-0.5">
              <Skeleton className="mb-2 h-4 w-16" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
