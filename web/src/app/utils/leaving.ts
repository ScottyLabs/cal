type Ask = (go: () => void) => void;

let ask: Ask | undefined;

/** Until the returned function is called, `asking` decides whether the person leaves what is open. */
export function askBefore(asking: Ask) {
  ask = asking;
  return () => {
    ask = undefined;
  };
}

/** Closes what is open or opens something else, once nothing would be lost. */
export const leave = (go: () => void) => (ask ? ask(go) : go());
