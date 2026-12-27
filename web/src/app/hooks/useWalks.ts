import { useEffect, useState } from "react";
import { fetchWalks } from "../utils/api/places";
import { once } from "../utils/helpers";
import type { Walks } from "../utils/walk";

const loadWalks = once(fetchWalks);

const NONE: Walks = {};

/** How far it is between buildings, for someone who has somewhere to walk from. Nothing until that is known. When it fails, nothing is far. */
export function useWalks(isNeeded: boolean) {
  const [walks, setWalks] = useState<Walks>();
  useEffect(() => {
    if (!isNeeded) return;
    let isGone = false;
    loadWalks()
      .then((loaded) => !isGone && setWalks(loaded))
      .catch((error) => {
        console.error("Failed to load the walks", error);
        if (!isGone) setWalks(NONE);
      });
    return () => {
      isGone = true;
    };
  }, [isNeeded]);
  return walks;
}
