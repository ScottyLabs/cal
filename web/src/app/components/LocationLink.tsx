// What imports put in the location of an event that has no findable place: placeholders, online
// events, and course sections that only name their campus's city.
const NOT_A_PLACE =
  /^(see |tb[ad]\b|dnm\b|n\/a\b|virtual\b|online\b|remote\b|zoom\b|unknown\b|no location\b)|^[^,]+, (Pennsylvania|New York|California|District of Columbia|Qatar|Rwanda|Portugal)\b/i;

export default function LocationLink({ location }: { location: string }) {
  const isUrl = /^https?:\/\//i.test(location);
  if (!isUrl && NOT_A_PLACE.test(location)) return location;

  // Room codes like "GHC 4401" only resolve with the campus; full addresses already name the city.
  const place = /pittsburgh/i.test(location)
    ? location
    : `${location}, Carnegie Mellon University, Pittsburgh`;

  return (
    <a
      href={
        isUrl
          ? location
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
      }
      target="_blank"
      rel="noopener noreferrer"
      className="underline decoration-gray-300 underline-offset-2 hover:decoration-current dark:decoration-gray-600"
    >
      {isUrl ? location.split("/")[2] : location}
    </a>
  );
}
