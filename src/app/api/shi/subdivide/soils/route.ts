import { NextRequest, NextResponse } from "next/server";
import { isLaunchCorridorFips, resolveCorridorCounty } from "@/lib/shi/corridors";
import { requireStoryPro } from "@/lib/shi/require-pro";
import { fetchSsurgoAtPoint } from "@/lib/shi/subdivide-ssurgo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Subdivide wiring — SSURGO hydrologic group at a point (launch 7).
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
      { error: "Soils desk is gated to launch-7 counties for Subdivide wiring." },
      { status: 400 },
    );
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  try {
    const soils = await fetchSsurgoAtPoint({ lat, lng });
    return NextResponse.json(
      {
        soils,
        county: {
          fips: countyFips,
          name: resolveCorridorCounty(countyFips).name,
        },
      },
      { headers: { "Cache-Control": "private, max-age=3600" } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "SSURGO failed" },
      { status: 502 },
    );
  }
}
