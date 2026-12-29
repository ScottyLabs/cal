type Building = {
  /** Its names in full, the one on CMU Maps first. */
  names: string[];
  /** What people say before a room number. Alone it can be something else: "Wean Commons" is in the CUC. */
  short?: string[];
  /** The floors that have a plan on CMU Maps. Without one, a link to a room is an error there. */
  floors?: string;
  /** "40.442297,-79.943899". CMU Maps shows the way into a building only to people who are signed in there, and the way to a door to everyone. */
  door?: string;
  /** In place of that, where CMU Maps knows no way from outside at all. */
  offMaps?: string;
};

/** From https://api.cmumaps.com/buildings, without those that are only a street address or share a name. */
export const BUILDINGS: Record<string, Building> = {
  AH: { names: ["Alumni House"] },
  AN: {
    offMaps: "40.441910,-79.946672",
    names: ["Ansys Hall"],
    short: ["Ansys"],
    floors: "D C B A 1 2",
  },
  BH: {
    door: "40.441673,-79.944643",
    names: ["Baker Hall"],
    short: ["Baker"],
    floors: "A 1 2 3 4",
  },
  BR: { names: ["Bramer House"] },
  CFA: { door: "40.441622,-79.943124", names: ["College of Fine Arts"], floors: "A 1 M 2 3 4" },
  CIC: { names: ["Collaborative Innovation Center"] },
  CUC: {
    names: ["Cohon University Center", "Cohon Center"],
    short: ["UC", "Cohon", "University Center"],
    floors: "LL 1 2 3",
  },
  CYH: { names: ["Cyert Hall"], short: ["Cyert"] },
  DH: {
    door: "40.442297,-79.943899",
    names: ["Doherty Hall"],
    short: ["Doherty"],
    floors: "E D C B A 1 2 3 4",
  },
  EDS: { names: ["Smith Hall"] },
  FM: { names: ["Facilities Management Services Building"] },
  GHC: {
    door: "40.443627,-79.944256",
    names: [
      "Gates & Hillman Centers",
      "Gates and Hillman Centers",
      "Gates Hillman Centers",
      "Gates Hillman Center",
      "Gates Hillman Complex",
      "Gates-Hillman",
      "Gates Center",
    ],
    short: ["Gates", "Hillman", "Gates Hillman"],
    floors: "1 2 3 4 5 6 7 8 9",
  },
  HBH: {
    door: "40.444394,-79.945563",
    names: ["Hamburg Hall"],
    short: ["Hamburg"],
    floors: "A 1 2 3",
  },
  HH: {
    door: "40.442283,-79.946329",
    names: ["Hamerschlag Hall"],
    short: ["Hamerschlag"],
    floors: "F E D C B A 1 2 3 4",
  },
  HL: {
    door: "40.441278,-79.943790",
    names: ["Hunt Library"],
    short: ["Hunt"],
    floors: "A 1 2 3 4 5",
  },
  HOA: { door: "40.440698,-79.942970", names: ["Hall of the Arts"], floors: "A 1 2 3" },
  MI: { door: "40.445768,-79.951480", names: ["Mellon Institute"], floors: "1 2 3 4 5 6 7 8 9" },
  MM: {
    door: "40.442634,-79.941277",
    names: ["Margaret Morrison Carnegie Hall", "Margaret Morrison Hall"],
    short: ["MMCH", "Margaret Morrison"],
    floors: "C B A 1 2 3 4",
  },
  NSH: {
    door: "40.443581,-79.945557",
    names: ["Newell-Simon Hall", "Newell Simon Hall"],
    short: ["Newell-Simon", "Newell Simon"],
    floors: "B A 1 2 3 4",
  },
  PC: { offMaps: "40.441505,-79.942463", names: ["Posner Center"], floors: "1" },
  PCA: {
    door: "40.443213,-79.943417",
    names: ["Purnell Center", "Purnell Center for the Arts"],
    short: ["Purnell"],
    floors: "A 1 2 3",
  },
  PH: {
    door: "40.442015,-79.946109",
    names: ["Porter Hall"],
    short: ["Porter"],
    floors: "C B A 1 2 3",
  },
  POS: {
    door: "40.441585,-79.942025",
    names: ["Posner Hall"],
    short: ["Posner"],
    floors: "A 1 2 3",
  },
  REH: { offMaps: "40.442469,-79.947245", names: ["Roberts Engineering Hall", "Roberts Hall"] },
  SC: {
    door: "40.442435,-79.945955",
    names: ["Scott Hall"],
    short: ["Scott"],
    floors: "LL 3 4 5 6",
  },
  SH: { names: ["Scaife Hall"], short: ["Scaife"] },
  TCS: { door: "40.444686,-79.947335", names: ["TCS Hall"], floors: "A 1 2 3 4" },
  TEP: {
    door: "40.445222,-79.944953",
    names: ["Tepper Building", "Tepper Quad", "Tepper School of Business"],
    short: ["Tepper"],
    floors: "1 2 3 4 5 6",
  },
  WEH: {
    door: "40.442519,-79.945764",
    names: ["Wean Hall"],
    short: ["Wean"],
    floors: "1 2 3 4 5 6 7 8 9",
  },
  WF: { names: ["Whitfield Hall"] },
  WH: { names: ["Warner Hall"], short: ["Warner"] },
  WQ: { names: ["WQED Building"] },
  WWG: { names: ["West Wing"] },

  BOS: { names: ["Boss House"] },
  CLY: { names: ["Clyde House"] },
  DON: { names: ["Donner House"], short: ["Donner"] },
  FAF: { names: ["Fairfax Apartments"] },
  FBA: { door: "40.443999,-79.938797", names: ["Forbes Beeler Apartments", "Forbes Beeler"] },
  FIF: { names: ["Fifth Neville Apartments"] },
  HAM: { names: ["Hamerschlag House"] },
  HEN: { names: ["Henderson House"], short: ["Henderson"] },
  HIL: { names: ["Highlands Apartments"] },
  MCG: { names: ["McGill House"], short: ["McGill"] },
  MMA: { names: ["Margaret Morrison Apartments"] },
  MOE: { names: ["Morewood E-Tower"] },
  MOR: { door: "40.445316,-79.943004", names: ["Morewood Gardens"], short: ["Morewood"] },
  MUD: { names: ["Mudge House"], short: ["Mudge"] },
  NVL: { names: ["Neville Apartments"] },
  RES: { door: "40.442741,-79.940278", names: ["Resnik House"], short: ["Resnik"] },
  ROF: { names: ["Residence on Fifth"] },
  SCO: { names: ["Scobell House"], short: ["Scobell"] },
  SPT: { names: ["Spirit House"] },
  STE: { names: ["Stever House"], short: ["Stever"] },
  WEL: { names: ["Welch House"], short: ["Welch"] },
  WOO: { names: ["Woodlawn Apartments"] },
};

/** Rooms that events call by name, with the numbers CMU Maps has for them. */
export const NAMED_ROOMS: [RegExp, string][] = [
  [/\bRangos 1\b(?!\s*(?:,|&|and\b))/i, "CUC-222C"],
  [/\bRangos 2\b(?!\s*(?:,|&|and\b))/i, "CUC-222B"],
  [/\bRangos 3\b/i, "CUC-222A"],
  [/\bRangos\b/i, "CUC"],
  [/\bMcConomy\b/i, "CUC-121"],
  [/\bConnan\b/i, "CUC-120"],
  [/\bWiegand Gym/i, "CUC-133"],
  [/^Swimming (?:(?:&|and) Diving )?Pool$/i, "CUC-142"],
  [/\bDowd Room\b/i, "CUC-214"],
  [/\bDanforth Conference Room\b/i, "CUC-238"],
  [/\bDanforth Lounge\b/i, "CUC-239"],
  [/\bKirr Commons\b/i, "CUC-180"],
  [/\bMcKenna Room\b/i, "CUC-210A"],
  [/\bPeter Room\b/i, "CUC-210B"],
  [/\bWright Room\b/i, "CUC-210C"],
  [/\bPake Room\b/i, "CUC-216"],
  [/\bSchatz Dining Room\b/i, "CUC-202"],
  [/\bRashid\b/i, "GHC-4401"],
  // A and B are 1101 and 1102, and CMU Maps does not say which is which.
  [/\bSimmons (?:[AB]\s+)?Auditorium\b/i, "TEP"],
];
