import { useState } from "react";
import { updateOrganization } from "../../utils/api/organizations";
import { linkOf } from "../../utils/links";
import { quietLink } from "../ui/links";
import FormModal from "../FormModal";
import Part from "../ui/Part";
import Field, { inputClass } from "../ui/Field";
import { failure, Rejected } from "./failure";
import type { ManageProps } from "./ManagePanel";

const LONGEST = 2000;

/** What the page of a club says about it. */
export default function AboutClub({ host, onChange }: ManageProps) {
  const [isEditing, setIsEditing] = useState(false);
  // What is not saved stays when the dialog is closed.
  const [written, setWritten] = useState<Written>({});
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
        <p className="truncate text-muted">{website.replaceAll(/^https?:\/\/(www\.)?|\/$/g, "")}</p>
      )}
      {isEditing && (
        <EditAbout
          host={host}
          written={written}
          onWrite={setWritten}
          onChange={onChange}
          onClose={() => setIsEditing(false)}
        />
      )}
    </Part>
  );
}

type Written = { description?: string; website?: string };
type EditProps = Pick<ManageProps, "host" | "onChange"> & {
  written: Written;
  onWrite: (written: Written) => void;
  onClose: () => void;
};

function EditAbout({ host, written, onWrite, onChange, onClose }: EditProps) {
  const { description = host.description ?? "", website = host.website ?? "" } = written;
  return (
    <FormModal
      title="Edit description"
      submit="Save"
      onFail={failure("Couldn't save your changes. Try again.")}
      onClose={onClose}
      onSubmit={async () => {
        const link = website.trim() && linkOf(website);
        if (link === undefined)
          throw new Rejected("Enter a link to your website, or leave it out.");
        await updateOrganization(host.org_id, { description: description.trim(), website: link });
        onWrite({});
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
            onChange={(e) => onWrite({ ...written, description: e.target.value })}
          />
        )}
      </Field>
      <Field label="Website">
        {(control) => (
          <input
            {...control}
            type="url"
            className={inputClass}
            placeholder="https://"
            value={website}
            onChange={(e) => onWrite({ ...written, website: e.target.value })}
          />
        )}
      </Field>
    </FormModal>
  );
}
