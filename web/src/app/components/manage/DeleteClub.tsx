import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteOrganization } from "../../utils/api/organizations";
import FormModal from "../FormModal";
import Field, { inputClass } from "../ui/Field";
import { failure } from "./failure";
import type { ManageProps } from "./ManagePanel";

/** At the end of the panel, and only after the name is typed. */
export default function DeleteClub({ host: { org_id, name, source }, onChange }: ManageProps) {
  const [isAsking, setIsAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const router = useRouter();
  return (
    <>
      <button
        type="button"
        className="tap mt-9 rounded font-medium text-faint underline-offset-[3px] hover:text-now hover:underline"
        onClick={() => setIsAsking(true)}
      >
        Delete club
      </button>
      {isAsking && (
        <FormModal
          title={`Delete ${name}?`}
          submit="Delete club"
          danger
          disabled={typed.trim() !== name}
          onFail={failure("Couldn't delete the club. Try again.")}
          onClose={() => {
            setIsAsking(false);
            setTyped("");
          }}
          onSubmit={async () => {
            await deleteOrganization(org_id);
            router.replace("/clubs");
            onChange();
          }}
        >
          <p>
            This deletes the page, its events and its linked calendars. Anyone going will see
            upcoming events as canceled. This can't be undone.
          </p>
          {source && (
            <p>
              This club is still on {source}, so a new page will be added within a day, without its
              admins and followers.
            </p>
          )}
          <Field label={`Type ${name} to confirm`}>
            {(control) => (
              <input
                {...control}
                autoFocus
                autoComplete="off"
                className={inputClass}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            )}
          </Field>
        </FormModal>
      )}
    </>
  );
}
