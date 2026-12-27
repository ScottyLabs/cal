import { useSearchParams } from "next/navigation";
import OneOf from "@components/ui/OneOf";
import { isMapView } from "../utils/open";
import { withMoment } from "./onCampus";

const VIEWS = { list: "List", map: "Map" };

/** The same events as a list or on the map. It is in the address, so Back undoes it. */
export default function ViewChoice() {
  const current = isMapView("/events", useSearchParams()) ? "map" : "list";

  const show = (view: string) => {
    if (view === current) return;
    // The moment is only of the map.
    const url = withMoment(window.location.href);
    if (view === "map") url.searchParams.set("view", view);
    else url.searchParams.delete("view");
    // What is open stays, and closing it from here has no step to go back over.
    window.history.pushState({ depth: 0 }, "", url);
  };

  return (
    <OneOf
      label="View"
      options={VIEWS}
      value={current}
      onChange={show}
      className="ml-5 mr-auto gap-4 pr-3 text-14 max-md:ml-3 max-md:gap-3 max-md:pr-2 max-md:text-15"
    />
  );
}
