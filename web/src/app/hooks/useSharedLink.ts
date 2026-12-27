import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fromParam, pathOf } from "../utils/open";

/** Someone who is not signed in has no panel. What was open in the address that they were sent has a page of its own. */
export function useSharedLink() {
  const router = useRouter();
  const open = fromParam(useSearchParams().get("open"));
  const path = open ? pathOf(open) : undefined;
  useEffect(() => {
    if (path) router.replace(path);
  }, [path, router]);
}
