import { onlyOn } from "../../utils/dates";
import Choices from "../ui/Choices";

type Props = {
  /** The one that is open. */
  day: string;
  only: boolean;
  onChange: (only: boolean) => void;
  /** Why it has to be all of them. */
  notOnly?: string;
  /** What happens to that one, and to all of them. */
  about?: { only: string; later: string };
};

/** Whether something is for one date of an event, or for all later ones too. */
export default function WhichDates({ day, only, onChange, notOnly, about }: Props) {
  return (
    <Choices
      label="Which dates"
      choices={[
        { value: true, title: onlyOn(day), line: notOnly ?? about?.only, isDisabled: !!notOnly },
        { value: false, title: "This and all later dates", line: about?.later },
      ]}
      value={only}
      onChange={onChange}
    />
  );
}
