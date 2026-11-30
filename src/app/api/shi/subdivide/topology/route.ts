import { NextResponse } from "next/server";
import { requireStoryPro } from "@/lib/shi/require-pro";
import {
  analyzeSubdivideTopology,
  type SubdivideParcelInput,
} from "@/lib/shi/subdivide-topology";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const MAX_PARCELS = 40;

/**
 * Subdivide wiring — multi-parcel topology / acreage honesty (no UI).
 * Body: { parcels: SubdivideParcelInput[] }
 */
export async function POST(req: Request) {
  const gate = await requireStoryPro();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const raw = (body as { parcels?: unknown }).parcels;
  if (!Array.isArray(raw) || raw.length === 0) {
    return NextResponse.json(
      { error: "parcels array required" },
      { status: 400 },
    );
  }
  if (raw.length > MAX_PARCELS) {
    return NextResponse.json(
      { error: `At most ${MAX_PARCELS} parcels` },
      { status: 400 },
    );
  }

  const parcels: SubdivideParcelInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return NextResponse.json({ error: "bad parcel entry" }, { status: 400 });
    }
    const o = item as Record<string, unknown>;
    const source = typeof o.source === "string" ? o.source : "";
    const propId =
      typeof o.propId === "string"
        ? o.propId
        : typeof o.prop_id === "string"
          ? o.prop_id
          : "";
    const geom = o.geometry as SubdivideParcelInput["geometry"] | undefined;
    if (
      !source ||
      !propId ||
      !geom ||
      (geom.type !== "Polygon" && geom.type !== "MultiPolygon") ||
      !Array.isArray(geom.coordinates)
    ) {
      return NextResponse.json(
        { error: "Each parcel needs source, propId, and Polygon/MultiPolygon geometry" },
        { status: 400 },
      );
    }
    const legal =
      o.legalAcreage == null && o.legal_acreage == null
        ? null
        : Number(o.legalAcreage ?? o.legal_acreage);
    parcels.push({
      source,
      propId,
      legalAcreage: legal != null && Number.isFinite(legal) ? legal : null,
      geometry: geom,
    });
  }

  const topology = analyzeSubdivideTopology(parcels);
  return NextResponse.json({ topology });
}
