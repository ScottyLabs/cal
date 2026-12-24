import { useEffect, useState } from "react";
import { Combobox, ComboboxInput, ComboboxOption, ComboboxOptions } from "@headlessui/react";
import { FiX } from "react-icons/fi";
import { fetchAllTags } from "../utils/api/events";
import Field, { inputClass } from "./ui/Field";

type Props = { tags: string[]; onChange: (tags: string[]) => void };

export default function TagInput({ tags, onChange }: Props) {
  const [known, setKnown] = useState<string[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    fetchAllTags()
      .then((all) => setKnown(all.map((tag) => tag.name.toLowerCase())))
      // Tags can still be typed.
      .catch((err) => console.error("Failed to load tags:", err));
  }, []);

  const typed = text.trim().toLowerCase();
  const matches = known
    .filter((tag) => tag.includes(typed) && !tags.includes(tag))
    .sort((a, b) => Number(b === typed) - Number(a === typed))
    .slice(0, 8);
  const options =
    typed && !known.includes(typed) && !tags.includes(typed) ? [typed, ...matches] : matches;

  const add = (tag: string) => {
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
    setText("");
  };

  return (
    <Field label="Tags">
      {(control) => (
        <div>
          {tags.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <li key={tag} className="flex items-center rounded-lg bg-fill pl-2.5 text-[13px]">
                  {tag}
                  <button
                    type="button"
                    aria-label={`Remove ${tag}`}
                    className="rounded-lg p-2 text-muted hover:text-ink"
                    onClick={() => onChange(tags.filter((other) => other !== tag))}
                  >
                    <FiX size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Combobox value="" onChange={(tag: string | null) => tag && add(tag)}>
            <ComboboxInput
              {...control}
              className={inputClass}
              placeholder="free food, workshop"
              autoComplete="off"
              displayValue={() => text}
              onChange={(e) => {
                if (e.target.value.endsWith(","))
                  add(e.target.value.slice(0, -1).trim().toLowerCase());
                else setText(e.target.value);
              }}
              onBlur={() => add(typed)}
            />
            <ComboboxOptions
              anchor={{ to: "bottom start", gap: 4, padding: 8 }}
              className="z-50 w-[var(--input-width)] rounded-xl border border-line bg-raised p-1 shadow-float empty:invisible"
            >
              {options.map((tag) => (
                <ComboboxOption
                  key={tag}
                  value={tag}
                  className="cursor-pointer rounded-lg px-3 py-2 text-sm text-ink data-[focus]:bg-fill"
                >
                  {known.includes(tag) ? tag : `Add "${tag}"`}
                </ComboboxOption>
              ))}
            </ComboboxOptions>
          </Combobox>
        </div>
      )}
    </Field>
  );
}
