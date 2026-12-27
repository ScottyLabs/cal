import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Place from "../app/components/Place";
import { matches } from "../app/utils/event";
import { placeOf, placeText, whereOf, whereText } from "../app/utils/places";
import type { Session } from "../app/utils/session";

const MAPS = "https://cmumaps.com/";

describe("placeOf, for places of imported events", () => {
  it.each([
    ["DH 1211", "DH 1211", "DH-1211"],
    ["Doherty Hall 1211", "DH 1211", "DH-1211"],
    ["PH A20A", "PH A20A", "PH-A20A"],
    ["Posner A63", "Posner A63", "POS-A63"],
    ["Posner Hall A35", "POS A35", "POS-A35"],
    ["Tepper Room 2202", "Tepper 2202", "TEP-2202"],
    ["WEH 5202 (Windows Computer Lab)", "WEH 5202 (Windows Computer Lab)", "WEH-5202"],
    ["Baker Hall A53 - Steinberg Learning Hall", "BH A53 - Steinberg Learning Hall", "BH-A53"],
    ["Deloitte Innovation Hub Tepper 3808", "Deloitte Innovation Hub Tepper 3808", "TEP-3808"],
    ["Studio A (106B) Hunt Library", "Studio A (106B) Hunt Library", "HL-106B"],
    [
      "Room 254 - Keeler Studio, 2nd floor of Cohon University Center",
      "Room 254 - Keeler Studio, 2nd floor of Cohon University Center",
      "CUC-254",
    ],
    ["Swimming & Diving Pool", "Swimming & Diving Pool", "CUC-142"],
    ["CUC Wiegand Gym", "CUC Wiegand Gym", "CUC-133"],
    ["UC CONNAN", "UC CONNAN", "CUC-120"],
    ["CUC Rangos 3", "CUC Rangos 3", "CUC-222A"],
  ])("%s is a room", (location, text, map) => {
    const building = map.split("-")[0];
    expect(placeOf(location)).toMatchObject({
      kind: "room",
      text,
      href: MAPS + map,
      building,
    });
  });

  it.each([
    [
      "Gates and Hillman Centers, 3, Gates Hillman Complex, 4902 Forbes Ave, Pittsburgh, PA 15213, USA",
      "Gates and Hillman Centers",
      "GHC",
    ],
    ["Wean Hall, Hamerschlag Dr, Pittsburgh, PA 15213, USA", "Wean Hall", "WEH"],
    ["Rangos Ballroom, Cohon University Center", "Rangos Ballroom, Cohon University Center", "CUC"],
    ["Studio B - CUC", "Studio B - CUC", "CUC"],
    ["Posner Center", "Posner Center", "PC"],
    ["The Kage (Stever Basement)", "The Kage (Stever Basement)", "STE"],
    // More than one room, and rooms and floors that CMU Maps does not have.
    ["PH A18B and A18C", "PH A18B and A18C", "PH"],
    ["Rangos 1, 2, and 3", "Rangos 1, 2, and 3", "CUC"],
    ["Mindfulness Room, West Wing Room 118", "Mindfulness Room, West Wing Room 118", "WWG"],
    ["DH 5211", "DH 5211", "DH"],
    ["GHC 4th floor", "GHC 4th floor", "GHC"],
  ])("%s is a building", (location, text, code) => {
    expect(placeOf(location)).toMatchObject({
      kind: "building",
      text,
      href: MAPS + code,
      building: code,
    });
  });

  it.each([
    "Wean Commons",
    "Tepper Tent",
    "3206.C",
    "Cathedral of Learning (Pitt's Campus) - Room G24",
    "Well-being Lab (Room 104), Highmark Center for Health, Wellness and Athletics",
    "Master's Commons - Classroom TBD",
    "DH 1211 or WEH 5409",
    "Columbia, SC",
    "UC Berkeley",
  ])("%s stays as written, without a link", (location) => {
    expect(placeOf(location)).toEqual({ kind: "text", text: location });
  });

  it.each([
    "980 Liberty Ave, Pittsburgh, PA 15222",
    "US Steel - 600 Grant St, Pittsburgh, PA 15219",
    "Scaife Hall, 3550 Terrace St, Pittsburgh, PA 15261",
    "Ann Arbor, MI 48109",
  ])("%s is off campus", (location) => {
    const { kind, text, href, directions } = placeOf(location);
    expect({ kind, text, directions }).toEqual({ kind: "address", text: location });
    const url = new URL(href!);
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
    expect(url.searchParams.get("query")).toBe(location);
  });

  it.each([
    "",
    "Pittsburgh, Pennsylvania",
    "Doha, Qatar",
    "Washington, District of Columbia:Dulles",
    "Unknown Location",
    "no location recorded",
    "TBD",
    "N/A",
  ])("%j is not known", (location) => {
    expect(placeOf(location)).toEqual({ kind: "unknown", text: "Location TBA" });
    expect(placeText(location)).toBe("");
  });

  it.each([
    ["Virtual", "Virtual", undefined],
    ["https://cmu.zoom.us/j/1?pwd=a.1", "cmu.zoom.us", "https://cmu.zoom.us/j/1?pwd=a.1"],
    ["Zoom: https://cmu.zoom.us/j/1", "Zoom: cmu.zoom.us", "https://cmu.zoom.us/j/1"],
  ])("%s is online", (location, text, href) => {
    expect(placeOf(location)).toEqual({ kind: "online", text, href });
  });

  it("prefers the room of something that is also online", () => {
    expect(placeOf("GHC 4401 / https://cmu.zoom.us/j/1")).toMatchObject({
      text: "GHC 4401 / cmu.zoom.us",
      href: `${MAPS}GHC-4401`,
    });
  });
});

it.each([
  ["DH 1212", "Doherty Hall, floor 1"],
  ["Posner A63", "Posner Hall, floor A"],
  ["CUC McConomy", "Cohon University Center, floor 1"],
  ["DH 5211", "Doherty Hall"],
  // What it says already is not said again.
  ["Studio A (106B) Hunt Library", "Floor 1"],
  ["Rangos Ballroom, Cohon University Center", ""],
])("says the building and floor of %s", (location, detail) => {
  expect(placeOf(location).detail).toBe(detail);
});

it("leads to a door, to the building when that is open to everyone, and else to Google Maps", () => {
  const directionsTo = (location: string) => placeOf(location).directions;
  expect(directionsTo("GHC 4401")).toBe(
    `${MAPS}40.443627,-79.944256?src=user&dst=40.443627,-79.944256`,
  );
  expect(directionsTo("CUC McConomy")).toBe(`${MAPS}CUC?src=user&dst=CUC`);
  expect(directionsTo("Posner Center")).toBe(
    "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=40.441505,-79.942463",
  );
});

describe("Place", () => {
  it("links the room, and directions to its building", () => {
    render(<Place place={placeOf("Doherty Hall 1211")} />);
    expect(screen.getByRole("link", { name: "DH 1211" })).toHaveAttribute("href", `${MAPS}DH-1211`);
    expect(screen.getByRole("link", { name: "Directions to DH 1211" })).toHaveAttribute(
      "href",
      `${MAPS}40.442297,-79.943899?src=user&dst=40.442297,-79.943899`,
    );
  });

  it("links the source of a place that is only shown there", () => {
    const { rerender, container } = render(<Place place={placeOf("See TartanConnect")} />);
    expect(container).toHaveTextContent("See location on TartanConnect");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    const page = "https://tartanconnect.cmu.edu/rsvp_boot?id=1936256";
    rerender(<Place place={placeOf("See TartanConnect")} sourceUrl={page} />);
    expect(screen.getByRole("link", { name: "See location on TartanConnect" })).toHaveAttribute(
      "href",
      page,
    );
  });

  it("says when only the text of the event names the place", () => {
    const session = { location: "See TartanConnect", place_in_text: "Class of '89 Room, CUC" };
    const { container } = render(<Place place={whereOf(session)} />);
    expect(container).toHaveTextContent("From the description");
    expect(whereOf(session).building).toBe("CUC");
    expect(whereText(session)).toBe("Class of '89 Room, CUC (from the description)");
    // What the source says wins.
    expect(whereText({ ...session, location: "DH 1212" })).toBe("DH 1212");
  });
});

it("finds an event by the short and the long name of its building", () => {
  const session = { title: "Chess", host: "Chess Club", location: "Doherty Hall 1211" } as Session;
  expect(matches(session, "dh 1211")).toBe(true);
  expect(matches(session, "doherty")).toBe(true);
  const hidden = { ...session, location: "See TartanConnect", place_in_text: "Highmark Center" };
  expect(matches(hidden, "tartanconnect")).toBe(false);
  expect(matches(hidden, "highmark")).toBe(true);
});

it("looks for the room of a class on its campus", () => {
  render(<Place place={placeOf("CMB 1185", "Doha, Qatar")} />);
  const url = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: "CMB 1185" }).href);
  expect(url.searchParams.get("query")).toBe("CMB 1185, Carnegie Mellon University, Doha, Qatar");
});
