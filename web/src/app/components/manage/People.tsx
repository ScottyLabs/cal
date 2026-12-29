import { useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useToast } from "~/context/ToastContext";
import { addPeople, removePerson, updatePerson } from "../../utils/api/organizations";
import { openHost, pathOf } from "../../utils/open";
import type { AdminInOrg } from "../../utils/types";
import { useShareLink } from "../event/useShare";
import { quietLink } from "../ui/links";
import FormModal from "../FormModal";
import Part from "../ui/Part";
import Field, { inputClass } from "../ui/Field";
import Icon from "../ui/Icon";
import { MenuDivider, MenuItem, MenuItems } from "../ui/Menu";
import { Rows } from "../ui/Row";
import { failure, LAST_ADMIN, Rejected } from "./failure";
import type { ManageProps } from "./ManagePanel";

/** What the API calls a manager can host, and an admin can change the page and its people too. */
const ROLES = { admin: "Admin", manager: "Can host" };

const runsAll = ({ role, category_id }: AdminInOrg) => role === "admin" && category_id === null;

const roleOf = ({ role, category_id }: AdminInOrg) =>
  category_id === null ? ROLES[role as keyof typeof ROLES] : "Can host some events";

type Props = ManageProps & { /** After the person has left. */ onLeft: () => void };

/** Who runs the page, and what each of them can do. */
export default function People({ host, people, canManage, onChange, onLeft }: Props) {
  const [isAdding, setIsAdding] = useState(false);
  const [removing, setRemoving] = useState<AdminInOrg>();
  const { dbUser } = useAuth();
  const toast = useToast();
  // Nobody else tells them that they can sign in now.
  const { label, share } = useShareLink(
    host.name,
    pathOf(openHost({ id: host.org_id, name: host.name }))!,
  );
  const isMe = ({ user_id }: AdminInOrg) => user_id === dbUser?.id;
  const isLast = (person: AdminInOrg) => runsAll(person) && people.filter(runsAll).length === 1;

  const change = async ({ user_id }: AdminInOrg, role: string) => {
    try {
      await updatePerson(host.org_id, user_id, role, null);
    } catch (error) {
      toast({ message: failure("Couldn't change the role. Try again.")(error) });
    }
    onChange();
  };

  return (
    <Part
      title="People"
      note={
        canManage && (
          <button
            type="button"
            aria-label="Add people"
            className={quietLink}
            onClick={() => setIsAdding(true)}
          >
            Add
          </button>
        )
      }
    >
      {people.length === 0 && <p className="text-muted">Nobody manages this page yet.</p>}
      <Rows>
        {people.map((person) => (
          <li key={person.user_id} className="flex min-h-10 items-center gap-3 max-md:min-h-11">
            <span className="min-w-0 flex-1 truncate font-semibold">
              {person.name}
              <span className="font-normal text-faint">
                {person.name !== person.andrew_id && ` ${person.andrew_id}`}
                {!person.has_account && " Hasn't signed in yet"}
              </span>
            </span>
            {!person.has_account && (
              <button type="button" className={`${quietLink} flex-shrink-0`} onClick={share}>
                {label}
              </button>
            )}
            {canManage || isMe(person) ? (
              <Menu>
                <MenuButton
                  aria-label={`${person.name}: ${roleOf(person)}`}
                  className={`${quietLink} flex-shrink-0`}
                >
                  {roleOf(person)}
                </MenuButton>
                <MenuItems>
                  {!isMe(person) && (
                    <>
                      {Object.entries(ROLES).map(([role, label]) => (
                        <MenuItem key={role} onClick={() => void change(person, role)}>
                          {label}
                          {roleOf(person) === label && <Icon name="check" className="ml-auto" />}
                        </MenuItem>
                      ))}
                      <MenuDivider />
                    </>
                  )}
                  <MenuItem danger onClick={() => setRemoving(person)}>
                    {isMe(person) ? "Leave" : "Remove"}
                  </MenuItem>
                </MenuItems>
              </Menu>
            ) : (
              <span className="flex-shrink-0 text-muted">{roleOf(person)}</span>
            )}
          </li>
        ))}
      </Rows>

      {isAdding && (
        <AddPeople hostId={host.org_id} onAdded={onChange} onClose={() => setIsAdding(false)} />
      )}
      {removing && (
        <FormModal
          title={isMe(removing) ? `Leave ${host.name}?` : `Remove ${removing.name}?`}
          submit={isMe(removing) ? "Leave" : "Remove"}
          danger
          disabled={isLast(removing)}
          onFail={failure(
            isMe(removing)
              ? "Couldn't leave. Try again."
              : `Couldn't remove ${removing.name}. Try again.`,
          )}
          onClose={() => setRemoving(undefined)}
          onSubmit={async () => {
            await removePerson(host.org_id, removing.user_id);
            onChange();
            if (isMe(removing)) onLeft();
          }}
        >
          <p>
            {isLast(removing)
              ? LAST_ADMIN
              : isMe(removing)
                ? "You'll lose access to this page. Events you added will stay."
                : `${removing.name} will lose access to this page. Events they added will stay.`}
          </p>
        </FormModal>
      )}
    </Part>
  );
}

/** "a, b and c" */
const list = (items: string[]) => new Intl.ListFormat("en-GB").format(items);

/** Andrew IDs separated by commas, with or without the address. A space is part of a name, whose words can be the Andrew IDs of others. */
function parseAndrewIds(text: string) {
  const ids = text
    .split(/[\n,;]/)
    .map((id) => id.trim().replace(/@andrew\.cmu\.edu$/i, ""))
    .filter(Boolean);
  return {
    ids: [...new Set(ids.map((id) => id.toLowerCase()))],
    invalid: ids.filter((id) => !/^[a-z0-9]+$/i.test(id)),
  };
}

type AddProps = { hostId: number; onAdded: () => void; onClose: () => void };

function AddPeople({ hostId, onAdded, onClose }: AddProps) {
  const [text, setText] = useState("");
  const [role, setRole] = useState("manager");

  const add = async () => {
    const { ids, invalid } = parseAndrewIds(text);
    if (invalid.length > 0) {
      throw new Rejected(
        `${list(invalid)} ${invalid.length > 1 ? "are not Andrew IDs" : "is not an Andrew ID"}. Enter the part before @andrew.cmu.edu.`,
      );
    }
    const added = await addPeople(
      hostId,
      ids.map((id) => `${id}@andrew.cmu.edu`),
      role,
    );
    onAdded();
    const already = added.already.map((email) => email.split("@")[0]!);
    setText(already.join(", "));
    if (already.length > 0) {
      throw new Rejected(
        `${list(already)} already ${already.length > 1 ? "have" : "has"} access. You can change their role in the list.`,
      );
    }
  };

  return (
    <FormModal
      title="Add people"
      submit="Add"
      disabled={!text.trim()}
      onFail={failure("Couldn't add anyone. Try again.")}
      onSubmit={add}
      onClose={onClose}
    >
      <Field label="Andrew IDs" hint="Separate multiple IDs with commas.">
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
      <Field
        label="Role"
        hint={
          role === "admin"
            ? "Can also add people, and edit or delete the page."
            : "Can add and edit events, link calendars and see who signed up."
        }
      >
        {(control) => (
          <select
            {...control}
            className={inputClass}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="manager">{ROLES.manager}</option>
            <option value="admin">{ROLES.admin}</option>
          </select>
        )}
      </Field>
    </FormModal>
  );
}
