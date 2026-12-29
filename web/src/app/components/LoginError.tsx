import { useSearchParams } from "next/navigation";

const PARAM = "login_error";
const SIGNED_OUT = "signed_out";

const LOGIN_ERRORS: Record<string, string> = {
  access_denied: "Sign-in canceled.",
  expired: "Sign-in timed out. Try again.",
  [SIGNED_OUT]: "You were signed out. Sign in to continue.",
};

/** This page for someone whose session ended while it was open. */
export function signedOutUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set(PARAM, SIGNED_OUT);
  return url.href;
}

/** Why someone who wanted to sign in is not, or is not any more. */
export default function LoginError({ className }: { className: string }) {
  const reason = useSearchParams().get(PARAM);
  if (!reason) return null;
  return (
    <p role="alert" className={`${reason === SIGNED_OUT ? "" : "text-now"} ${className}`}>
      {LOGIN_ERRORS[reason] ?? "Sign-in failed. Try again."}
    </p>
  );
}

/** Where they were, to come back to. */
export function useReturnTo(pathname: string) {
  const params = new URLSearchParams(useSearchParams());
  params.delete(PARAM);
  const query = params.toString();
  return pathname + (query && `?${query}`);
}
