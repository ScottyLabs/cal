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
  const [removing, setRemoving] = useState<Category | null>(null);

  const inRemoved = (item: { category_id: number | null }) => item.category_id === removing?.id;
  const links = data.links.filter(inRemoved);
  const events = countEvents(
    { removed: Object.values(data.events).flat().filter(inRemoved) },
    links,
  );
  const people = data.people.filter(inRemoved).map((person) => person.andrew_id);

  return (
    <Section
      title="Categories"
      hint="Students can show or hide each one in their schedule."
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
                <MenuItem danger onClick={() => setRemoving(category)}>
                  Remove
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
          onFail={failure("The category could not be added. Try again.")}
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
      {removing && (
        <FormModal
          title={`Remove ${removing.name}?`}
          submit="Remove"
          danger
          onFail={failure("It could not be removed. Try again.")}
          onClose={() => setRemoving(null)}
          onSubmit={async () => {
            await deleteCategory(org.id, removing.id);
            await reload();
          }}
        >
          <p>
            {events + links.length > 0 &&
              `Everything in it is deleted too, also for students who added it: ${list(
                [
                  events > 0 && count(events, "event"),
                  links.length > 0 && count(links.length, "calendar link"),
                ].filter((item) => item !== false),
              )}. `}
            This cannot be undone.
          </p>
          {people.length > 0 && (
            <p>
              {list(people)} {people.length > 1 ? "work" : "works"} only on this category and will
              lose access to it.
            </p>
          )}
        </FormModal>
      )}
    </Section>
  );
}
