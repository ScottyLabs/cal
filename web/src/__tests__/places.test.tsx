import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Place from "../app/components/Place";
import { placeOf, placeText, whereOf, whereShort, whereText } from "../app/utils/places";

const MAPS = "https://cmumaps.com/";

describe("placeOf, for places of imported events", () => {
  it.each([
    ["Doherty Hall 1211", "DH 1211", "DH-1211"],
    ["Posner Hall A35", "POS A35", "POS-A35"],
    ["Tepper Room 2202", "Tepper 2202", "TEP-2202"],
    ["WEH 5202 (Windows Computer Lab)", "WEH 5202 (Windows Computer Lab)", "WEH-5202"],
    ["Studio A (106B) Hunt Library", "Studio A (106B) Hunt Library", "HL-106B"],
    [
      "Room 254 - Keeler Studio, 2nd floor of Cohon University Center",
      "Room 254 - Keeler Studio, 2nd floor of Cohon University Center",
      "CUC-254",
    ],
    ["CUC Wiegand Gym", "CUC Wiegand Gym", "CUC-133"],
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
    ["Rangos Ballroom, Cohon University Center", "Rangos Ballroom, Cohon University Center", "CUC"],
    ["The Kage (Stever Basement)", "The Kage (Stever Basement)", "STE"],
    // More than one room, and rooms and floors that CMU Maps does not have.
    ["PH A18B and A18C", "PH A18B and A18C", "PH"],
    ["Mindfulness Room, West Wing Room 118", "Mindfulness Room, West Wing Room 118", "WWG"],
    ["DH 5211", "DH 5211", "DH"],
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
    "3206.C",
    "Cathedral of Learning (Pitt's Campus) - Room G24",
    "Well-being Lab (Room 104), Highmark Center for Health, Wellness and Athletics",
    "DH 1211 or WEH 5409",
    "Columbia, SC",
    "UC Berkeley",
  ])("%s stays as written, without a link", (location) => {
    expect(placeOf(location)).toEqual({ kind: "text", text: location });
  });

  it.each([
    "980 Liberty Ave, Pittsburgh, PA 15222",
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
    "Washington, District of Columbia:Dulles",
    "Unknown Location",
    "TBD",
  ])("%j is not known", (location) => {
    expect(placeOf(location)).toEqual({ kind: "unknown", text: "Location TBA" });
    expect(placeText(location)).toBe("");
  });

  it.each([
    ["Virtual", "Virtual", undefined],
    ["https://cmu.zoom.us/j/1?pwd=a.1", "cmu.zoom.us", "https://cmu.zoom.us/j/1?pwd=a.1"],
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
    expect(whereText(session)).toBe("Probably Class of '89 Room, CUC");
    // What the source says wins.
    expect(whereText({ ...session, location: "DH 1212" })).toBe("DH 1212");
  });
});

// Places of real events.
it.each([
  ["Wean Hall, 8330", "WEH 8330"],
  ["WEH 5202 (Windows Computer Lab)", "WEH 5202"],
  ["Traffic21 Classroom, Gates Hillman 6501", "GHC 6501"],
  ["Tepper Quad, Room 2111", "TEP 2111"],
  ["Mellon Institute (MCS), 348 Conference Room", "MI 348"],
  ["GHC 4401 and 4405", "GHC 4401 and 4405"],
  ["Philip Chosky Theater, Purnell Center for the Arts", "Philip Chosky Theater, PCA"],
  ["Jared L. Cohon University Center: Wiegand Gymnasium", "Wiegand Gymnasium, CUC"],
  ["Hunt Library", "Hunt Library"],
  ["College of Fine Arts", "College of Fine Arts"],
  ["Swimming and Diving Pool", "Swimming and Diving Pool"],
  ["See TartanConnect", ""],
])("is short in a list: %s", (location, short) => {
  expect(whereShort({ location })).toBe(short);
});

it("looks for the room of a class on its campus", () => {
  render(<Place place={placeOf("CMB 1185", "Doha, Qatar")} />);
  const url = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: "CMB 1185" }).href);
  expect(url.searchParams.get("query")).toBe("CMB 1185, Carnegie Mellon University, Doha, Qatar");
});
