import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRouter } from "next/navigation";
import ManagerPage from "../app/manager/page";
import { getClaims } from "../app/utils/api/claims";
import { getAllOrganizations } from "../app/utils/api/organizations";
import { getUserRole, type RoleResponse } from "../app/utils/api/users";
import type { Org } from "../app/utils/types";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/users");
vi.mock("../app/utils/api/organizations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAllOrganizations: vi.fn(),
}));
vi.mock("../app/utils/api/claims");
vi.mock("../app/manager/ClubManager", () => ({
  default: ({ org }: { org: Org }) => <h1>{org.name}</h1>,
  ClubSkeleton: () => <div role="status" />,
}));

const roles = (...orgIds: number[]): RoleResponse => ({
  is_manager: false,
  is_admin: orgIds.length > 0,
  is_site_admin: false,
  roles: orgIds.map((org_id) => ({ role: "admin", org_id })),
});
const { replace } = useRouter();
const open = (search = "") => {
  window.history.replaceState(null, "", `/manager${search}`);
  return render(<ManagerPage />, { wrapper: Providers });
};

describe("ManagerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.innerWidth = 1440;
    vi.mocked(getClaims).mockResolvedValue([]);
    vi.mocked(getAllOrganizations).mockResolvedValue([
      { id: 7, name: "Origami Club", type: "CLUB" },
      { id: 3, name: "KGB", type: "CLUB" },
      { id: 8, name: "Someone else's", type: "CLUB" },
    ]);
  });

  it("goes straight to the club when there is only one", async () => {
    vi.mocked(getUserRole).mockResolvedValue(roles(7));
    open();
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("opens the club in the address, beside the clubs you manage", async () => {
    vi.mocked(getUserRole).mockResolvedValue(roles(7, 3));
    open("?org=7");
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual(
      [
        ["KKGB", "/manager?org=3"],
        ["OOrigami Club", "/manager?org=7"],
      ],
    );
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Origami Club");
  });

  it("shows the clubs first on a phone", async () => {
    window.innerWidth = 390;
    vi.mocked(getUserRole).mockResolvedValue(roles(7, 3));
    open();
    expect(await screen.findByRole("link", { name: "KGB" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "KGB" })).not.toBeInTheDocument();
  });

  it("shows one club on a phone, with the way back to all of them", async () => {
    window.innerWidth = 390;
    vi.mocked(getUserRole).mockResolvedValue(roles(7, 3));
    open("?org=7");
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "KGB" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage" })).toHaveAttribute("href", "/manager");
  });

  it("does not open a club you do not manage", async () => {
    vi.mocked(getUserRole).mockResolvedValue(roles(7, 3));
    open("?org=8");
    expect(await screen.findByText(/You don't have access to this page/)).toBeInTheDocument();
  });

  it("sends someone who manages nothing home, without loading any club", async () => {
    vi.mocked(getUserRole).mockResolvedValue(roles());
    open();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(getAllOrganizations).not.toHaveBeenCalled();
  });

  it("lets a site admin without clubs decide requests", async () => {
    vi.mocked(getUserRole).mockResolvedValue({ ...roles(), is_site_admin: true });
    vi.mocked(getClaims).mockResolvedValue([
      { id: 5, org_id: 3, host: "KGB", name: "Ada Lee", email: "ada@cmu.edu", note: "president" },
    ]);
    open();
    expect(await screen.findByRole("button", { name: "Approve Ada Lee for KGB" })).toBeEnabled();
    expect(screen.getByText("You don't manage any clubs or courses yet.")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("offers another try when the clubs do not load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(getUserRole).mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce(roles(7));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
  });
});
