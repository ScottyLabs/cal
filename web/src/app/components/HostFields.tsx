import type { CategoryOrg } from "../utils/types";
import Field, { inputClass } from "./ui/Field";

type Props = {
  /** The calendars this person may post to, as the API gives them. */
  categories: CategoryOrg[];
  value?: CategoryOrg;
  onChange: (category?: CategoryOrg) => void;
  error?: string;
};

/** The club or course that hosts an event, and which of its calendars the event goes in. */
export default function HostFields({ categories, value, onChange, error }: Props) {
  const hosts = [...new Map(categories.map((c) => [c.org_id, c.organization_name]))].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const calendars = categories.filter((c) => c.org_id === value?.org_id);

  return (
    <div className={calendars.length > 1 ? "grid gap-4 sm:grid-cols-2" : ""}>
      <Field label="Host" error={error}>
        {(control) => (
          <select
            {...control}
            className={inputClass}
            value={value?.org_id ?? ""}
            onChange={(e) => onChange(categories.find((c) => String(c.org_id) === e.target.value))}
          >
            {!value && <option value="">Choose who hosts it</option>}
            {hosts.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {calendars.length > 1 && (
        <Field label="Category">
          {(control) => (
            <select
              {...control}
              className={inputClass}
              value={value!.id}
              onChange={(e) => onChange(calendars.find((c) => c.id === Number(e.target.value)))}
            >
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
    </div>
  );
}

/** Someone with a single club does not have to choose it. */
export function defaultCategory(categories: CategoryOrg[]) {
  return categories.every((c) => c.org_id === categories[0]?.org_id) ? categories[0] : undefined;
}
