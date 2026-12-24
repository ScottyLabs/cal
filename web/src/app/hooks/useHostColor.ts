import { createContext, useCallback, useContext } from "react";
import { colorOfHost } from "../utils/orgColors";

/** Those of the courses and clubs that are followed, by id. */
export const FollowedColors = createContext<ReadonlyMap<number, string>>(new Map());

/** The color of any course or club by its id. Those that are followed have different ones. */
export function useHostColor() {
  const colors = useContext(FollowedColors);
  return useCallback((id: number) => colors.get(id) ?? colorOfHost(id), [colors]);
}
