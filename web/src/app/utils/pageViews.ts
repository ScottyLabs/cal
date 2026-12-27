/** An address without what says who looks at what: the link of a plan, the key of an event that is not listed, and what is open beside the page. */
export const pageOnly = (address: string) =>
  address
    .replace(/[?#].*$/, "")
    .replace(/\/events\/find\/[^/]+/, "/events/find/*")
    .replace(/\/events\/\d+-[^/]+/, "/events/*");

/** What is sent about a page view. The title of a page can be that of an event which is not listed. */
export function withoutSecrets(properties: Record<string, unknown>) {
  const isAddress = (value: unknown): value is string =>
    typeof value === "string" && /^(https?:\/)?\//.test(value);
  return Object.fromEntries(
    Object.entries(properties)
      .filter(([name]) => name !== "title")
      .map(([name, value]) => [name, isAddress(value) ? pageOnly(value) : value]),
  );
}
