import { ArrowRight, DoorOpen, ExternalLink, Ruler, Square, Map as MapIcon } from "lucide-react";
import {
  NYAYO_AREA_M2,
  NYAYO_BOUNDARY_SOURCE,
  NYAYO_PERIMETER_M,
} from "@/data/nyayoEstateBoundary";
import { NYAYO_GATES } from "@/data/nyayoLandmarks";
import { ActionLink } from "./ActionLink";
import { Reveal } from "./Reveal";

/**
 * The estate itself, in facts anyone can check on the map. Every number
 * here is measured from the published OpenStreetMap outline.
 */
export function EstateSection() {
  const facts = [
    { icon: Square, value: `${(NYAYO_AREA_M2 / 10_000).toFixed(0)} ha`, label: "Area inside the mapped wall" },
    { icon: Ruler, value: `${(NYAYO_PERIMETER_M / 1000).toFixed(1)} km`, label: "Length of the perimeter" },
    { icon: DoorOpen, value: String(NYAYO_GATES.length), label: `Gates mapped (${NYAYO_GATES.map((g) => g.name.replace("Gate ", "")).join(", ")})` },
    { icon: MapIcon, value: "4", label: "Map views: street, satellite, hybrid, dark" },
  ];

  return (
    <section id="estate" className="mx-auto w-full max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6">
      <Reveal>
        <div className="grid gap-10 rounded-3xl border border-border bg-card p-6 shadow-soft sm:p-10 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">The estate</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Built around Nyayo Estate&rsquo;s real boundary.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              The map follows the estate&rsquo;s perimeter wall as it is mapped in OpenStreetMap. A pin outside it is turned
              away on your phone and again by the server, so every report on the map is a report from inside the estate.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ActionLink href="/app" size="lg">
                Open the estate map
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </ActionLink>
              <ActionLink href="/login" variant="outline" size="lg">
                Sign in
              </ActionLink>
            </div>
          </div>

          <div className="lg:col-span-3">
            <dl className="grid grid-cols-2 gap-3">
              {facts.map((fact) => {
                const Icon = fact.icon;
                return (
                  <div key={fact.label} className="rounded-2xl border border-border bg-background/60 p-4">
                    <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                    <dd className="mt-3 text-2xl font-bold tracking-tight text-foreground">{fact.value}</dd>
                    <dt className="mt-1 text-xs leading-snug text-muted-foreground">{fact.label}</dt>
                  </div>
                );
              })}
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Source:{" "}
              <a href={NYAYO_BOUNDARY_SOURCE.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2">
                {NYAYO_BOUNDARY_SOURCE.name}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              , &copy; OpenStreetMap contributors, {NYAYO_BOUNDARY_SOURCE.licence}. Retrieved {NYAYO_BOUNDARY_SOURCE.retrieved}. It is the
              best open outline available, not a surveyed or official boundary.
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
