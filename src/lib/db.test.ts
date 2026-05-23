import { describe, expect, it } from "vitest";
import { buildWeeklyDigestSeries, rankMondayPriorities } from "./reporting";

describe("buildWeeklyDigestSeries", () => {
  it("fills missing days and keeps all team keys in the output", () => {
    const series = buildWeeklyDigestSeries(
      "2026-05-01",
      3,
      [
        { date: "2026-05-01", connected_count: 4, total_count: 10 },
        { date: "2026-05-03", connected_count: 2, total_count: 7 },
      ],
      [
        { date: "2026-05-01", team: "SMB", connected_count: 3 },
        { date: "2026-05-03", team: "Enterprise", connected_count: 2 },
      ],
      ["Enterprise", "SMB"],
    );

    expect(series).toEqual([
      {
        date: "2026-05-01",
        connected_count: 4,
        total_count: 10,
        by_team: {
          Enterprise: 0,
          SMB: 3,
        },
      },
      {
        date: "2026-05-02",
        connected_count: 0,
        total_count: 0,
        by_team: {
          Enterprise: 0,
          SMB: 0,
        },
      },
      {
        date: "2026-05-03",
        connected_count: 2,
        total_count: 7,
        by_team: {
          Enterprise: 2,
          SMB: 0,
        },
      },
    ]);
  });
});

describe("rankMondayPriorities", () => {
  it("puts no-activity reps ahead of active reps with slipping connect rates", () => {
    const ranked = rankMondayPriorities(
      [
        {
          id: "1",
          name: "Avery Idle",
          team: "SMB",
          hire_date: "2026-05-01",
          connected_last_7: 0,
          connected_prior_7: 4,
          total_last_7: 0,
          total_prior_7: 18,
        },
        {
          id: "2",
          name: "Blair Sliding",
          team: "SMB",
          hire_date: "2025-02-01",
          connected_last_7: 6,
          connected_prior_7: 10,
          total_last_7: 30,
          total_prior_7: 20,
        },
        {
          id: "3",
          name: "Casey Strong",
          team: "SMB",
          hire_date: "2024-09-01",
          connected_last_7: 15,
          connected_prior_7: 11,
          total_last_7: 32,
          total_prior_7: 30,
        },
      ],
      new Map([["SMB", 0.34]]),
    );

    expect(ranked.map((agent) => agent.name)).toEqual([
      "Avery Idle",
      "Blair Sliding",
      "Casey Strong",
    ]);
    expect(ranked[0].reason).toContain("No calls placed");
    expect(ranked[1].reason).toContain("Connect rate is down");
  });
});
