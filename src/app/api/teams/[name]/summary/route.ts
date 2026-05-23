import { getTeamSummary } from "@/lib/db";
import { decodeRouteParam, jsonNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    name: string;
  }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const { name } = await params;
  const decodedName = decodeRouteParam(name);

  if (!decodedName) {
    return jsonNoStore({ error: "malformed_team_name" }, { status: 400 });
  }

  const summary = getTeamSummary(decodedName);

  if (!summary) {
    return jsonNoStore({ error: "team_not_found", name: decodedName }, { status: 404 });
  }

  return jsonNoStore(summary);
}
