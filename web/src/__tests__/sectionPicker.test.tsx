import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import SectionPicker from "../app/components/SectionPicker";
import { api } from "../app/utils/api/api";
import type { ClassSection, CourseTerm } from "../app/utils/types";
import { ToastProvider } from "../context/ToastContext";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const section = (name: string, rest: Partial<ClassSection> = {}): ClassSection => ({
  name,
  is_lecture: name.startsWith("Lec"),
  location: "Pittsburgh, Pennsylvania",
  event_timezone: "America/New_York",
  first_day: "2027-01-19",
  last_day: "2027-04-30",
  meetings: [
    {
      days: ["MO", "WE"],
      start_datetime: "2027-01-19T15:00:00+00:00",
      end_datetime: "2027-01-19T15:50:00+00:00",
    },
  ],
  ...rest,
});

const term = (names: string[], rest: Partial<CourseTerm> = {}): CourseTerm => ({
  semester: "Spring_27",
  sections: names.map((name) => section(name)),
  chosen: [],
  needs: null,
  missing: [],
  ...rest,
});

const onChange = vi.fn();
const show = (...terms: CourseTerm[]) =>
  render(
    <ToastProvider>
      <SectionPicker
        scheduleId={7}
        course={{ org_id: 3, name: "15-122 Principles", terms }}
        onChange={onChange}
      />
    </ToastProvider>,
  );
const open = async (name: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  return await screen.findByRole("listbox");
};
const options = (list: HTMLElement) =>
  within(list)
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("SectionPicker", () => {
  const put = vi.spyOn(api, "put");
  beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
    onChange.mockClear();
    put.mockReset().mockResolvedValue({ data: {} });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("asks for a section, saves it, then reloads the schedule", async () => {
    show(term(["Lec", "A", "B"], { chosen: ["Lec"], needs: "section" }));

    const list = await open(/Spring 2027: Choose section$/);
    // Everyone has the only lecture, so it is not a choice.
    expect(options(list)).toEqual(["AMon Wed 10:00 - 10:50 AM", "BMon Wed 10:00 - 10:50 AM"]);
    fireEvent.click(within(list).getByRole("option", { name: /^B/ }));

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce());
    expect(put).toHaveBeenCalledWith("/schedule/7/courses/3/section", {
      semester: "Spring_27",
      section: "B",
    });
  });

  it("checks the current section and does not save it again", async () => {
    show(term(["Lec 1", "Lec 2", "A", "B"], { chosen: ["Lec 2", "B"] }));

    const list = await open(/: Lec 2, Section B$/);
    const checked = within(list).getAllByRole("option", { selected: true });
    expect(checked.map((option) => option.textContent![0])).toEqual(["L", "B"]);
    fireEvent.click(checked[1]!);

    expect(put).not.toHaveBeenCalled();
  });

  it.each([
    [
      term(["Lec 1", "Lec 2", "A", "B"], { chosen: ["A"], needs: "lecture" }),
      "Section A, choose lecture",
    ],
    [
      term(["Lec 1", "Lec 2", "A", "B"], { chosen: ["Lec 1"], needs: "section" }),
      "Lec 1, choose section",
    ],
    [term(["A", "B"], { needs: "section" }), "Choose section"],
    [term(["A", "B"]), "Not taking"],
  ])("says what is left to choose", (state, label) => {
    show(state);
    expect(screen.getByRole("button")).toHaveTextContent(label);
  });

  it("names a section that is gone", () => {
    show(term(["A", "B"], { needs: "section", missing: ["R"] }));
    expect(screen.getByText("Section R is no longer offered")).toBeInTheDocument();
  });

  it("is empty when the course has one section", () => {
    show(term(["Lec", "A"], { chosen: ["Lec", "A"] }));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("chooses in each semester, or that the course is not taken", async () => {
    show(
      term(["A"], { chosen: ["A"] }),
      term(["A", "B"], { semester: "Fall_27", needs: "section" }),
    );

    expect(screen.getByRole("button", { name: /Fall 2027: Choose section$/ })).toBeInTheDocument();
    fireEvent.click(
      within(await open(/Spring 2027: Section A$/)).getByRole("option", { name: "Not taking" }),
    );

    await vi.waitFor(() =>
      expect(put).toHaveBeenCalledWith(expect.anything(), { semester: "Spring_27", section: null }),
    );
  });

  it("groups campuses, in their own time, and dates minis", async () => {
    const doha = { location: "Doha, Qatar", event_timezone: "Asia/Qatar" };
    show({
      ...term([], { needs: "section" }),
      sections: [section("A3", { last_day: "2027-03-05" }), section("B"), section("W", doha)],
    });

    const list = await open(/Choose section$/);
    expect(within(list).getByRole("group", { name: "Pittsburgh" })).toHaveTextContent(
      "A3Mon Wed 10:00 - 10:50 AMJan 19 - Mar 5",
    );
    expect(within(list).getByRole("group", { name: "Doha" })).toHaveTextContent(
      /WMon Wed 6:00 - 6:50 PM GMT\+3$/,
    );
  });

  it("offers another try when saving fails", async () => {
    put.mockRejectedValueOnce(new Error("offline"));
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    show(term(["A", "B"], { needs: "section" }));
    fireEvent.click(within(await open(/Choose/)).getByRole("option", { name: /^A/ }));

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce());
    expect(put).toHaveBeenCalledTimes(2);
  });
});
