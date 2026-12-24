import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import CoursesPage from "../app/courses/page";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Course } from "../app/utils/types";
import { meets, section, term } from "./hosts";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

const sections = [
  section("A", [meets(["FR"], "10:00", "10:50")]),
  section("B", [meets(["FR"], "11:00", "11:50")]),
];
const course: Course = {
  org_id: 3,
  name: "15-122 Principles of Imperative Computation",
  terms: [term(sections, { chosen: ["B"] })],
};
const catalog = [
  { id: "3", label: course.name },
  { id: "4", label: "15-150 Principles of Functional Programming" },
  { id: "5", label: "15-151 Mathematical Foundations" },
];
let followed: Course[];

beforeEach(() => {
  localStorage.clear();
  followed = [course];
  vi.mocked(getSchedule).mockImplementation(() =>
    Promise.resolve({ schedule_id: 7, courses: followed, clubs: [] }),
  );
  vi.spyOn(api, "get")
    .mockReset()
    .mockImplementation((path) =>
      Promise.resolve({ data: path === "/organizations/get_course_orgs" ? catalog : [] }),
    );
  vi.spyOn(api, "post")
    .mockReset()
    .mockImplementation((_, body) => {
      const { org_id } = body as { org_id: number };
      const { label } = catalog.find(({ id }) => id === String(org_id))!;
      followed = [
        ...followed,
        { org_id, name: label, terms: [term(sections, { needs: "section" })] },
      ];
      return Promise.resolve({ data: {} });
    });
});

const show = (page: React.ReactNode) => render(<Providers>{page}</Providers>);

it("adds several courses in a row, and says which still need a section", async () => {
  show(<CoursesPage />);
  expect(await screen.findByRole("link", { name: /15-122.*Section B/ })).toBeInTheDocument();
  const search = screen.getByRole("combobox", { name: "Add a course" });
  expect(search).not.toHaveFocus();
  expect(api.get).not.toHaveBeenCalledWith("/organizations/get_course_orgs", expect.anything());

  search.focus();
  for (const number of ["15-150", "15-151"]) {
    fireEvent.change(search, { target: { value: number } });
    fireEvent.click(await screen.findByRole("option", { name: (name) => name.includes(number) }));
    const added = await screen.findByRole("link", { name: (name) => name.includes(number) });
    expect(added).toHaveTextContent("Choose a section");
    expect(added).toHaveAttribute("href", `/courses/${number}`);
    await waitFor(() => expect(search).toHaveValue(""));
    expect(search).toHaveFocus();
  }
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});

it("leaves the search with Escape, and does not add a course twice", async () => {
  show(<CoursesPage />);
  await screen.findByRole("link", { name: /15-122/ });
  const search = screen.getByRole("combobox");
  search.focus();
  fireEvent.change(search, { target: { value: "15122" } });
  expect(await screen.findByRole("option", { name: /Added$/ })).toBeInTheDocument();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.keyDown(search, { key: "Escape" });
  expect(search).toHaveValue("");
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});
