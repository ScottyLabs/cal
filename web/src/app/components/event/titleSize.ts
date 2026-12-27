/** Letters in a title that is set smaller beside its poster. */
const LONG = 45;

export const titleSize = (title: string) => (title.length > LONG ? "!text-20 !leading-6" : "");
