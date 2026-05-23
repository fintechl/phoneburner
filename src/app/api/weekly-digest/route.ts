import { getWeeklyDigest } from "@/lib/db";
import { jsonNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return jsonNoStore(getWeeklyDigest());
}
