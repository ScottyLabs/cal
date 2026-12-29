import { statusOf } from "../utils/api/api";

// What was loaded from the API, once for the whole app, by key: "host/12". What is there is shown at once, and asked for again when it is old. Only the browser fills it, because the server has many people.

export type Problem = "missing" | "failed";

export type Source = {
  /** The answers for these keys, in their order. Undefined for one that could not be had. */
  load: (keys: string[]) => Promise<unknown[]>;
  /** Which of these keys are asked for in one request. Each by itself when left out. */
  runs?: (keys: string[]) => string[][];
  /** In milliseconds: until then nobody asks again who comes back to it. */
  fresh: number;
  /** In milliseconds: how often it is asked for while someone looks at it, which can depend on what is there. */
  every?: number | ((data: unknown) => number);
  /** The answer is plain data, so one that says the same is not another, and nothing is drawn again for it. */
  isPlain?: boolean;
  /** Forgotten once it is not on the screen any more. */
  isBrief?: boolean;
};

type Entry = {
  /** What the API said. */
  said?: unknown;
  /** The same with the changes that are being saved, which is what people see. */
  data?: unknown;
  /** Why there is no data. */
  problem?: Problem;
  /** When the tries began to fail, until one does not. Also when there is data from before. */
  failingSince?: number;
  at: number;
  isOld: boolean;
  /** Another number with every change of it. */
  version: number;
  /** The one whose answer counts. */
  request?: Promise<void>;
  source?: Source;
  users: Set<() => void>;
};

/** A change that the API does not have yet. Doing it twice gives the same as once, because an answer can have it already. */
type Proposal = { prefix: string; how: (data: unknown) => unknown };

const TICK = 1000;

const entries = new Map<string, Entry>();
const watchers = new Set<() => void>();
const wanted = new Set<string>();
let proposals: Proposal[] = [];
/** By prefix: when the last save of its proposals is over. */
const saves = new Map<string, Promise<unknown>>();
/** What is not true any more since a proposal was saved. */
const unasked = new Set<string>();
let versions = 0;
let users = 0;
let stopClocks: (() => void) | undefined;
let channel: BroadcastChannel | undefined;

function entryOf(key: string) {
  const entry = entries.get(key) ?? {
    at: 0,
    isOld: true,
    version: ++versions,
    users: new Set(),
  };
  entries.set(key, entry);
  return entry;
}

function tell(entry: Entry) {
  entry.version = ++versions;
  for (const notify of [...entry.users, ...watchers]) notify();
}

/** Works out what people see, after another answer or proposal. */
function draw(key: string, entry: Entry) {
  if (entry.said === undefined) return;
  entry.data = proposals
    .filter(({ prefix }) => key.startsWith(prefix))
    .reduce<unknown>((data, { how }) => how(data), entry.said);
}

const under = (prefix: string) => [...entries].filter(([key]) => key.startsWith(prefix));

function drawUnder(prefix: string) {
  for (const [key, entry] of under(prefix)) {
    draw(key, entry);
    tell(entry);
  }
}

const isDue = ({ isOld, at, source }: Entry) => isOld || Date.now() - at > (source?.fresh ?? 0);

const everyOf = ({ source, data }: Entry) =>
  typeof source?.every === "function" ? source.every(data) : (source?.every ?? Infinity);

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function askTogether({ load, isPlain }: Source, keys: string[]) {
  const mine = keys.map(entryOf);
  let answers: unknown[] | undefined;
  let problem: Problem | undefined;
  const request = (async () => {
    // So that what is below knows `request`, whatever happens.
    await Promise.resolve();
    try {
      answers = await load(keys);
    } catch (error) {
      problem = statusOf(error) === 404 ? "missing" : "failed";
      if (problem === "failed") console.error("Failed to load", keys, error);
    }
    mine.forEach((entry, i) => {
      // Something changed since it was asked, or it is not on the screen any more.
      if (entry.request !== request || entries.get(keys[i]!) !== entry) return;
      const answer = answers?.[i];
      const { data: before, problem: problemBefore } = entry;
      if (answer === undefined) problem ??= "failed";
      entry.request = undefined;
      entry.isOld = answer === undefined;
      entry.at = Date.now();
      entry.failingSince = entry.isOld ? (entry.failingSince ?? entry.at) : undefined;
      if (!entry.isOld && !(isPlain && isSame(entry.said, answer))) {
        entry.said = answer;
        draw(keys[i]!, entry);
      }
      // Without a connection, what is there stays.
      entry.problem = entry.said === undefined ? problem : undefined;
      if (entry.data !== before || entry.problem !== problemBefore) tell(entry);
    });
  })();
  for (const entry of mine) entry.request = request;
  watchers.forEach((notify) => notify());
  await request;
}

/** Asks for these, but not twice for what is on its way. Says whether all of them are there now, however often something changed meanwhile. */
async function ask(keys: string[]) {
  const bySource = new Map<Source, string[]>();
  for (const key of keys) {
    const { source, request } = entryOf(key);
    if (source && !request) bySource.set(source, [...(bySource.get(source) ?? []), key]);
  }
  for (const [source, all] of bySource) {
    const runs = source.runs?.(all) ?? all.map((key) => [key]);
    for (const run of runs) void askTogether(source, run);
  }
  for (const key of keys) {
    while (entries.get(key)?.request) await entries.get(key)!.request;
  }
  return keys.every((key) => !entries.get(key)?.failingSince);
}

/** Those on the screen that `which` is true for. */
const inUse = (which: (entry: Entry) => boolean) =>
  [...entries].filter(([, entry]) => entry.users.size > 0 && which(entry)).map(([key]) => key);

/** Gives those of them that are on the screen. */
function outdate(prefixes: string[]) {
  const keys: string[] = [];
  for (const [key, entry] of entries) {
    if (!prefixes.some((prefix) => key.startsWith(prefix))) continue;
    entry.isOld = true;
    // Its answer would be from before.
    entry.request = undefined;
    if (entry.users.size > 0) keys.push(key);
  }
  return keys;
}

const renew = (prefixes: string[]) => ask(outdate(prefixes));

function startClocks() {
  const isSeen = () => document.visibilityState === "visible";
  const onSeen = () => void (isSeen() && ask(inUse(isDue)));
  const onOnline = () =>
    void ask(inUse(({ source, failingSince }) => !!failingSince || !source?.isBrief));
  const timer = setInterval(() => {
    if (!isSeen()) return;
    void ask(inUse((entry) => Date.now() - entry.at >= everyOf(entry)));
  }, TICK);
  document.addEventListener("visibilitychange", onSeen);
  window.addEventListener("online", onOnline);
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("changed");
    channel.addEventListener("message", ({ data }: MessageEvent<string[]>) => void renew(data));
  }
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onSeen);
    window.removeEventListener("online", onOnline);
    channel?.close();
    channel = undefined;
  };
}

/** Keeps these on the screen until the returned function is called, and asks for what is old. All that is wanted at one moment is asked for together. */
export function hold(keys: string[], source: Source, notify: () => void) {
  if (users++ === 0) stopClocks = startClocks();
  for (const key of keys) {
    const entry = entryOf(key);
    entry.source = source;
    entry.users.add(notify);
    if (isDue(entry)) wanted.add(key);
  }
  if (wanted.size > 0) {
    queueMicrotask(() => {
      const now = [...wanted].filter((key) => entries.get(key)?.users.size);
      wanted.clear();
      if (now.length > 0) void ask(now);
    });
  }
  return () => {
    for (const key of keys) {
      const entry = entries.get(key);
      entry?.users.delete(notify);
      if (entry?.users.size !== 0) continue;
      // Whoever comes back to it is not to see the failure of before.
      entry.problem = undefined;
      if (source.isBrief) entries.delete(key);
    }
    if (--users === 0) stopClocks?.();
  };
}

/** Everything whose key begins like this is not true any more, here and in other tabs. What is on the screen is asked for again, and stays until then. False when that failed. */
export function changed(...prefixes: string[]) {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a channel has none
  channel?.postMessage(prefixes);
  return renew(prefixes);
}

/** As `changed`, for what every tab sees by itself. */
export const outdated = (...prefixes: string[]) => renew(prefixes);

/** Tries again, as if for the first time, for everything on the screen that failed: what failed together mostly has one reason. */
export function retry() {
  const keys = inUse(({ problem }) => !!problem);
  for (const key of keys) {
    const entry = entryOf(key);
    entry.problem = undefined;
    tell(entry);
  }
  void ask(keys);
}

/**
 * Shows a change at once, on top of every answer that comes until it is saved. One that cannot be saved is gone without a trace, and this fails like `save`.
 * Those of one prefix are saved one after the other. After the last of all, what begins with a prefix, or with `also`, is asked for again.
 */
export async function propose<T>(
  prefix: string,
  how: (data: T) => T,
  save: () => Promise<unknown>,
  also: string[] = [],
) {
  const proposal = { prefix, how: how as Proposal["how"] };
  proposals.push(proposal);
  drawUnder(prefix);
  const saving = (saves.get(prefix) ?? Promise.resolve()).then(save);
  saves.set(
    prefix,
    saving.catch(() => undefined),
  );
  try {
    await saving;
    for (const [, entry] of under(prefix)) {
      if (entry.said !== undefined) entry.said = proposal.how(entry.said);
    }
  } finally {
    proposals = proposals.filter((other) => other !== proposal);
    // Answers that are on their way can be from before.
    outdate([prefix, ...also]);
    drawUnder(prefix);
    for (const each of [prefix, ...also]) unasked.add(each);
    if (proposals.length === 0) {
      void changed(...unasked);
      unasked.clear();
    }
  }
}

/** Shows what is at keys that begin with `from` also at those with `to`, until those have an answer of their own. With `isBetter` in place of an old one. */
export function copy(from: string, to: string, isBetter: boolean) {
  for (const key of keysUnder(from)) {
    const { said } = entryOf(key);
    const toKey = to + key.slice(from.length);
    const entry = entryOf(toKey);
    if (said === undefined || (entry.said !== undefined && !isBetter)) continue;
    entry.said = said;
    draw(toKey, entry);
    entry.isOld = true;
    tell(entry);
  }
}

/** Hears of every change. */
export function watch(notify: () => void) {
  watchers.add(notify);
  return () => void watchers.delete(notify);
}

/** Once, for what is not on the screen itself. */
export async function get<T>(key: string, load: () => Promise<T>, fresh: number): Promise<T> {
  const entry = entryOf(key);
  entry.source ??= { fresh, load: async () => [await load()] };
  if (isDue(entry)) await ask([key]);
  if (entry.data === undefined) throw new Error(`${key} did not load`);
  return entry.data as T;
}

export const read = (key: string) => entries.get(key);

/** Another text whenever one of these is another. */
export const versionOf = (keys: string[]) =>
  keys.map((key) => entries.get(key)?.version ?? 0).join();

export const keysUnder = (prefix: string) =>
  [...entries.keys()].filter((key) => key.startsWith(prefix));

/** Something on the screen has nothing to show yet. */
export const isWaiting = () =>
  inUse(({ data, problem, request }) => data === undefined && !problem && !!request).length > 0;

/** For another person. */
export function forgetAll() {
  proposals = [];
  saves.clear();
  unasked.clear();
  for (const [key, entry] of entries) {
    if (entry.users.size === 0) entries.delete(key);
    Object.assign(entry, {
      said: undefined,
      data: undefined,
      problem: undefined,
      request: undefined,
      isOld: true,
    });
    tell(entry);
  }
}
