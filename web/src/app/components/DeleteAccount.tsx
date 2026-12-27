import { useAuth } from "~/context/AuthContext";
import { deleteAccount } from "../utils/api/users";
import { statusOf } from "../utils/api/api";
import FormModal from "./FormModal";

const FAILED: Record<number, string> = {
  409: "Google Calendar is syncing. Try again in a minute.",
  502: "Couldn't remove the calendar from Google. Try again, or disconnect Google Calendar first.",
};

/** What goes with it, and what of it can stay in Google. */
export default function DeleteAccount({
  hasGoogle,
  onClose,
}: {
  /** Google Calendar is connected, so that we can remove our calendar there. */
  hasGoogle: boolean;
  onClose: () => void;
}) {
  const { dbUser, signOut } = useAuth();
  let google = "";
  if (hasGoogle) google = "The CMU Cal calendar in your Google account will be removed too.";
  else if (dbUser?.calendar_id) {
    google =
      "The CMU Cal calendar in your Google account will stay, because it isn't connected. You can delete it in Google Calendar.";
  }
  return (
    <FormModal
      title="Delete your account?"
      submit="Delete account"
      danger
      onFail={(error) => FAILED[statusOf(error) ?? 0] ?? "Couldn't delete your account. Try again."}
      onClose={onClose}
      onSubmit={async () => {
        await deleteAccount();
        await signOut();
      }}
    >
      <p>
        This deletes your schedules, the events you host and everything else CMU Cal stores about
        you. Anyone going to your events will see them as canceled.
      </p>
      {google && <p>{google}</p>}
      <p>This can't be undone.</p>
    </FormModal>
  );
}
