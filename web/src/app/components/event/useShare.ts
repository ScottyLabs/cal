import { useToast } from "~/context/ToastContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { pathOf } from "../../utils/open";
import type { Session } from "../../utils/session";

/** Sends the link of an event: with what the phone has for that, or by copying it. */
export function useShare({ event_id: id, key, day, title, repeats }: Session) {
  // What happens once keeps its link when it moves to another day.
  return useShareLink(title, pathOf({ kind: "event", id, key, day: repeats ? day : undefined })!);
}

export function useShareLink(title: string, path: string) {
  const toast = useToast();
  const isSheet = useIsMobile() && "share" in navigator;

  const share = async () => {
    const url = new URL(path, window.location.origin).href;
    if (isSheet) {
      // It also fails when the person closes the sheet.
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({ message: "Link copied" });
    } catch (error) {
      console.error("Failed to copy the link", error);
      toast({ message: `Couldn't copy the link: ${url}` });
    }
  };
  return { label: isSheet ? "Share" : "Copy link", share: () => void share() };
}
