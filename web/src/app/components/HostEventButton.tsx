import { useAuth } from "~/context/AuthContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { useOpen } from "../hooks/useOpen";
import { useSetup } from "../utils/setup";
import Button from "./ui/Button";
import Icon from "./ui/Icon";

/** In the bar of the calendar and of the events. It is not black while what is beside them has a main action of its own. */
export default function HostEventButton() {
  const { open, show } = useOpen();
  const { step } = useSetup();
  const { isSignedIn, signIn } = useAuth();
  const isPhone = useIsMobile();
  const host = () => (isSignedIn ? show({ kind: "draft" }) : signIn("/?open=draft"));
  if (isPhone) {
    return (
      <Button variant="quiet" size="icon" aria-label="Host an event" onClick={host}>
        <Icon name="plus" size={19} />
      </Button>
    );
  }
  return (
    <Button
      variant={open || step || !isSignedIn ? "outline" : "primary"}
      aria-label="Host an event"
      className="ml-2"
      onClick={host}
    >
      <span className="if-roomy">Host an event</span>
      <Icon name="plus" className="if-tight" />
    </Button>
  );
}
