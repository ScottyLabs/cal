import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useSecondTap } from "../../hooks/useSecondTap";
import { formatStart } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import { sizeOf } from "../../utils/poster";
import type { Session } from "../../utils/session";
import Icon from "../ui/Icon";
import { inksOf } from "./inks";
import "~/styles/door.css";

type Props = {
  session: Session;
  /** When they were checked in. */ at: string;
  onClose: () => void;
};

/** The phone of a guest who was just checked in, in the inks of the screen at the door, for a host to see from a step away. */
export default function Arrived({ session, at, onClose }: Props) {
  const { user } = useAuth();
  useSecondTap(true);
  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogPanel className="arrived" style={inksOf(session)}>
        <p className={`door-title door-${sizeOf(session.title)}`}>{session.title}</p>
        <Icon name="check" strokeWidth={2.6} />
        <div>
          <DialogTitle>{user?.name}</DialogTitle>
          <p>Checked in at {formatStart(onCampus(at))}</p>
        </div>
        <button type="button" onClick={onClose}>
          View event
        </button>
      </DialogPanel>
    </Dialog>
  );
}
