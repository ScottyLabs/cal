import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import CourseSearch from "../app/components/CourseSearch";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import { courseOf, section } from "./hosts";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

const catalog = [
  { id: 3, name: "15-122 Principles of Imperative Computation" },
  { id: 4, name: "15-150 Principles of Functional Programming" },
  { id: 5, name: "15-151 Mathematical Foundations" },
];

let followed: number[];
beforeEach(() => {
  followed = [3];
  vi.mocked(getSchedule).mockImplementation(() =>
    Promise.resolve({
      schedule_id: 7,
      courses: catalog
        .filter(({ id }) => followed.includes(id))
        .map(({ id, name }) => ({ org_id: id, name, terms: [] })),
      clubs: [],
    }),
  );
  vi.spyOn(api, "get")
    .mockReset()
    .mockImplementation((path) =>
      Promise.resolve({ data: path === "/courses/names" ? catalog : [] }),
    );
  vi.spyOn(api, "put")
    .mockReset()
    .mockImplementation((path) => {
      followed = [...followed, Number(path.split("/").pop())];
      return Promise.resolve({ data: {} });
    });
});

const open = () => {
  render(
    <Providers>
      <CourseSearch />
    </Providers>,
  );
  return screen.getByRole("combobox", { name: "Add a course" });
};

it("adds several courses in a row", async () => {
  const search = open();
  expect(api.get).not.toHaveBeenCalledWith("/courses/names", expect.anything());

  search.focus();
  for (const [number, id] of [
    ["15-150", 4],
    ["15-151", 5],
  ] as const) {
    fireEvent.change(search, { target: { value: number } });
    fireEvent.click(await screen.findByRole("option", { name: (name) => name.includes(number) }));
    await waitFor(() => expect(search).toHaveValue(""));
    expect(search).toHaveFocus();
    expect(await screen.findByText(`Added ${number}`)).toBeInTheDocument();
    expect(vi.mocked(api.put).mock.lastCall).toEqual([`/schedules/7/organizations/${id}`]);
  }
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});

it("chooses the sections that are typed with the number, and adds the course without them", async () => {
  const names = ["Lec 1", "Lec 2", "M", "N"];
  const terms = [{ semester: "Spring_27", sections: names.map((name) => section(name, [])) }];
  vi.mocked(api.get).mockImplementation((path) => {
    if (path === "/courses/15-150") return Promise.resolve({ data: courseOf({ terms }) });
    if (path === "/courses/15-151") return Promise.resolve({ data: courseOf() });
    return Promise.resolve({ data: path === "/courses/names" ? catalog : [] });
  });
  const search = open();
  const add = async (term: string) => {
    vi.mocked(api.put).mockClear();
    search.focus();
    fireEvent.change(search, { target: { value: term } });
    await screen.findByRole("option", { selected: true });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(search).toHaveValue(""));
    return vi.mocked(api.put).mock.calls;
  };
  expect(await add("15-150 lec 2, m")).toEqual([
    ["/schedules/7/organizations/4/section", { semester: "Spring_27", section: "Lec 2" }],
    ["/schedules/7/organizations/4/section", { semester: "Spring_27", section: "M" }],
  ]);
  expect(await add("15151 Q")).toEqual([["/schedules/7/organizations/5"]]);
});

it("leaves the search with Escape, and does not add a course twice", async () => {
  const search = open();
  search.focus();
  fireEvent.change(search, { target: { value: "15122" } });
  expect(await screen.findByRole("option", { name: /Added$/ })).toBeInTheDocument();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(api.put).not.toHaveBeenCalled();

  fireEvent.keyDown(search, { key: "Escape" });
  expect(search).toHaveValue("");
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});
