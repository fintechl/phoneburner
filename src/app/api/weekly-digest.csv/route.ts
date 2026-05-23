import { getWeeklyDigest } from "@/lib/db";
import { textNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function escapeCsvCell(value: string | number): string {
  const cell = String(value);

  if (!/[",\n]/.test(cell)) {
    return cell;
  }

  return `"${cell.replaceAll('"', '""')}"`;
}

function serializeDigestCsv() {
  const digest = getWeeklyDigest();
  const rows = digest.data.map((entry) => {
    const topTeam = Object.entries(entry.by_team).sort(
      (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
    )[0];

    return [
      entry.date,
      entry.connected_count,
      entry.total_count,
      topTeam?.[0] ?? "",
      topTeam?.[1] ?? 0,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return ["date,connected_count,total_count,top_team,top_team_connects", ...rows].join("\n");
}

export async function GET() {
  return textNoStore(serializeDigestCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'inline; filename="weekly-digest.csv"',
    },
  });
}
