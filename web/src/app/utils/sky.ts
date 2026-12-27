const RAD = Math.PI / 180;
/** Days since noon on January 1, 2000. */
const daysOf = (date: Date) => date.getTime() / 86_400_000 - 10_957.5;

const PITTSBURGH = { latitude: 40.4433, longitude: -79.9436 };

/** How high the sun is over Pittsburgh, in degrees. Below 0 it has set. */
export function sunHeight(date: Date, { latitude, longitude } = PITTSBURGH) {
  const days = daysOf(date);
  const anomaly = (357.529 + 0.98560028 * days) * RAD;
  const along =
    (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = (23.439 - 0.00000036 * days) * RAD;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(along));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along));
  const turned = (280.46062 + 360.98564737 * days + longitude) * RAD - ascension;
  return (
    Math.asin(
      Math.sin(latitude * RAD) * Math.sin(declination) +
        Math.cos(latitude * RAD) * Math.cos(declination) * Math.cos(turned),
    ) / RAD
  );
}

const MONTH = 29.530588853;

/** 0 is a new moon, 0.5 a full one. */
export const moonPhase = (date: Date) => {
  const phase = ((daysOf(date) - 5.0977) / MONTH) % 1;
  return phase < 0 ? phase + 1 : phase;
};

/** The lit part of a moon with a radius of 1, as people see it north of the tropics. */
export function moonPath(phase: number) {
  const isGrowing = phase < 0.5;
  const edge = Math.cos(phase * 2 * Math.PI);
  // The edge of the light is half an ellipse, on one side or the other.
  const sweep = edge > 0 === isGrowing ? 0 : 1;
  return `M0 -1A1 1 0 0 ${isGrowing ? 1 : 0} 0 1A${Math.abs(edge).toFixed(3)} 1 0 0 ${sweep} 0 -1Z`;
}
