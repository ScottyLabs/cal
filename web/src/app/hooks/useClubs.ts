import { useEffect, useState } from "react";
import { getClubDirectory } from "../utils/api/organizations";
import type { ClubListing } from "../utils/types";
import { useRemembered } from "./useRemembered";

/** Every club, active ones first. The last answer shows while a new one loads. */
export function useClubs() {
  const [clubs, setClubs] = useRemembered<ClubListing[] | null>("clubs", null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    getClubDirectory()
      .then((data) => current && setClubs(data))
      .catch((err) => {
        console.error("Failed to load clubs", err);
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [attempt, setClubs]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { clubs, failed: failed && !clubs, retry };
}
