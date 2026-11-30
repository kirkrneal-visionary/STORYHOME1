import { NextRequest, NextResponse } from "next/server";
import { isLaunchCorridorFips, resolveCorridorCounty } from "@/lib/shi/corridors";
import { requireStoryPro } from "@/lib/shi/require-pro";
import { fetchAtlas14AtPoint } from "@/lib/shi/subdivide-atlas14";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Subdivide wiring — NOAA Atlas 14 design-storm depths at a point.
 * No Generate / drainage UI. Story Pro only.
 */
export async function GET(req: NextRequest) {
  const gate = await requireStoryPro();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const sp = req.nextUrl.searchParams;
  const lat = Number(sp.get("lat"));
  const lng = Number(sp.get("lng"));
  const countyFips =
    (sp.get("countyFips") ?? sp.get("fips") ?? "").trim() ||
    resolveCorridorCounty(null).fips;

  if (!isLaunchCorridorFips(countyFips)) {
    return NextResponse.json(
      { error: "Atlas 14 desk is gated to launch-7 counties for Subdivide wiring." },
      { status: 400 },
    );
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  try {
    const atlas14 = await fetchAtlas14AtPoint({ lat, lng });
    return NextResponse.json(
      {
        atlas14,
        county: {
          fips: countyFips,
          name: resolveCorridorCounty(countyFips).name,
        },
      },
      { headers: { "Cache-Control": "private, max-age=3600" } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Atlas 14 failed" },
      { status: 502 },
    );
  }
}
