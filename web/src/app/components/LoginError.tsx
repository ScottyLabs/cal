import { useSearchParams } from "next/navigation";

const LOGIN_ERRORS: Record<string, string> = {
  access_denied: "Sign-in canceled.",
  expired: "Sign-in timed out. Try again.",
};

/** Why someone who wanted to sign in is not. */
export default function LoginError({ className }: { className: string }) {
  const reason = useSearchParams().get("login_error");
  if (!reason) return null;
  return (
    <p role="alert" className={`text-now ${className}`}>
      {LOGIN_ERRORS[reason] ?? "Sign-in failed. Try again."}
    </p>
  );
}

/** Where they were, to come back to. */
export function useReturnTo(pathname: string) {
  const params = new URLSearchParams(useSearchParams());
  params.delete("login_error");
  const query = params.toString();
  return pathname + (query && `?${query}`);
}
