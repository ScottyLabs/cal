import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LocationLink from "../app/components/LocationLink";

// Locations taken from real imported events.
describe("LocationLink", () => {
  it.each([
    ["GHC 4401", "GHC 4401, Carnegie Mellon University, Pittsburgh"],
    [
      "Rangos Ballroom, Cohon University Center",
      "Rangos Ballroom, Cohon University Center, Carnegie Mellon University, Pittsburgh",
    ],
    ["980 Liberty Ave, Pittsburgh, PA 15222", "980 Liberty Ave, Pittsburgh, PA 15222"],
  ])("links %s to Google Maps", (location, query) => {
    render(<LocationLink location={location} />);
    const url = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: location }).href);
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
    expect(url.searchParams.get("query")).toBe(query);
  });

  it("looks for the room of a class on its campus", () => {
    render(<LocationLink location="CMB 1185" campus="Doha, Qatar" />);
    const url = new URL(screen.getByRole<HTMLAnchorElement>("link").href);
    expect(url.searchParams.get("query")).toBe("CMB 1185, Carnegie Mellon University, Doha, Qatar");
  });

  it("opens a meeting URL directly", () => {
    render(<LocationLink location="https://cmu.zoom.us/j/123?pwd=abc" />);
    expect(screen.getByRole("link", { name: "cmu.zoom.us" })).toHaveAttribute(
      "href",
      "https://cmu.zoom.us/j/123?pwd=abc",
    );
  });

  it.each([
    "See TartanConnect",
    "TBA",
    "TBD",
    "DNM",
    "N/A",
    "Zoom",
    "Virtual",
    "Unknown Location",
    "no location recorded",
    "Pittsburgh, Pennsylvania",
    "Doha, Qatar",
    "Washington, District of Columbia:Dulles",
  ])("leaves %s as text", (location) => {
    const { container } = render(<LocationLink location={location} />);
    expect(container).toHaveTextContent(location);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
