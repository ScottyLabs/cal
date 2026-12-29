import { api, ApiError, apiGet, tooOften } from "./api";

/** Someone who asks to run a host. Without an `org_id` it is a club that is not here yet. */
export interface Claim {
  id: number;
  org_id: number | null;
  host: string;
  name: string | null;
  email: string;
  note: string;
  sent: string;
}

/** Why the API refused, with the host that already has the name. */
interface Refusal {
  error: string;
  org?: { id: number; name: string; type: string | null };
}

type NewClaim = { note: string } & ({ org_id: number } | { name: string; kind: "club" });

export const getClaims = () => apiGet<Claim[]>("/claims");

export const sendClaim = (claim: NewClaim) => api.post("/claims", claim);

export const decideClaim = (id: number, approve: boolean) => api.post(`/claims/${id}`, { approve });

/** What to say when sending or deciding a claim fails. */
export function refusal(error: unknown, otherwise: string): Refusal {
  return error instanceof ApiError && error.status === 409
    ? (error.answer as Refusal)
    : { error: tooOften(error) ?? otherwise };
}
