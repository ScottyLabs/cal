import { useState } from "react";
import Button from "@components/ui/Button";
import Field, { inputClass } from "@components/ui/Field";
import { MenuItem } from "@components/ui/Menu";
import { useAuth } from "~/context/AuthContext";
import { bulkCreateAdmins, deleteAdmin, updateAdmin } from "../utils/api/organizations";
import type { AdminInOrg, Category, Org } from "../utils/types";
import type { SectionProps } from "./ClubManager";
import { LAST_ADMIN } from "./failure";
import { FormModal, list, Rejected, Row, Rows, Section } from "./parts";

const ROLES = {
  manager: "Manager: events and calendar links",
  admin: "Admin: everything, including people and deleting the club",
};

/** What a person can do, in words. A role limited to one category covers only its events. */
export function access(person: AdminInOrg, categories: Category[]) {
  const role = person.role === "admin" ? "Admin" : "Manager";
  const category = categories.find((c) => c.id === person.category_id);
  if (category) return `${role} of ${category.name}: its events and calendar links`;
  return ROLES[person.role as keyof typeof ROLES];
}

export default function PeopleSection({
  org,
  data,
  canManage,
  reload,
  onLeft,
}: SectionProps & { canManage: boolean; onLeft: () => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AdminInOrg | null>(null);
  const [removing, setRemoving] = useState<AdminInOrg | null>(null);
  const { dbUser } = useAuth();

  const isLastAdmin = (person: AdminInOrg) =>
    person.role === "admin" &&
    person.category_id === null &&
    !data.people.some(
      (p) => p.user_id !== person.user_id && p.role === "admin" && p.category_id === null,
    );
  const isSelf = removing?.user_id === dbUser?.id;

  return (
    <Section
      title="People"
      hint="Who can change this club on CMU Cal."
      action={
        canManage && (
          <Button size="sm" className="max-md:h-11" onClick={() => setAdding(true)}>
            Add people
          </Button>
        )
      }
    >
      <Rows>
        {data.people.map((person) => {
          const isMe = person.user_id === dbUser?.id;
          return (
            <Row
              key={person.user_id}
              name={person.andrew_id}
              menu={
                canManage && (
                  <>
                    {!isMe && <MenuItem onClick={() => setEditing(person)}>Change role</MenuItem>}
                    <MenuItem danger onClick={() => setRemoving(person)}>
                      {isMe ? "Leave" : "Remove"}
                    </MenuItem>
                  </>
                )
              }
            >
              <p className="font-medium">
                {person.andrew_id}
                {isMe && <span className="font-normal text-muted"> (you)</span>}
              </p>
              <p className="text-muted">{access(person, data.categories)}</p>
            </Row>
          );
        })}
      </Rows>

      {adding && (
        <AddPeople
          org={org}
          categories={data.categories}
          reload={reload}
          onClose={() => setAdding(false)}
        />
      )}
      {editing && (
        <ChangeRole
          person={editing}
          categories={data.categories}
          reload={reload}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <FormModal
          title={isSelf ? `Leave ${org.name}?` : `Remove ${removing.andrew_id}?`}
          submit={isSelf ? "Leave" : "Remove"}
          danger
          disabled={isLastAdmin(removing)}
          onFail={
            isSelf
              ? "You could not be removed. Try again."
              : "They could not be removed. Try again."
          }
          onClose={() => setRemoving(null)}
          onSubmit={async () => {
            await deleteAdmin(removing.user_id, org.id);
            if (isSelf) onLeft();
            else await reload();
          }}
        >
          <p>
            {isLastAdmin(removing)
              ? LAST_ADMIN
              : isSelf
                ? "You can no longer change this club. An admin can add you again. Events you added stay."
                : `${removing.andrew_id} can no longer change this club. Events they added stay.`}
          </p>
        </FormModal>
      )}
    </Section>
  );
}

/** Andrew IDs separated by commas or spaces, with or without the address. */
export function parseAndrewIds(text: string) {
  const ids = text
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((id) => id.replace(/@andrew\.cmu\.edu$/, ""));
  return { ids: [...new Set(ids)], invalid: ids.filter((id) => !/^[a-z0-9]+$/.test(id)) };
}

const andrewId = (email: string) => email.split("@")[0]!;

type DialogProps = { categories: Category[]; reload: () => Promise<void>; onClose: () => void };

function AddPeople({ org, categories, reload, onClose }: DialogProps & { org: Org }) {
  const [text, setText] = useState("");
  const [role, setRole] = useState("manager");

  const add = async () => {
    const { ids, invalid } = parseAndrewIds(text);
    if (invalid.length > 0) {
      throw new Rejected(
        `${list(invalid)} ${invalid.length > 1 ? "are not Andrew IDs" : "is not an Andrew ID"}. Use the part before @andrew.cmu.edu.`,
      );
    }
    const added = await bulkCreateAdmins(
      ids.map((id) => `${id}@andrew.cmu.edu`).join(","),
      org.name,
      role,
    );
    await reload();
    const already = added.existing_admins.map(andrewId);
    const failed = added.errors.map((error) => andrewId(error.replace("Could not add ", "")));
    setText([...failed, ...already].join(", "));
    if (failed.length > 0) throw new Rejected(`${list(failed)} could not be added. Try again.`);
    if (already.length > 0) {
      throw new Rejected(
        `${list(already)} already ${already.length > 1 ? "have" : "has"} access. Change their role from the list instead.`,
      );
    }
  };

  return (
    <FormModal
      title="Add people"
      submit="Add"
      disabled={!text.trim()}
      onFail="Nobody was added. Try again."
      onSubmit={add}
      onClose={onClose}
    >
      <Field label="Andrew IDs" hint="Separate several with commas.">
        {(control) => (
          <input
            {...control}
            autoFocus
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
            placeholder="acarnegi, jdoe"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <RoleField value={role} onChange={setRole} />
      <p className="text-[13px] text-muted">
        {categories.length === 1
          ? `They start with ${categories[0]!.name} only.`
          : "They start with one category only."}{" "}
        Change their role after adding them to give them the whole club.
      </p>
    </FormModal>
  );
}

function RoleField({ value, onChange }: { value: string; onChange: (role: string) => void }) {
  return (
    <Field label="Role">
      {(control) => (
        <select
          {...control}
          className={inputClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {Object.entries(ROLES).map(([role, label]) => (
            <option key={role} value={role}>
              {label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function ChangeRole({ person, categories, reload, onClose }: DialogProps & { person: AdminInOrg }) {
  const [role, setRole] = useState(person.role);
  const [categoryId, setCategoryId] = useState(person.category_id);

  return (
    <FormModal
      title={`Role of ${person.andrew_id}`}
      submit="Save"
      onFail="The role could not be changed. Try again."
      onClose={onClose}
      onSubmit={async () => {
        await updateAdmin(person.user_id, person.org_id, role, categoryId);
        await reload();
      }}
    >
      <RoleField value={role} onChange={setRole} />
      <Field
        label="Applies to"
        hint={
          categoryId !== null
            ? "With one category, both roles can only change its events and calendar links."
            : undefined
        }
      >
        {(control) => (
          <select
            {...control}
            className={inputClass}
            value={categoryId ?? ""}
            onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">The whole club</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                Only {category.name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </FormModal>
  );
}
