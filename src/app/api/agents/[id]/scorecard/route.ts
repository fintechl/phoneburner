import { getAgentScorecard } from "@/lib/db";
import { decodeRouteParam, jsonNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const decodedId = decodeRouteParam(id);

  if (!decodedId) {
    return jsonNoStore({ error: "malformed_agent_id" }, { status: 400 });
  }

  const scorecard = getAgentScorecard(decodedId);

  if (!scorecard) {
    return jsonNoStore({ error: "agent_not_found", id: decodedId }, { status: 404 });
  }

  return jsonNoStore(scorecard);
}
