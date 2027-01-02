import { type ReactNode, useEffect, useRef, useState } from "react";
import Modal from "../components/Modal";
import Button from "../components/ui/Button";
import { askBefore } from "../utils/leaving";

type Options = {
  title: string;
  /** Whether the address is still that of the page or panel in which something is written. */
  isHere: () => boolean;
  /** Forgets what was written. */
  onDiscard: () => void;
};

/** Asks before something that is not saved is lost: by a link, by closing or opening something, by Back, or with the tab. Gives the dialog for that. */
export function useUnsavedGuard(isUnsaved: boolean, options: Options): ReactNode {
  const [asking, setAsking] = useState<{ go: () => void }>();
  const { title, onDiscard } = options;
  const isHere = useRef(options.isHere);
  isHere.current = options.isHere;

  useEffect(() => {
    if (!isUnsaved) return;
    const ask = (go: () => void) => setAsking({ go });
    const stopAsking = askBefore(ask);

    // Links to other pages do not go through `leave`.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      const isElsewhere =
        !link || link.target || link.origin !== window.location.origin || e.metaKey || e.ctrlKey;
      if (isElsewhere || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      ask(() => link.click());
    };
    // The browser has gone back already, so return before Next hears of it and draws the other page.
    const onBack = (e: PopStateEvent) => {
      if (isHere.current()) return;
      e.stopImmediatePropagation();
      window.history.forward();
      ask(() => window.history.back());
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onBack, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      stopAsking();
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onBack, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [isUnsaved]);

  const close = () => setAsking(undefined);
  return (
    <Modal
      isAboutLeaving
      show={!!asking}
      onClose={close}
      title={title}
      footer={
        <>
          <Button autoFocus onClick={close}>
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              close();
              onDiscard();
              // Once nothing listens any more.
              setTimeout(asking!.go);
            }}
          >
            Discard
          </Button>
        </>
      }
    >
      <p className="text-muted">Your changes won't be saved.</p>
    </Modal>
  );
}
