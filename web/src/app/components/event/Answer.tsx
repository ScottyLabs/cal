import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useOrgColors";
import { shortName } from "../../utils/api/organizations";
import { hostStyle } from "../../utils/orgColors";
import { belongsTo, type Session } from "../../utils/session";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

export const MAIN = "flex-1 !font-[650] max-md:!text-[15px]";
export const BESIDE = "!px-[15px] !text-[13px] max-md:!text-[15px]";

/** Going to this date, or to all of them. Where there is a guest list, what the host will see is said first. */
export default function Answer({ session }: { session: Session }) {
  const { go } = useCalendar();
  const color = useHostColor()(belongsTo(session));
  const { going, every, repeats, guest_list: hasGuestList } = session;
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
          {going ? "Going" : hasGuestList ? "Sign up" : "Go"}
        </Button>
        {repeats && (
          <Button
            variant="outline"
            size="lg"
            className={`${BESIDE} aria-pressed:bg-fill-strong aria-pressed:shadow-none`}
            aria-pressed={every}
            onClick={() => void go({ session, going: !every, every: true, ...told })}
          >
            {repeats === "weekly" ? "Every week" : "Every time"}
          </Button>
        )}
      </div>
      {hasGuestList && !going && (
        <p className="mt-2 text-faint">
          {shortName(session.host)} will see your name and email. Other students only see how many
          are going.
        </p>
      )}
    </>
  );
}
