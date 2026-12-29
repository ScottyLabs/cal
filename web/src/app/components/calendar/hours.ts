import {
  createContext,
  type RefObject,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** From here on most classes are. */
const FIRST = 7.65;
const LAST = 23;
/** How high an hour is, in pixels: enough for two lines, and no more than anyone needs. */
const [LOWEST, HIGHEST] = [48, 72];

export const HourHeight = createContext(LOWEST);

/** The height of an hour, how far `down` the day a time in minutes is, and the box between two of them. */
export function useHours() {
  const hour = useContext(HourHeight);
  const down = (minutes: number) => (minutes / 60) * hour;
  const between = ({ start, end }: { start: number; end: number }) => ({
    top: down(start),
    height: down(end - start),
  });
  return { hour, down, between };
}

/** So high that the hours of a day fill what there is of the window, and scrolled to the first of them. `above`: what lies over the hours, and moves with them. */
export function useHourHeight(
  scroller: RefObject<HTMLElement | null>,
  above: RefObject<HTMLElement | null>,
) {
  // Known before anything is painted.
  const [hour, setHour] = useState<number>();
  useLayoutEffect(() => {
    const element = scroller.current!;
    // Not less what is above them, because that comes later and would change every hour.
    const measure = () => {
      const height = Math.floor(element.clientHeight / (LAST - FIRST));
      setHour(Math.max(LOWEST, Math.min(height, HIGHEST)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scroller]);

  // The same time stays at the top.
  const before = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (!hour) return;
    const element = scroller.current!;
    const covered = before.current ? above.current!.offsetHeight : 0;
    const top = before.current ? (element.scrollTop - covered) / before.current : FIRST;
    element.scrollTop = covered + top * hour;
    before.current = hour;
  }, [hour, scroller, above]);
  return hour ?? LOWEST;
}
