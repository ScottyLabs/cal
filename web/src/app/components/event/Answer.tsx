import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useHostColor";
import { shortName } from "../../utils/api/organizations";
import { hostStyle } from "../../utils/orgColors";
import { belongsTo, type Session } from "../../utils/session";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

export const MAIN = "flex-1 max-md:!text-15";
export const BESIDE = "!px-[15px] !text-13 max-md:!text-15";

/** Going to this date, or to all of them. Where there is a guest list, what the host will see is said first. */
export default function Answer({ session }: { session: Session }) {
  const { go } = useCalendar();
  const { isSignedIn } = useAuth();
  const color = useHostColor()(belongsTo(session));
  const { going, every, repeats, guest_list: hasGuestList } = session;
  const answer = hasGuestList ? "Sign up" : "Go";
  const told = hasGuestList && ({ guest_list: true } as const);

  return (
    <>
      <div className="mt-[18px] flex gap-2">
        <Button
          variant={going ? "host" : "primary"}
          size="lg"
          className={MAIN}
          style={hostStyle(color)}
          aria-pressed={going}
          onClick={() => void go({ session, going: !going, ...told })}
        >
          {going && <Icon name="check" />}
          {going ? "Going" : isSignedIn ? answer : `Sign in to ${answer.toLowerCase()}`}
        </Button>
        {repeats && isSignedIn && (
          <Button
            variant="outline"
            size="lg"
            className={`${BESIDE} aria-pressed:bg-fill-strong aria-pressed:shadow-none`}
            aria-pressed={every}
            onClick={() => void go({ session, going: !every, every: true, ...told })}
          >
            {!every && "Go "}
            {repeats === "weekly" ? "every week" : "to all dates"}
          </Button>
        )}
      </div>
      {hasGuestList && !going && (
        <p className="mt-2 text-faint">
          {shortName(session.host)} will see your name and email. Other students only see how many
          people are going.
        </p>
      )}
    </>
  );
}
