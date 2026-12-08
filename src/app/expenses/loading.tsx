import { RouteLoading } from "../route-loading";

/** Shown at once while the office loads: the band, the tabs and quiet blank rows. Flat paint, no spinner. */
export default function Loading() {
  return <RouteLoading testId="expenses-loading" />;
}
