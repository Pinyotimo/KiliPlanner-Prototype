import { isInsideNyayoEstate } from "./boundaryCheck";
import type { Issue } from "../types/issue";

/** True when the report's pin is inside the Nyayo Estate boundary. */
export function isInsideEstate(issue: Pick<Issue, "lat" | "lng">): boolean {
  return (
    Number.isFinite(issue.lat) &&
    Number.isFinite(issue.lng) &&
    isInsideNyayoEstate(Number(issue.lat), Number(issue.lng))
  );
}
