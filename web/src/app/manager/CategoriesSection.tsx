import { useState } from "react";
import FormModal from "@components/FormModal";
import Button from "@components/ui/Button";
import Field, { inputClass } from "@components/ui/Field";
import { MenuItem } from "@components/ui/Menu";
import { createCategory, deleteCategory } from "../utils/api/organizations";
import type { Category } from "../utils/types";
import type { SectionProps } from "./ClubManager";
import { countEvents } from "./events";
import { failure } from "./failure";
import { count, list, Row, Rows, Section } from "./parts";

export default function CategoriesSection({ org, data, reload }: SectionProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<Category | null>(null);

  const inDeleted = (item: { category_id: number | null }) => item.category_id === deleting?.id;
  const links = data.links.filter(inDeleted);
  const events = countEvents(
    { deleted: Object.values(data.events).flat().filter(inDeleted) },
    links,
  );
  const people = data.people.filter(inDeleted).map((person) => person.andrew_id);

  return (
    <Section
      title="Categories"
      hint="Organize events and choose who can edit each category."
      action={
        <Button
          size="sm"

          onClick={() => {
            setName("");
            setAdding(true);
          }}
        >
          Add category
        </Button>
      }
    >
      <Rows>
        {data.categories.map((category) => (
          <Row
            key={category.id}
            name={category.name}
            // Events need a category to go in.
            menu={
              data.categories.length > 1 && (
                <MenuItem danger onClick={() => setDeleting(category)}>
                  Delete
                </MenuItem>
              )
            }
          >
            <p className="font-semibold">{category.name}</p>
          </Row>
        ))}
      </Rows>

      {adding && (
        <FormModal
          title="Add category"
          submit="Add"
          disabled={!name.trim()}
          onFail={failure("Couldn't add the category. Try again.")}
          onClose={() => setAdding(false)}
          onSubmit={async () => {
            await createCategory(org.id, name.trim());
            await reload();
          }}
        >
          <Field label="Name">
            {(control) => (
              <input
                {...control}
                autoFocus
                className={inputClass}
                placeholder="Meetings"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
        </FormModal>
      )}
      {deleting && (
        <FormModal
          title={`Delete ${deleting.name}?`}
          submit="Delete"
          danger
          onFail={failure("Couldn't delete the category. Try again.")}
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await deleteCategory(org.id, deleting.id);
            await reload();
          }}
        >
          <p>
            {events + links.length > 0 &&
              `This also deletes ${list(
                [
                  events > 0 && count(events, "event"),
                  links.length > 0 && count(links.length, "calendar link"),
                ].filter((item) => item !== false),
              )}. `}
            {events > 0 && "Anyone going will see upcoming events as canceled. "}
            This can't be undone.
          </p>
          {deleting.name === "TartanConnect" && (
            <p>Its events come from TartanConnect, and will be added again within a day.</p>
          )}
          {people.length > 0 && <p>{list(people)} will lose access.</p>}
        </FormModal>
      )}
    </Section>
  );
}
