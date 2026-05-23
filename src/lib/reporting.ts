export type DailySeriesRow = {
  date: string;
  connected_count: number;
  total_count: number;
};

export type DailyTeamSeriesRow = {
  date: string;
  team: string;
  connected_count: number;
};

export type WeeklyDigestEntry = {
  date: string;
  connected_count: number;
  total_count: number;
  by_team: Record<string, number>;
};

export type AgentPerformanceWindow = {
  id: string;
  name: string;
  team: string;
  hire_date: string;
  connected_last_7: number;
  connected_prior_7: number;
  total_last_7: number;
  total_prior_7: number;
};

export type MondayPriority = AgentPerformanceWindow & {
  connect_rate_last_7: number;
  connect_rate_prior_7: number;
  rate_delta: number;
  reason: string;
  score: number;
};

const DAY_MS = 86_400_000;

export function safeDivide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function toUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

export function buildDateRange(startDate: string, days: number): string[] {
  const start = new Date(`${startDate}T00:00:00.000Z`);

  return Array.from({ length: days }, (_, index) =>
    toUtcDate(new Date(start.getTime() + index * DAY_MS)),
  );
}

export function buildWeeklyDigestSeries(
  startDate: string,
  days: number,
  dailyRows: DailySeriesRow[],
  teamRows: DailyTeamSeriesRow[],
  teams: string[],
): WeeklyDigestEntry[] {
  const baseTeams = Object.fromEntries(teams.map((team) => [team, 0]));
  const dates = buildDateRange(startDate, days);
  const series = new Map<string, WeeklyDigestEntry>(
    dates.map((date) => [
      date,
      {
        date,
        connected_count: 0,
        total_count: 0,
        by_team: { ...baseTeams },
      },
    ]),
  );

  for (const row of dailyRows) {
    const entry = series.get(row.date);
    if (!entry) continue;

    entry.connected_count = asNumber(row.connected_count);
    entry.total_count = asNumber(row.total_count);
  }

  for (const row of teamRows) {
    const entry = series.get(row.date);
    if (!entry) continue;

    entry.by_team[row.team] = asNumber(row.connected_count);
  }

  return dates.map((date) => series.get(date)!);
}

// Dana said she wants to know who merits a Monday conversation. We rank those
// reps by two signals: lack of activity at all, then active reps whose connect
// rate fell the most against their own prior week and current team baseline.
export function rankMondayPriorities(
  agentRows: AgentPerformanceWindow[],
  teamRates: ReadonlyMap<string, number>,
): MondayPriority[] {
  return agentRows
    .map((row) => {
      const connectRateLast7 = safeDivide(row.connected_last_7, row.total_last_7);
      const connectRatePrior7 = safeDivide(row.connected_prior_7, row.total_prior_7);
      const rateDelta = connectRateLast7 - connectRatePrior7;
      const teamRate = teamRates.get(row.team) ?? 0;
      const teamGap = teamRate - connectRateLast7;

      if (row.total_last_7 === 0) {
        return {
          ...row,
          connect_rate_last_7: connectRateLast7,
          connect_rate_prior_7: connectRatePrior7,
          rate_delta: rateDelta,
          score: 10_000,
          reason: "No calls placed in the last 7 days.",
        };
      }

      if (rateDelta < 0 || teamGap > 0) {
        const rateDropPoints = Math.max(0, -rateDelta) * 100;
        const teamGapPoints = Math.max(0, teamGap) * 100;
        const score = rateDropPoints * 2 + teamGapPoints + Math.max(0, 20 - row.connected_last_7);

        return {
          ...row,
          connect_rate_last_7: connectRateLast7,
          connect_rate_prior_7: connectRatePrior7,
          rate_delta: rateDelta,
          score,
          reason:
            rateDelta < 0
              ? `Connect rate is down ${Math.abs(rateDelta * 100).toFixed(1)} pts week over week.`
              : "Current connect rate is trailing the rest of the team.",
        };
      }

      return {
        ...row,
        connect_rate_last_7: connectRateLast7,
        connect_rate_prior_7: connectRatePrior7,
        rate_delta: rateDelta,
        score: -row.connected_last_7,
        reason: "Healthy trend this week.",
      };
    })
    .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name));
}
