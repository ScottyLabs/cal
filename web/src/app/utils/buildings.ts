type Building = {
  /** Its names in full, the one on CMU Maps first. */
  names: string[];
  /** What people say before a room number. Alone it can be something else: "Wean Commons" is in the CUC. */
  short?: string[];
  /** The floors that have a plan on CMU Maps. Without one, a link to a room is an error there. */
  floors?: string;
};

/** From https://api.cmumaps.com/buildings, without those that are only a street address or share a name. */
export const BUILDINGS: Record<string, Building> = {
  AH: { names: ["Alumni House"] },
  AN: { names: ["Ansys Hall"], short: ["Ansys"], floors: "D C B A 1 2" },
  BH: { names: ["Baker Hall"], short: ["Baker"], floors: "A 1 2 3 4" },
  BR: { names: ["Bramer House"] },
  CFA: { names: ["College of Fine Arts"], floors: "A 1 M 2 3 4" },
  CIC: { names: ["Collaborative Innovation Center"] },
  CUC: {
    names: ["Cohon University Center", "Cohon Center"],
    short: ["UC", "Cohon", "University Center"],
    floors: "LL 1 2 3",
  },
  CYH: { names: ["Cyert Hall"], short: ["Cyert"] },
  DH: { names: ["Doherty Hall"], short: ["Doherty"], floors: "E D C B A 1 2 3 4" },
  EDS: { names: ["Smith Hall"] },
  FM: { names: ["Facilities Management Services Building"] },
  GHC: {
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
  HBH: { names: ["Hamburg Hall"], short: ["Hamburg"], floors: "A 1 2 3" },
  HH: { names: ["Hamerschlag Hall"], short: ["Hamerschlag"], floors: "F E D C B A 1 2 3 4" },
  HL: { names: ["Hunt Library"], short: ["Hunt"], floors: "A 1 2 3 4 5" },
  HOA: { names: ["Hall of the Arts"], floors: "A 1 2 3" },
  MI: { names: ["Mellon Institute"], floors: "1 2 3 4 5 6 7 8 9" },
  MM: {
    names: ["Margaret Morrison Carnegie Hall", "Margaret Morrison Hall"],
    short: ["MMCH", "Margaret Morrison"],
    floors: "C B A 1 2 3 4",
  },
  NSH: {
    names: ["Newell-Simon Hall", "Newell Simon Hall"],
    short: ["Newell-Simon", "Newell Simon"],
    floors: "B A 1 2 3 4",
  },
  PC: { names: ["Posner Center"], floors: "1" },
  PCA: { names: ["Purnell Center"], short: ["Purnell"], floors: "A 1 2 3" },
  PH: { names: ["Porter Hall"], short: ["Porter"], floors: "C B A 1 2 3" },
  POS: { names: ["Posner Hall"], short: ["Posner"], floors: "A 1 2 3" },
  REH: { names: ["Roberts Engineering Hall", "Roberts Hall"] },
  SC: { names: ["Scott Hall"], short: ["Scott"], floors: "LL 3 4 5 6" },
  SH: { names: ["Scaife Hall"], short: ["Scaife"] },
  TCS: { names: ["TCS Hall"], floors: "A 1 2 3 4" },
  TEP: {
    names: ["Tepper Building", "Tepper Quad", "Tepper School of Business"],
    short: ["Tepper"],
    floors: "1 2 3 4 5 6",
  },
  WEH: { names: ["Wean Hall"], short: ["Wean"], floors: "1 2 3 4 5 6 7 8 9" },
  WF: { names: ["Whitfield Hall"] },
  WH: { names: ["Warner Hall"], short: ["Warner"] },
  WQ: { names: ["WQED Building"] },
  WWG: { names: ["West Wing"] },

  BOS: { names: ["Boss House"] },
  CLY: { names: ["Clyde House"] },
  DON: { names: ["Donner House"], short: ["Donner"] },
  FAF: { names: ["Fairfax Apartments"] },
  FBA: { names: ["Forbes Beeler Apartments", "Forbes Beeler"] },
  FIF: { names: ["Fifth Neville Apartments"] },
  HAM: { names: ["Hamerschlag House"] },
  HEN: { names: ["Henderson House"], short: ["Henderson"] },
  HIL: { names: ["Highlands Apartments"] },
  MCG: { names: ["McGill House"], short: ["McGill"] },
  MMA: { names: ["Margaret Morrison Apartments"] },
  MOE: { names: ["Morewood E-Tower"] },
  MOR: { names: ["Morewood Gardens"], short: ["Morewood"] },
  MUD: { names: ["Mudge House"], short: ["Mudge"] },
  NVL: { names: ["Neville Apartments"] },
  RES: { names: ["Resnik House"], short: ["Resnik"] },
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
