import { NextRequest, NextResponse } from "next/server";
import { isLaunchCorridorFips, resolveCorridorCounty } from "@/lib/shi/corridors";
import { requireStoryPro } from "@/lib/shi/require-pro";
import { fetchNlcdAtPoint } from "@/lib/shi/subdivide-nlcd";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Subdivide wiring — NLCD 2021 land cover + impervious at a point.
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
      { error: "NLCD desk is gated to launch-7 counties for Subdivide wiring." },
      { status: 400 },
    );
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  try {
    const nlcd = await fetchNlcdAtPoint({ lat, lng });
    return NextResponse.json(
      {
        nlcd,
        county: {
          fips: countyFips,
          name: resolveCorridorCounty(countyFips).name,
        },
      },
      { headers: { "Cache-Control": "private, max-age=3600" } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "NLCD failed" },
      { status: 502 },
    );
  }
}
