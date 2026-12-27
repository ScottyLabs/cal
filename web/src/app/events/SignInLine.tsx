import { textLink } from "@components/ui/links";
import { useAuth } from "~/context/AuthContext";

/** What signing in adds to all that is on. */
export default function SignInLine({ className }: { className: string }) {
  const { signIn } = useAuth();
  return (
    <p className={`text-muted ${className}`}>
      <button type="button" className={textLink} onClick={() => signIn()}>
        Sign in
      </button>{" "}
      to see which events fit your schedule.
    </p>
  );
}
