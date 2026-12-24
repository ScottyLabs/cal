import type { AxiosError } from "axios";
import { api, apiGet } from "./api";

/** Someone who asks to run a host. Without an `org_id` it is a club that is not here yet. */
export interface Claim {
  id: number;
  org_id: number | null;
  host: string;
  name: string | null;
  email: string;
  note: string;
}

/** Why the API refused, with the host that already has the name. */
export interface Refusal {
  error: string;
  org?: { id: number; name: string; type: string | null };
}

type NewClaim = { note: string } & ({ org_id: number } | { name: string; kind: "club" });

export const getClaims = () => apiGet<Claim[]>("/claims/");

export const sendClaim = (claim: NewClaim) => api.post("/claims/", claim);

export const decideClaim = (id: number, approve: boolean) => api.post(`/claims/${id}`, { approve });

/** What to say when sending or deciding a claim fails. */
export function refusal(error: unknown, otherwise: string): Refusal {
  const { response } = error as AxiosError<Refusal>;
  return response?.status === 409 ? response.data : { error: otherwise };
}
