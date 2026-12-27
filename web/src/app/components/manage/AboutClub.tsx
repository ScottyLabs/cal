import { useState } from "react";
import { updateOrganization } from "../../utils/api/organizations";
import { quietLink } from "../ui/links";
import FormModal from "../FormModal";
import Part from "../ui/Part";
import Field, { inputClass } from "../ui/Field";
import { failure } from "./failure";
import type { ManageProps } from "./ManagePanel";

const LONGEST = 2000;

/** What the page of a club says about it. */
export default function AboutClub({ host, onChange }: ManageProps) {
  const [isEditing, setIsEditing] = useState(false);
  const { description, website } = host;
  return (
    <Part
      title="About"
      note={
        <button
          type="button"
          aria-label="Edit description"
          className={quietLink}
          onClick={() => setIsEditing(true)}
        >
          Edit
        </button>
      }
    >
      <p className="line-clamp-3 whitespace-pre-line break-words text-muted">
        {description ?? "Say what your club does and who can join."}
      </p>
      {website && (
        <p className="truncate text-muted">{website.replace(/^https?:\/\/(www\.)?/, "")}</p>
      )}
      {isEditing && (
        <EditAbout host={host} onChange={onChange} onClose={() => setIsEditing(false)} />
      )}
    </Part>
  );
}

function EditAbout({
  host,
  onChange,
  onClose,
}: Pick<ManageProps, "host" | "onChange"> & { onClose: () => void }) {
  const [description, setDescription] = useState(host.description ?? "");
  const [website, setWebsite] = useState(host.website ?? "");
  const isLink = !website.trim() || /^https?:\/\/\S+$/.test(website.trim());
  return (
    <FormModal
      title="Edit description"
      submit="Save"
      disabled={!isLink}
      onFail={failure("Couldn't save your changes. Try again.")}
      onClose={onClose}
      onSubmit={async () => {
        await updateOrganization(host.org_id, {
          description: description.trim(),
          website: website.trim(),
        });
        onChange();
      }}
    >
      <Field label="Description">
        {(control) => (
          <textarea
            {...control}
            autoFocus
            rows={6}
            maxLength={LONGEST}
            className={inputClass}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <Field label="Website" error={isLink ? undefined : "Enter a link that starts with https://"}>
        {(control) => (
          <input
            {...control}
            type="url"
            className={inputClass}
            placeholder="https://"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        )}
      </Field>
    </FormModal>
  );
}
