/** What the browser keeps. One that blocks that keeps nothing, and reading it is an error there. */
const keeping = (storage: () => Storage) => ({
  get(key: string) {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      storage().setItem(key, value);
    } catch {
      // It is only gone the next time.
    }
  },
  remove(key: string) {
    try {
      storage().removeItem(key);
    } catch {
      // Then it was never there.
    }
  },
});

/** For good. */
export const inBrowser = keeping(() => localStorage);
/** Until the tab is closed. */
export const inTab = keeping(() => sessionStorage);
