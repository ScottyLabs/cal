import { useState } from "react";
import { TAG_OF } from "../../clubs/search";
import { changed } from "../../data/store";
import { statusOf } from "../../utils/api/api";
import { updateOrganization } from "../../utils/api/organizations";
import { linkOf } from "../../utils/links";
import { quietLink } from "../ui/links";
import Button from "../ui/Button";
import FormModal from "../FormModal";
import Part from "../ui/Part";
import Field, { inputClass } from "../ui/Field";
import { failure, Rejected } from "./failure";
import type { ManageProps } from "./ManagePanel";

const LONGEST = 2000;

/** What the page of a club says about it. Of a course that is only its website, because CMU says the rest. */
export default function AboutHost({ host, onChange }: ManageProps) {
  const [isEditing, setIsEditing] = useState(false);
  // What is not saved stays when the dialog is closed.
  const [written, setWritten] = useState<Written>({});
  const { description, website } = host;
  const isCourse = host.type === "COURSE";
  return (
    <Part
      title={isCourse ? "Website" : "About"}
      note={
        <button
          type="button"
          aria-label={isCourse ? "Edit website" : "Edit description"}
          className={quietLink}
          onClick={() => setIsEditing(true)}
        >
          {isCourse && !website ? "Add" : "Edit"}
        </button>
      }
    >
      {!isCourse && (
        <p className="line-clamp-3 whitespace-pre-line break-words text-muted">
          {description ?? "Say what your club does and who can join."}
        </p>
      )}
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

type Written = {
  description?: string;
  website?: string;
  name?: string;
  tags?: string[];
  joinUrl?: string;
};
type EditProps = Pick<ManageProps, "host" | "onChange"> & {
  written: Written;
  onWrite: (written: Written) => void;
  onClose: () => void;
};

/** Nothing when it is empty. */
function checkedLink(text: string, what: string) {
  const link = text.trim() && linkOf(text);
  if (link === undefined) throw new Rejected(`Enter a link ${what}, or leave it out.`);
  return link;
}

function EditAbout({ host, written, onWrite, onChange, onClose }: EditProps) {
  const {
    description = host.description ?? "",
    website = host.website ?? "",
    name = host.name,
    tags = host.tags,
    joinUrl = host.join_url ?? "",
  } = written;
  const isCourse = host.type === "COURSE";
  // Nobody else says what it is called, what it is about and how to join.
  const isAddedHere = host.type === "CLUB" && !host.source;
  const write = (change: Written) => onWrite({ ...written, ...change });
  const linkField = (label: string, value: string, onType: (value: string) => void) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          type="url"
          autoFocus={isCourse}
          className={inputClass}
          placeholder="https://"
          value={value}
          onChange={(e) => onType(e.target.value)}
        />
      )}
    </Field>
  );
  return (
    <FormModal
      title={isCourse ? "Edit website" : "Edit description"}
      submit="Save"
      disabled={isAddedHere && !name.trim()}
      onFail={(error) =>
        statusOf(error) === 409
          ? "Another page on CMU Cal has this name."
          : failure("Couldn't save your changes. Try again.")(error)
      }
      onClose={onClose}
      onSubmit={async () => {
        await updateOrganization(host.org_id, {
          website: checkedLink(website, "to your website"),
          ...(!isCourse && { description: description.trim() }),
          ...(isAddedHere && {
            name: name.trim(),
            tags,
            join_url: checkedLink(joinUrl, "to join"),
          }),
        });
        onWrite({});
        if (isAddedHere) void changed("all/clubs");
        onChange();
      }}
    >
      {isAddedHere && (
        <Field label="Club name">
          {(control) => (
            <input
              {...control}
              autoComplete="off"
              maxLength={200}
              className={inputClass}
              value={name}
              onChange={(e) => write({ name: e.target.value })}
            />
          )}
        </Field>
      )}
      {!isCourse && (
        <Field label="Description">
          {(control) => (
            <textarea
              {...control}
              autoFocus
              rows={6}
              maxLength={LONGEST}
              className={inputClass}
              value={description}
              onChange={(e) => write({ description: e.target.value })}
            />
          )}
        </Field>
      )}
      {isAddedHere && (
        <div role="group" aria-label="Kind of club" className="flex flex-wrap gap-1.5">
          {Object.entries(TAG_OF).map(([kind, tag]) => {
            const isOn = tags.includes(tag);
            return (
              <Button
                key={kind}
                variant="chip"
                size="sm"
                aria-pressed={isOn}
                onClick={() =>
                  write({ tags: isOn ? tags.filter((other) => other !== tag) : [...tags, tag] })
                }
              >
                {kind}
              </Button>
            );
          })}
        </div>
      )}
      {linkField("Website", website, (value) => write({ website: value }))}
      {isAddedHere && linkField("Link to join", joinUrl, (value) => write({ joinUrl: value }))}
    </FormModal>
  );
}
