import { useState } from "react";
import FormModal from "@components/FormModal";
import Button from "@components/ui/Button";
import Field, { inputClass } from "@components/ui/Field";
import { updateOrganization } from "../utils/api/organizations";
import type { SectionProps } from "./ClubManager";
import { failure } from "./failure";
import { Section } from "./parts";

const LONGEST = 2000;

/** What the page of a club says about it. */
export default function AboutSection({ org, data, reload }: SectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const isLink = !website.trim() || /^https?:\/\/\S+$/.test(website.trim());

  return (
    <Section
      title="About"
      action={
        <Button
          size="sm"
          onClick={() => {
            setDescription(data.description ?? "");
            setWebsite(data.website ?? "");
            setIsEditing(true);
          }}
        >
          Edit
        </Button>
      }
    >
      <p className="line-clamp-3 max-w-[60ch] whitespace-pre-line text-muted">
        {data.description ?? "Say what your club does and who can join."}
      </p>
      {data.website && <p className="truncate text-muted">{data.website}</p>}
      {isEditing && (
        <FormModal
          title="About your club"
          submit="Save"
          disabled={!isLink}
          onFail={failure("Couldn't save. Try again.")}
          onClose={() => setIsEditing(false)}
          onSubmit={async () => {
            await updateOrganization(org.id, {
              description: description.trim(),
              website: website.trim(),
            });
            await reload();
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
          <Field
            label="Website"
            error={isLink ? undefined : "Enter a link that starts with https://"}
          >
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
      )}
    </Section>
  );
}
