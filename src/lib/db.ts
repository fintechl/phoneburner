// The sanctioned data path. All dashboard and API queries go through here.
//
// Backed by a local SQLite file (`data.db` at the project root). The seed
// script creates it; `pnpm dev` reads it. Both use the same `getDb()` handle
// below.
//
// Uses Node's built-in `node:sqlite` (stable in Node 22.5+) so there is no
// native compile step on `pnpm install`. Schema is documented in /schema.sql.

import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import {
  buildDateRange,
  buildWeeklyDigestSeries,
  rankMondayPriorities,
  safeDivide,
  type AgentPerformanceWindow,
  type DailySeriesRow,
  type DailyTeamSeriesRow,
  type MondayPriority,
  type WeeklyDigestEntry,
} from "@/lib/reporting";

const DB_PATH = path.join(process.cwd(), "data.db");
const DAY_MS = 86_400_000;

let _db: DatabaseSync | null = null;

/**
 * Returns a singleton SQLite handle. Lazy so that `import`-time side effects
 * don't open a file before the seed has had a chance to create it.
 *
 * Configured with WAL journaling and foreign-key enforcement, both of which
 * are off by default in SQLite and surprise people.
 */
export function getDb(): DatabaseSync {
  if (!_db) {
    _db = new DatabaseSync(DB_PATH);
    _db.exec("PRAGMA journal_mode = WAL");
    _db.exec("PRAGMA foreign_keys = ON");
  }
  return _db;
}

// ----- Row types -------------------------------------------------------------

export type AgentRow = {
  id: string;
  name: string;
  team: string;
  hire_date: string;
  created_at: string;
};

export type CallOutcome = "connected" | "voicemail" | "no_answer" | "busy" | "failed";

export type CallRow = {
  id: string;
  agent_id: string;
  customer_phone: string;
  started_at: string; // ISO 8601
  ended_at: string | null; // ISO 8601, null only for failed
  duration_seconds: number;
  outcome: CallOutcome;
  created_at: string;
};

export type ReportMeta = {
  generated_at: string;
  window_start: string;
  window_end: string;
};

export type DailyCountEntry = {
  date: string;
  connected_count: number;
  total_count: number;
};

export type WeeklyDigestTopAgent = {
  name: string;
  team: string;
  connected_count: number;
};

export type WeeklyDigestReport = {
  data: WeeklyDigestEntry[];
  top_agents: WeeklyDigestTopAgent[];
  meta: ReportMeta;
};

export type AgentScorecardReport = {
  agent: Pick<AgentRow, "id" | "name" | "team" | "hire_date">;
  last_14_days: DailyCountEntry[];
  totals: {
    connected_last_7: number;
    connected_prior_7: number;
    connect_rate_last_7: number;
  };
  meta: ReportMeta;
};

export type TeamSummaryReport = {
  team: {
    name: string;
    agent_count: number;
  };
  last_7_days: {
    connected_count: number;
    total_count: number;
    connect_rate: number;
  };
  agents: Array<{
    id: string;
    name: string;
    connected_count: number;
    total_count: number;
  }>;
  meta: ReportMeta;
};

export type DashboardTopAgent = {
  id: string;
  name: string;
  team: string;
  connected_count: number;
  total_count: number;
  connect_rate: number;
};

export type DashboardTeamSnapshot = {
  name: string;
  connected_last_7: number;
  connected_prior_7: number;
  total_last_7: number;
  total_prior_7: number;
  connect_rate_last_7: number;
};

export type DashboardSnapshot = {
  monday_number: number;
  connected_prior_7: number;
  total_calls_last_7: number;
  total_calls_prior_7: number;
  connect_rate_last_7: number;
  connect_rate_prior_7: number;
  weekly_digest: WeeklyDigestReport;
  top_agents: DashboardTopAgent[];
  team_snapshots: DashboardTeamSnapshot[];
  monday_priorities: MondayPriority[];
};

type DailyRollupRow = DailySeriesRow;

type DailyTeamRollupRow = DailyTeamSeriesRow;

type TeamWindowRow = {
  name: string;
  connected_last_7: number;
  connected_prior_7: number;
  total_last_7: number;
  total_prior_7: number;
};

type AgentWindowRow = AgentPerformanceWindow;

function toUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function startOfUtcDay(date: Date): Date {
  return new Date(`${toUtcDate(date)}T00:00:00.000Z`);
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function rollingWindowStart(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

function toMeta(now: Date, windowStart: Date, windowEnd: Date): ReportMeta {
  return {
    generated_at: now.toISOString(),
    window_start: toUtcDate(windowStart),
    window_end: toUtcDate(windowEnd),
  };
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function buildDailyCountSeries(
  startDate: string,
  days: number,
  rows: DailyRollupRow[],
): DailyCountEntry[] {
  const series = new Map(
    buildDateRange(startDate, days).map((date) => [
      date,
      { date, connected_count: 0, total_count: 0 },
    ]),
  );

  for (const row of rows) {
    const entry = series.get(row.date);
    if (!entry) continue;

    entry.connected_count = asNumber(row.connected_count);
    entry.total_count = asNumber(row.total_count);
  }

  return [...series.values()];
}

function getDistinctTeams(): string[] {
  const rows = getDb()
    .prepare(`SELECT DISTINCT team FROM agents ORDER BY team`)
    .all() as Array<{ team: string }>;

  return rows.map((row) => row.team);
}

function getOverallDailyRollup(startIso: string, endIso: string): DailyRollupRow[] {
  return getDb()
    .prepare(
      `
        SELECT
          substr(started_at, 1, 10) AS date,
          SUM(CASE WHEN outcome = 'connected' THEN 1 ELSE 0 END) AS connected_count,
          COUNT(*) AS total_count
        FROM calls
        WHERE started_at >= ? AND started_at <= ?
        GROUP BY substr(started_at, 1, 10)
        ORDER BY date ASC
      `,
    )
    .all(startIso, endIso) as DailyRollupRow[];
}

function getDailyTeamConnectedRollup(startIso: string, endIso: string): DailyTeamRollupRow[] {
  return getDb()
    .prepare(
      `
        SELECT
          substr(c.started_at, 1, 10) AS date,
          a.team AS team,
          COUNT(*) AS connected_count
        FROM calls c
        JOIN agents a ON a.id = c.agent_id
        WHERE c.outcome = 'connected' AND c.started_at >= ? AND c.started_at <= ?
        GROUP BY substr(c.started_at, 1, 10), a.team
        ORDER BY date ASC, team ASC
      `,
    )
    .all(startIso, endIso) as DailyTeamRollupRow[];
}

function getAgentDailyRollup(agentId: string, startIso: string, endIso: string): DailyRollupRow[] {
  return getDb()
    .prepare(
      `
        SELECT
          substr(started_at, 1, 10) AS date,
          SUM(CASE WHEN outcome = 'connected' THEN 1 ELSE 0 END) AS connected_count,
          COUNT(*) AS total_count
        FROM calls
        WHERE agent_id = ? AND started_at >= ? AND started_at <= ?
        GROUP BY substr(started_at, 1, 10)
        ORDER BY date ASC
      `,
    )
    .all(agentId, startIso, endIso) as DailyRollupRow[];
}

function getDigestTopAgents(windowStartIso: string, windowEndIso: string): DashboardTopAgent[] {
  return getDb()
    .prepare(
      `
        SELECT
          a.id AS id,
          a.name AS name,
          a.team AS team,
          COALESCE(SUM(CASE WHEN c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_count,
          COUNT(c.id) AS total_count
        FROM agents a
        LEFT JOIN calls c
          ON c.agent_id = a.id
         AND c.started_at >= ?
         AND c.started_at <= ?
        GROUP BY a.id
        ORDER BY connected_count DESC, total_count DESC, a.name ASC
        LIMIT 3
      `,
    )
    .all(windowStartIso, windowEndIso)
    .map((row) => {
      const typedRow = row as Record<string, unknown>;
      const connectedCount = asNumber(typedRow.connected_count);
      const totalCount = asNumber(typedRow.total_count);

      return {
        id: String(typedRow.id),
        name: String(typedRow.name),
        team: String(typedRow.team),
        connected_count: connectedCount,
        total_count: totalCount,
        connect_rate: safeDivide(connectedCount, totalCount),
      };
    });
}

function getOverallWindowSummary(
  last7StartIso: string,
  nowIso: string,
  prior7StartIso: string,
): {
  connected_last_7: number;
  connected_prior_7: number;
  total_last_7: number;
  total_prior_7: number;
} {
  const row = getDb()
    .prepare(
      `
        SELECT
          SUM(CASE WHEN started_at >= ? AND started_at <= ? AND outcome = 'connected' THEN 1 ELSE 0 END) AS connected_last_7,
          SUM(CASE WHEN started_at >= ? AND started_at < ? AND outcome = 'connected' THEN 1 ELSE 0 END) AS connected_prior_7,
          SUM(CASE WHEN started_at >= ? AND started_at <= ? THEN 1 ELSE 0 END) AS total_last_7,
          SUM(CASE WHEN started_at >= ? AND started_at < ? THEN 1 ELSE 0 END) AS total_prior_7
        FROM calls
      `,
    )
    .get(
      last7StartIso,
      nowIso,
      prior7StartIso,
      last7StartIso,
      last7StartIso,
      nowIso,
      prior7StartIso,
      last7StartIso,
    ) as Record<string, unknown>;

  return {
    connected_last_7: asNumber(row.connected_last_7),
    connected_prior_7: asNumber(row.connected_prior_7),
    total_last_7: asNumber(row.total_last_7),
    total_prior_7: asNumber(row.total_prior_7),
  };
}

function getAgentWindowRows(
  last7StartIso: string,
  nowIso: string,
  prior7StartIso: string,
): AgentWindowRow[] {
  return getDb()
    .prepare(
      `
        SELECT
          a.id AS id,
          a.name AS name,
          a.team AS team,
          a.hire_date AS hire_date,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? AND c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_last_7,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at < ? AND c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_prior_7,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? THEN 1 ELSE 0 END), 0) AS total_last_7,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at < ? THEN 1 ELSE 0 END), 0) AS total_prior_7
        FROM agents a
        LEFT JOIN calls c ON c.agent_id = a.id
        GROUP BY a.id
        ORDER BY a.name ASC
      `,
    )
    .all(
      last7StartIso,
      nowIso,
      prior7StartIso,
      last7StartIso,
      last7StartIso,
      nowIso,
      prior7StartIso,
      last7StartIso,
    )
    .map((row) => {
      const typedRow = row as Record<string, unknown>;

      return {
        id: String(typedRow.id),
        name: String(typedRow.name),
        team: String(typedRow.team),
        hire_date: String(typedRow.hire_date),
        connected_last_7: asNumber(typedRow.connected_last_7),
        connected_prior_7: asNumber(typedRow.connected_prior_7),
        total_last_7: asNumber(typedRow.total_last_7),
        total_prior_7: asNumber(typedRow.total_prior_7),
      };
    });
}

function getTeamWindowRows(
  last7StartIso: string,
  nowIso: string,
  prior7StartIso: string,
): TeamWindowRow[] {
  return getDb()
    .prepare(
      `
        SELECT
          a.team AS name,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? AND c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_last_7,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at < ? AND c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_prior_7,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? THEN 1 ELSE 0 END), 0) AS total_last_7,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at < ? THEN 1 ELSE 0 END), 0) AS total_prior_7
        FROM agents a
        LEFT JOIN calls c ON c.agent_id = a.id
        GROUP BY a.team
        ORDER BY connected_last_7 DESC, a.team ASC
      `,
    )
    .all(
      last7StartIso,
      nowIso,
      prior7StartIso,
      last7StartIso,
      last7StartIso,
      nowIso,
      prior7StartIso,
      last7StartIso,
    )
    .map((row) => {
      const typedRow = row as Record<string, unknown>;

      return {
        name: String(typedRow.name),
        connected_last_7: asNumber(typedRow.connected_last_7),
        connected_prior_7: asNumber(typedRow.connected_prior_7),
        total_last_7: asNumber(typedRow.total_last_7),
        total_prior_7: asNumber(typedRow.total_prior_7),
      };
    });
}

function buildTeamRateMap(teamRows: TeamWindowRow[]): Map<string, number> {
  return new Map(
    teamRows.map((row) => [row.name, safeDivide(row.connected_last_7, row.total_last_7)]),
  );
}

export function getWeeklyDigest(now = new Date()): WeeklyDigestReport {
  const windowEnd = now;
  const windowStart = addUtcDays(startOfUtcDay(now), -27);
  const windowStartIso = windowStart.toISOString();
  const windowEndIso = now.toISOString();
  const dailyRows = getOverallDailyRollup(windowStartIso, windowEndIso);
  const teamRows = getDailyTeamConnectedRollup(windowStartIso, windowEndIso);
  const teams = getDistinctTeams();
  const last7StartIso = rollingWindowStart(now, 7).toISOString();

  return {
    data: buildWeeklyDigestSeries(toUtcDate(windowStart), 28, dailyRows, teamRows, teams),
    top_agents: getDigestTopAgents(last7StartIso, windowEndIso).map((agent) => ({
      name: agent.name,
      team: agent.team,
      connected_count: agent.connected_count,
    })),
    meta: toMeta(now, windowStart, windowEnd),
  };
}

export function getAgentScorecard(agentId: string, now = new Date()): AgentScorecardReport | null {
  const agent = getDb()
    .prepare(
      `
        SELECT id, name, team, hire_date
        FROM agents
        WHERE id = ?
      `,
    )
    .get(agentId) as Pick<AgentRow, "id" | "name" | "team" | "hire_date"> | undefined;

  if (!agent) {
    return null;
  }

  const calendarWindowStart = addUtcDays(startOfUtcDay(now), -13);
  const calendarWindowStartIso = calendarWindowStart.toISOString();
  const nowIso = now.toISOString();
  const rollingLast7Start = rollingWindowStart(now, 7);
  const rollingPrior7Start = rollingWindowStart(now, 14);
  const dailyRows = getAgentDailyRollup(agentId, calendarWindowStartIso, nowIso);
  const totalsRow = getDb()
    .prepare(
      `
        SELECT
          SUM(CASE WHEN started_at >= ? AND started_at <= ? AND outcome = 'connected' THEN 1 ELSE 0 END) AS connected_last_7,
          SUM(CASE WHEN started_at >= ? AND started_at < ? AND outcome = 'connected' THEN 1 ELSE 0 END) AS connected_prior_7,
          SUM(CASE WHEN started_at >= ? AND started_at <= ? THEN 1 ELSE 0 END) AS total_last_7
        FROM calls
        WHERE agent_id = ?
      `,
    )
    .get(
      rollingLast7Start.toISOString(),
      nowIso,
      rollingPrior7Start.toISOString(),
      rollingLast7Start.toISOString(),
      rollingLast7Start.toISOString(),
      nowIso,
      agentId,
    ) as Record<string, unknown>;
  const connectedLast7 = asNumber(totalsRow.connected_last_7);
  const totalLast7 = asNumber(totalsRow.total_last_7);

  return {
    agent,
    last_14_days: buildDailyCountSeries(toUtcDate(calendarWindowStart), 14, dailyRows),
    totals: {
      connected_last_7: connectedLast7,
      connected_prior_7: asNumber(totalsRow.connected_prior_7),
      connect_rate_last_7: safeDivide(connectedLast7, totalLast7),
    },
    meta: toMeta(now, calendarWindowStart, now),
  };
}

export function getTeamSummary(teamName: string, now = new Date()): TeamSummaryReport | null {
  const windowStart = rollingWindowStart(now, 7);
  const windowStartIso = windowStart.toISOString();
  const nowIso = now.toISOString();
  const summaryRow = getDb()
    .prepare(
      `
        SELECT
          a.team AS name,
          COUNT(DISTINCT a.id) AS agent_count,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? AND c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_count,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? THEN 1 ELSE 0 END), 0) AS total_count
        FROM agents a
        LEFT JOIN calls c ON c.agent_id = a.id
        WHERE a.team = ?
        GROUP BY a.team
      `,
    )
    .get(windowStartIso, nowIso, windowStartIso, nowIso, teamName) as
    | Record<string, unknown>
    | undefined;

  if (!summaryRow) {
    return null;
  }

  const agentRows = getDb()
    .prepare(
      `
        SELECT
          a.id AS id,
          a.name AS name,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? AND c.outcome = 'connected' THEN 1 ELSE 0 END), 0) AS connected_count,
          COALESCE(SUM(CASE WHEN c.started_at >= ? AND c.started_at <= ? THEN 1 ELSE 0 END), 0) AS total_count
        FROM agents a
        LEFT JOIN calls c ON c.agent_id = a.id
        WHERE a.team = ?
        GROUP BY a.id
        ORDER BY connected_count DESC, total_count DESC, a.name ASC
      `,
    )
    .all(windowStartIso, nowIso, windowStartIso, nowIso, teamName)
    .map((row) => {
      const typedRow = row as Record<string, unknown>;

      return {
        id: String(typedRow.id),
        name: String(typedRow.name),
        connected_count: asNumber(typedRow.connected_count),
        total_count: asNumber(typedRow.total_count),
      };
    });

  const connectedCount = asNumber(summaryRow.connected_count);
  const totalCount = asNumber(summaryRow.total_count);

  return {
    team: {
      name: String(summaryRow.name),
      agent_count: asNumber(summaryRow.agent_count),
    },
    last_7_days: {
      connected_count: connectedCount,
      total_count: totalCount,
      connect_rate: safeDivide(connectedCount, totalCount),
    },
    agents: agentRows,
    meta: toMeta(now, windowStart, now),
  };
}

export function getDashboardSnapshot(now = new Date()): DashboardSnapshot {
  const weeklyDigest = getWeeklyDigest(now);
  const nowIso = now.toISOString();
  const last7StartIso = rollingWindowStart(now, 7).toISOString();
  const prior7StartIso = rollingWindowStart(now, 14).toISOString();
  const overall = getOverallWindowSummary(last7StartIso, nowIso, prior7StartIso);
  const teamRows = getTeamWindowRows(last7StartIso, nowIso, prior7StartIso);
  const topAgents = getDigestTopAgents(last7StartIso, nowIso);
  const teamRates = buildTeamRateMap(teamRows);
  const mondayPriorities = rankMondayPriorities(
    getAgentWindowRows(last7StartIso, nowIso, prior7StartIso),
    teamRates,
  ).slice(0, 3);

  return {
    monday_number: overall.connected_last_7,
    connected_prior_7: overall.connected_prior_7,
    total_calls_last_7: overall.total_last_7,
    total_calls_prior_7: overall.total_prior_7,
    connect_rate_last_7: safeDivide(overall.connected_last_7, overall.total_last_7),
    connect_rate_prior_7: safeDivide(overall.connected_prior_7, overall.total_prior_7),
    weekly_digest: weeklyDigest,
    top_agents: topAgents,
    team_snapshots: teamRows.map((row) => ({
      name: row.name,
      connected_last_7: row.connected_last_7,
      connected_prior_7: row.connected_prior_7,
      total_last_7: row.total_last_7,
      total_prior_7: row.total_prior_7,
      connect_rate_last_7: safeDivide(row.connected_last_7, row.total_last_7),
    })),
    monday_priorities: mondayPriorities,
  };
}
