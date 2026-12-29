/** What people look for among events, and the topics that are it. The first one is what a host here chooses, the others are what TartanConnect and the university call it. */
const KINDS = {
  food: { name: "Free food", topics: ["Free Food"] },
  career: {
    name: "Career",
    topics: ["Career", "Career Recruiting", "Interview Prep", "Professional"],
  },
  arts: { name: "Arts", topics: ["Arts", "Art", "Performance", "Music", "Dance"] },
  sports: { name: "Sports", topics: ["Sports", "Sports and Recreation", "Fitness"] },
};
export type Kind = keyof typeof KINDS;

export const KIND_NAMES = Object.fromEntries(
  Object.entries(KINDS).map(([kind, { name }]) => [kind, name]),
) as Record<Kind, string>;

export const isKind = (topics: string[], kind: Kind) =>
  topics.some((topic) => KINDS[kind].topics.includes(topic));

/** The topics with this kind, or without it. */
export const withKind = (topics: string[], kind: Kind, isOn: boolean) => [
  ...topics.filter((topic) => !KINDS[kind].topics.includes(topic)),
  ...(isOn ? KINDS[kind].topics.slice(0, 1) : []),
];
