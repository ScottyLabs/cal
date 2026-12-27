import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AddClub from "../app/components/AddClub";
import HostStatus from "../app/components/HostStatus";
import Requests from "../app/components/manage/Requests";
import { api, ApiError } from "../app/utils/api/api";
import type { Claim } from "../app/utils/api/claims";
import type { HostStanding } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";

// oxlint-disable-next-line react-hooks/rules-of-hooks -- a mock, the same everywhere
const auth = useAuth();
const post = vi.spyOn(api, "post");
const refuse = (status: number, data: object) => new ApiError(status, data);

beforeEach(() => {
  auth.isSignedIn = true;
  post.mockReset();
  post.mockResolvedValue({ data: {} });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const button = (name: string) => screen.getByRole("button", { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

describe("who runs a host", () => {
  const club = { org_id: 4, name: "Origami Club" };
  const scraped: HostStanding = {
    managed: false,
    source: "TartanConnect",
    yours: false,
    claimed: false,
    declined: false,
  };
  it("says that a request was declined, and takes another one", async () => {
    render(show({ declined: true }));
    expect(screen.getByText("Your request was declined")).toBeInTheDocument();
    expect(button("Send another request")).toBeEnabled();
  });

  const show = (
    standing: Partial<HostStanding>,
    kind: "club" | "course" | "group" = "club",
    host = club,
  ) => <HostStatus host={{ ...host, ...scraped, ...standing }} kind={kind} />;

  it("says when its own people do, and asks nobody else to", () => {
    const { container, rerender } = render(show({ managed: true }));
    expect(container).toHaveTextContent(/^Managed by the club$/);
    rerender(show({ managed: true }, "course"));
    expect(container).toHaveTextContent(/^Managed by course staff$/);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says where the information comes from only when that is known", () => {
    const { container, rerender } = render(show({}));
    expect(container).toHaveTextContent(/^Source: TartanConnectIs this your club\?$/);
    rerender(show({ source: null }, "course"));
    expect(container).toHaveTextContent(/^Are you course staff\?$/);
  });

  it("leads the people who run it to what they can change", () => {
    const { container } = render(show({ managed: true, yours: true }));
    expect(container).toHaveTextContent(/^Manage club$/);
    expect(screen.getByRole("link", { name: "Manage club" })).toHaveAttribute(
      "href",
      "/clubs/4?open=manage-4",
    );
  });

  it("leads a site admin to a page that nobody runs", () => {
    auth.dbUser!.is_site_admin = true;
    const { container, rerender } = render(show({}, "course"));
    expect(container).toHaveTextContent(/^Source: TartanConnectManage course$/);
    rerender(show({ managed: true }, "course"));
    expect(container).toHaveTextContent(/^Managed by course staffManage course$/);
    auth.dbUser!.is_site_admin = false;
  });

  it("offers nothing to do without an account", () => {
    auth.isSignedIn = false;
    const { container, rerender } = render(show({}));
    expect(container).toHaveTextContent(/^Source: TartanConnect$/);
    rerender(show({ source: null }));
    expect(container).toBeEmptyDOMElement();
    rerender(show({ managed: true }));
    expect(container).toHaveTextContent(/^Managed by the club$/);
  });

  it("waits for approval, now and on the next visit", async () => {
    const { rerender } = render(show({}));
    fireEvent.click(button("Is this your club?"));
    const send = within(
      await screen.findByRole("dialog", { name: "Request to manage Origami Club" }),
    ).getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    type("Your role", "president");
    fireEvent.click(send);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(post).toHaveBeenCalledWith("/claims", { org_id: 4, note: "president" });
    expect(button("Request pending")).toBeDisabled();

    // The side panel shows another club in the same place.
    rerender(show({}, "club", { org_id: 5, name: "KGB" }));
    expect(button("Is this your club?")).toBeEnabled();
    rerender(show({ claimed: true }, "club", { org_id: 5, name: "KGB" }));
    expect(button("Request pending")).toBeDisabled();
  });

  it("keeps what was written when sending fails", async () => {
    post.mockRejectedValueOnce(new Error("Network Error"));
    render(show({}));
    fireEvent.click(button("Is this your club?"));
    await screen.findByRole("dialog");
    type("Your role", "president");
    fireEvent.click(button("Send request"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't send your request. Try again.",
    );
    expect(screen.getByRole("textbox")).toHaveValue("president");
    expect(button("Send request")).toBeEnabled();
  });
});

describe("adding a club", () => {
  const open = async () => {
    render(<AddClub term="Robotics" />);
    fireEvent.click(button("Add a club"));
    await screen.findByRole("dialog", { name: "Add a club" });
    expect(screen.getByRole("textbox", { name: "Club name" })).toHaveValue("Robotics");
  };

  it("starts with what was searched for and says that it waits", async () => {
    await open();
    type("Club name", "Robotics Club");
    type("Your role", "treasurer");
    fireEvent.click(button("Send request"));
    expect(
      await screen.findByText("Request sent. We'll review Robotics Club soon."),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/claims", {
      name: "Robotics Club",
      kind: "club",
      note: "treasurer",
    });
  });

  it("points to the club that has the name", async () => {
    const org = { id: 9, name: "Robotics Club", type: "CLUB" };
    post.mockRejectedValueOnce(refuse(409, { error: "Robotics Club is already on CMU Cal", org }));
    await open();
    type("Your role", "treasurer");
    fireEvent.click(button("Send request"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Robotics Club is already on CMU Cal. View page",
    );
    expect(screen.getByRole("link", { name: "View page" })).toHaveAttribute("href", "/clubs/9");
  });

  it("needs an account", () => {
    auth.isSignedIn = false;
    const { container } = render(<AddClub />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("requests", () => {
  const claim: Claim = {
    id: 1,
    org_id: 4,
    host: "Origami Club",
    name: "Ada Lee",
    email: "ada@andrew.cmu.edu",
    note: "president",
  };
  const added: Claim = { ...claim, id: 2, org_id: null, host: "Robotics Club", name: null };
  let hostId: number | undefined;
  beforeEach(() => void (hostId = undefined));

  function open(...answers: (Claim[] | Error)[]) {
    vi.spyOn(api, "get").mockImplementation((path) => {
      if (path !== "/claims") return Promise.resolve({ data: [] });
      const answer = answers.shift() ?? [];
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ data: answer });
    });
    return render(<Requests hostId={hostId} />, { wrapper: ToastProvider });
  }

  it("say who asks, as what, and for which club", async () => {
    open([claim, added]);
    const rows = await screen.findAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("div")!.textContent)).toEqual([
      "Origami ClubpresidentAda Lee, ada@andrew.cmu.edu",
      "Robotics Club (new club)presidentada@andrew.cmu.edu",
    ]);
  });

  it("are beside the page of a club only those for it", async () => {
    hostId = 4;
    open([claim, added]);
    const [row, ...others] = await screen.findAllByRole("listitem");
    expect(row!.querySelector("div")).toHaveTextContent(/^Ada Leepresidentada@andrew.cmu.edu$/);
    expect(others).toEqual([]);
  });

  it("go away once decided", async () => {
    const { container } = open([claim, added], [added], []);
    fireEvent.click(
      await screen.findByRole("button", { name: "Approve Ada Lee for Origami Club" }),
    );
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    expect(post).toHaveBeenLastCalledWith("/claims/1", { approve: true });

    const decline = button("Decline ada@andrew.cmu.edu for Robotics Club");
    await waitFor(() => expect(decline).toBeEnabled());
    fireEvent.click(decline);
    await waitFor(() => expect(container).not.toHaveTextContent("Requests"));
    expect(post).toHaveBeenLastCalledWith("/claims/2", { approve: false });
  });

  it("say why one could not be approved", async () => {
    open([added], [added]);
    post.mockRejectedValueOnce(refuse(409, { error: "Robotics Club is already on CMU Cal" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Approve/ }));
    expect(await screen.findByText("Robotics Club is already on CMU Cal")).toBeInTheDocument();
  });

  it("offer another try when they do not load", async () => {
    open(new Error("500"), [claim]);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("president")).toBeInTheDocument();
  });
});
